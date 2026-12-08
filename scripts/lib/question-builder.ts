/**
 * 問題ファイル（qNN-slug.yaml）の検証と変換。content-builder.ts から呼ばれる。
 *
 * 検証すること
 *  - スキーマ（形式ごと）・ID とユニットの対応
 *  - 選択式：正解が 1 つ以上ある
 *  - 穴埋め：___1___ の空欄と blanks の数・番号が合う
 *  - コード：言語とファイルの種類・テストの種類が合う、誤答例のファイルが存在する
 * 模範解答が実際にテストに通るか（誤答例が落ちるか）は tests/content で、本物の実行環境を使って確かめる。
 */
import { createHash } from 'node:crypto'
import type { z } from 'zod'
import {
  ChoiceQuestionFileSchema,
  CodeQuestionFileSchema,
  CssTestFileSchema,
  ExprTestFileSchema,
  FillQuestionFileSchema,
  OrderQuestionFileSchema,
  OutputTestFileSchema
} from '../../src/shared/schemas'
import type { CssAssertion, TestCase } from '../../src/shared/runner-types'
import type { FillSegment, Language, QuestionContent } from '../../src/shared/types'
import type { ContentIssue } from './content-builder'

export interface QuestionContext {
  file: string
  unitId: string
  language: Language
  block: (markdown: string) => string
  inline: (markdown: string) => string
  issues: ContentIssue[]
}

/** 言語ごとに使えるファイルとテスト */
export const LANGUAGE_RULES: Record<
  Language,
  { extensions: string[]; entry: string; tests: TestCase['kind'][] }
> = {
  python: { extensions: ['.py'], entry: 'main.py', tests: ['output', 'expr'] },
  java: { extensions: ['.java'], entry: 'Main.java', tests: ['output'] },
  css: { extensions: ['.html', '.css'], entry: 'index.html', tests: ['css'] }
}

function zodIssues(file: string, error: z.ZodError): ContentIssue[] {
  return error.issues.map((i) => ({
    file,
    message: `${i.path.length ? i.path.map(String).join('.') + ': ' : ''}${i.message}`
  }))
}

/** 問題 ID から決まる乱数で並べ替える（ビルドのたびに順番が変わらないように） */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const h = createHash('sha256').update(seed).digest()
  let s = h.readUInt32LE(0) || 1
  const rand = () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 0x1_0000_0000
  }
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

export function splitFillCode(code: string): FillSegment[] {
  const segments: FillSegment[] = []
  let last = 0
  for (const m of code.matchAll(/___(\d+)___/g)) {
    if (m.index > last) segments.push(code.slice(last, m.index))
    segments.push({ blank: Number(m[1]) - 1 })
    last = m.index + m[0].length
  }
  if (last < code.length) segments.push(code.slice(last))
  return segments
}

