/**
 * プロジェクトのファイル（content/projects/<言語>/<番号>-<スラッグ>.yaml）の検証と変換。content-builder.ts から呼ばれる。
 *
 * 検証すること
 *  - スキーマ・ID とファイル名・フォルダ（言語）の対応
 *  - ファイル：言語に合う種類か、重複がないか、実行するファイルがあるか、readonly の solution
 *  - 手順：ID の重複、テストの形（問題と同じ形。question-builder.ts の parseTests）、公開するテストがあるか
 *  - 必要な知識（requires）：同じ言語のレッスンがあるか（content-builder.ts で全レッスンを読んだ後に確かめる）
 *  - 誤答例（wrongAnswers）：手順とファイルがあるか
 * 完成例が全手順のテストに通るか・初期コードが最初の手順で落ちるか・誤答例がその手順までで落ちるかは
 * tests/content/projects.test.ts で、本物の実行環境を使って確かめる。
 */
import type { z } from 'zod'
import { ProjectFileSchema } from '../../src/shared/schemas'
import type { Language, ProjectContent, ProjectStepContent } from '../../src/shared/types'
import type { ContentIssue } from './content-builder'
import { LANGUAGE_RULES, parseTests } from './question-builder'

export const PROJECT_FILE = /^(\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.yaml$/

export interface ProjectContext {
  file: string
  language: Language
  /** ファイル名のスラッグ（ID は「言語.スラッグ」になる） */
  slug: string
  block: (markdown: string) => string
  inline: (markdown: string) => string
  issues: ContentIssue[]
}

function zodIssues(file: string, error: z.ZodError): ContentIssue[] {
  return error.issues.map((i) => ({
    file,
    message: `${i.path.length ? i.path.map(String).join('.') + ': ' : ''}${i.message}`
  }))
}

export function buildProject(raw: unknown, ctx: ProjectContext): ProjectContent | null {
  const { file, issues, language } = ctx
  const p = ProjectFileSchema.safeParse(raw)
  if (!p.success) {
    issues.push(...zodIssues(file, p.error))
    return null
  }
  const d = p.data
  const expectedId = `${language}.${ctx.slug}`
  if (d.id !== expectedId) {
    issues.push({ file, message: `id は「${expectedId}」にしてください（現在: ${d.id}）` })
  }

  // ---- ファイル ----
  const rules = LANGUAGE_RULES[language]
  const paths = d.files.map((f) => f.path)
  for (const f of d.files) {
    if (!rules.extensions.some((ext) => f.path.endsWith(ext))) {
      issues.push({ file, message: `${language} のプロジェクトでは ${f.path} は使えません` })
    }
    if (f.readonly && f.solution !== undefined && f.solution !== f.starter) {
      issues.push({
        file,
        message: `${f.path} は変更できない（readonly）ので、solution は starter と同じにするか省略してください`
      })
    }
  }
  if (new Set(paths).size !== paths.length)
    issues.push({ file, message: 'ファイル名が重複しています' })
  if (language === 'css' && paths.filter((x) => x.endsWith('.html')).length !== 1) {
    issues.push({ file, message: 'CSS のプロジェクトには HTML ファイルが 1 つ必要です' })
  }
  const entry = d.entry ?? rules.entry
  if (!paths.includes(entry))
    issues.push({ file, message: `実行するファイル ${entry} がありません` })
  const files = d.files.map((f) => ({
    path: f.path,
    starter: f.starter,
    solution: f.solution ?? f.starter,
    readonly: f.readonly
  }))
  if (files.every((f) => f.starter === f.solution)) {
    issues.push({ file, message: '初期コードと完成例が同じです' })
  }

  // ---- 手順 ----
  const stepIds = d.steps.map((s) => s.id)
  for (const id of new Set(stepIds.filter((id, i) => stepIds.indexOf(id) !== i))) {
    issues.push({ file, message: `手順の id「${id}」が重複しています` })
  }
  const steps: ProjectStepContent[] = d.steps.map((s, i) => {
    const where = `${file} steps[${i}]`
    const tests = parseTests(s.tests, language, where, issues).map((t) => ({
      ...t,
      id: `${s.id}.${t.id}`
    }))
    if (tests.every((t) => t.hidden))
      issues.push({ file: where, message: '公開するテストが 1 つ以上必要です' })
    return {
      id: s.id,
      title: s.title,
      bodyHtml: ctx.block(s.body),
      hintsHtml: s.hints.map((h) => ctx.block(h)),
      tests
    }
  })

  for (const [i, w] of d.wrongAnswers.entries()) {
    if (!stepIds.includes(w.step)) {
      issues.push({ file, message: `wrongAnswers[${i}]: 手順「${w.step}」がありません` })
    }
    for (const path of Object.keys(w.files)) {
      if (!paths.includes(path)) {
        issues.push({ file, message: `wrongAnswers[${i}]: ${path} は files にありません` })
      }
    }
  }

  if (new Set(d.requires).size !== d.requires.length)
    issues.push({ file, message: 'requires に同じレッスンが重複しています' })
  if (d.stdin !== '' && language !== 'python') {
    issues.push({
      file,
      message: 'stdin は Python の式のテストの準備にだけ使います（出力のテストは各テストの stdin）'
    })
  }

  return {
    id: d.id,
    title: d.title,
    language,
    difficulty: d.difficulty,
    estimatedMinutes: d.estimatedMinutes,
    summary: d.summary,
    overviewHtml: ctx.block(d.overview),
    requires: d.requires,
    files,
    entry,
    stdin: d.stdin,
    steps,
    checklist: d.checklist.map((c) => ctx.inline(c)),
    wrongAnswers: d.wrongAnswers
  }
}