export function parseTests(
  raw: Record<string, unknown>[],
  language: Language,
  file: string,
  issues: ContentIssue[]
): TestCase[] {
  const tests: TestCase[] = []
  const allowed = LANGUAGE_RULES[language].tests
  raw.forEach((t, i) => {
    const id = `t${i + 1}`
    const where = `tests[${i}]`
    const kind: TestCase['kind'] = 'expr' in t ? 'expr' : 'selector' in t ? 'css' : 'output'
    if (!allowed.includes(kind)) {
      issues.push({
        file,
        message: `${where}: ${language} の問題では ${kind} のテストは使えません`
      })
      return
    }
    if (kind === 'expr') {
      const p = ExprTestFileSchema.safeParse(t)
      if (!p.success) {
        issues.push(...zodIssues(`${file} ${where}`, p.error))
        return
      }
      tests.push({
        kind: 'expr',
        id,
        name: p.data.name ?? p.data.expr,
        expr: p.data.expr,
        expected: p.data.expected,
        hidden: p.data.hidden
      })
    } else if (kind === 'css') {
      const p = CssTestFileSchema.safeParse(t)
      if (!p.success) {
        issues.push(...zodIssues(`${file} ${where}`, p.error))
        return
      }
      const d = p.data
      const common = {
        kind: 'css' as const,
        selector: d.selector,
        viewport: d.viewport ?? 1280,
        hidden: d.hidden
      }
      if (d.style) {
        const entries = Object.entries(d.style)
        entries.forEach(([property, equals], k) => {
          const assert: CssAssertion = { type: 'style', property, equals }
          tests.push({
            ...common,
            id: entries.length > 1 ? `${id}-${k + 1}` : id,
            name: entries.length > 1 ? `${d.name}（${property}）` : d.name,
            assert
          })
        })
      } else {
        const assert: CssAssertion =
          d.exists !== undefined
            ? { type: 'exists' }
            : d.count !== undefined
              ? { type: 'count', equals: d.count }
              : d.layout !== undefined
                ? { type: 'layout', relation: d.layout }
                : d.size !== undefined
                  ? {
                      type: 'size',
                      ...(d.size.width !== undefined ? { width: d.size.width } : {}),
                      ...(d.size.height !== undefined ? { height: d.size.height } : {})
                    }
                  : { type: 'text', equals: d.text ?? '' }
        tests.push({ ...common, id, name: d.name, assert })
      }
    } else {
      const p = OutputTestFileSchema.safeParse(t)
      if (!p.success) {
        issues.push(...zodIssues(`${file} ${where}`, p.error))
        return
      }
      tests.push({
        kind: 'output',
        id,
        name: p.data.name ?? `テスト ${i + 1}`,
        stdin: p.data.stdin,
        expected: p.data.expected,
        hidden: p.data.hidden,
        strict: p.data.strict,
        ...(p.data.contains ? { contains: true } : {})
      })
    }
  })
  return tests
}

export function buildQuestion(raw: unknown, ctx: QuestionContext): QuestionContent | null {
  const { file, issues } = ctx
  const type =
    typeof raw === 'object' && raw !== null ? (raw as { type?: unknown }).type : undefined
  const fail = (message: string) => {
    issues.push({ file, message })
    return null
  }
  const invalid = (error: z.ZodError) => {
    issues.push(...zodIssues(file, error))
    return null
  }

  const common = (d: {
    id: string
    title: string
    lesson?: string | undefined
    difficulty: number
    concepts: string[]
    estimatedMinutes: number
    prompt: string
    explanation: string
    hints: string[]
  }) => {
    if (!d.id.startsWith(`${ctx.unitId}.q-`)) {
      issues.push({ file, message: `id は「${ctx.unitId}.q-」で始めてください（現在: ${d.id}）` })
    }
    if (new Set(d.concepts).size !== d.concepts.length) {
      issues.push({ file, message: 'concepts に同じ概念が重複しています' })
    }
    return {
      id: d.id,
      title: d.title,
      language: ctx.language,
      difficulty: d.difficulty,
      estimatedMinutes: d.estimatedMinutes,
      lessonId: d.lesson ?? null,
      concepts: d.concepts,
      promptHtml: ctx.block(d.prompt),
      explanationHtml: ctx.block(d.explanation),
      hintsHtml: d.hints.map((h) => ctx.block(h))
    }
  }

  switch (type) {
    case 'choice': {
      const p = ChoiceQuestionFileSchema.safeParse(raw)
      if (!p.success) return invalid(p.error)
      const d = p.data
      const correct = d.choices.filter((c) => c.correct).length
      if (correct === 0) return fail('正解の選択肢（correct: true）が 1 つもありません')
      return {
        ...common(d),
        type: 'choice',
        choices: d.choices.map((c) => ({
          html: ctx.inline(c.text),
          correct: c.correct,
          feedbackHtml: c.feedback ? ctx.inline(c.feedback) : null
        })),
        multiple: correct > 1
      }
    }
    case 'fill': {
      const p = FillQuestionFileSchema.safeParse(raw)
      if (!p.success) return invalid(p.error)
      const d = p.data
      const segments = splitFillCode(d.code)
      const numbers = segments
        .filter((s): s is { blank: number } => typeof s !== 'string')
        .map((s) => s.blank)
      const expected = d.blanks.map((_, i) => i)
      if ([...numbers].sort((a, b) => a - b).join(',') !== expected.join(',')) {
        return fail(
          `空欄 ___1___〜___${d.blanks.length}___ を 1 回ずつ使ってください（blanks は ${d.blanks.length} 個）`
        )
      }
      return {
        ...common(d),
        type: 'fill',
        codeLanguage: d.language,
        segments,
        blanks: d.blanks.map((b) => ({
          answers: b.answers,
          width: b.width ?? Math.min(40, Math.max(4, ...b.answers.map((a) => a.length + 2)))
        })),
        ignoreQuoteStyle: d.ignoreQuoteStyle
      }
    }
    case 'order': {
      const p = OrderQuestionFileSchema.safeParse(raw)
      if (!p.success) return invalid(p.error)
      const d = p.data
      let shuffled = [...d.lines]
      for (let k = 0; k < 20 && shuffled.join('\n') === d.lines.join('\n'); k++) {
        shuffled = seededShuffle(d.lines, `${d.id}#${k}`)
      }
      if (shuffled.join('\n') === d.lines.join('\n')) return fail('並べ替える行がすべて同じです')
      return { ...common(d), type: 'order', codeLanguage: d.language, lines: d.lines, shuffled }
    }
    case 'code':
    case 'fix':
    case 'practical': {
      const p = CodeQuestionFileSchema.safeParse(raw)
      if (!p.success) return invalid(p.error)
      const d = p.data
      const rules = LANGUAGE_RULES[ctx.language]
      const paths = d.files.map((f) => f.path)
      for (const f of d.files) {
        if (f.readonly && f.solution !== undefined && f.solution !== f.starter) {
          issues.push({
            file,
            message: `${f.path} は変更できない（readonly）ので、solution は starter と同じにするか省略してください`
          })
        }
      }
      const files = d.files.map((f) => ({ ...f, solution: f.solution ?? f.starter }))
      for (const f of files) {
        if (!rules.extensions.some((ext) => f.path.endsWith(ext))) {
          issues.push({ file, message: `${ctx.language} の問題では ${f.path} は使えません` })
        }
      }
      if (new Set(paths).size !== paths.length)
        issues.push({ file, message: 'ファイル名が重複しています' })
      if (ctx.language === 'css' && paths.filter((x) => x.endsWith('.html')).length !== 1) {
        issues.push({ file, message: 'CSS の問題には HTML ファイルが 1 つ必要です' })
      }
      const entry = d.entry ?? rules.entry
      if (!paths.includes(entry))
        issues.push({ file, message: `実行するファイル ${entry} がありません` })
      if (d.type === 'fix' && files.every((f) => f.starter === f.solution)) {
        issues.push({ file, message: 'エラー修正の問題なのに、初期コードと模範解答が同じです' })
      }
      for (const [i, w] of d.wrongAnswers.entries()) {
        for (const path of Object.keys(w.files)) {
          if (!paths.includes(path)) {
            issues.push({ file, message: `wrongAnswers[${i}]: ${path} は files にありません` })
          }
        }
      }
      const tests = parseTests(d.tests, ctx.language, file, issues)
      if (tests.every((t) => t.hidden))
        issues.push({ file, message: '公開するテストが 1 つ以上必要です' })
      return {
        ...common(d),
        type: d.type,
        files,
        entry,
        tests,
        wrongAnswers: d.wrongAnswers,
        checklist: d.checklist.map((c) => ctx.inline(c))
      }
    }
    default:
      return fail(
        `type は choice・fill・order・code・fix・practical のどれかにしてください（現在: ${String(type)}）`
      )
  }
}
