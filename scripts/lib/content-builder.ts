/**
 * 教材ビルダー：content/ 以下の YAML・Markdown を検証し、アプリに同梱する ContentBundle を作る。
 *
 * 検証すること
 *  - course.yaml・glossary.yaml・レッスンの frontmatter のスキーマ
 *  - レッスン ID の形式・重複・置き場所（ユニットとの対応）
 *  - 必須セクション（基礎解説・コード例・コードの解説）の有無と順番
 *  - 用語 [[用語]] が glossary.yaml にあること
 *  - 生の HTML・画像・https 以外のリンクを使っていないこと
 *  - 問題ファイル（qNN-slug.yaml）：question-builder.ts を参照
 *  - プロジェクト（projects/<言語>/NN-slug.yaml）：project-builder.ts を参照
 *  - 概念・実績・デイリーミッション：meta-builder.ts を参照
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { Marked, type Tokens, type TokenizerAndRendererExtension } from 'marked'
import { createHighlighter, type Highlighter } from 'shiki'
import { checkMeta, readMeta } from './meta-builder'
import { buildProject, PROJECT_FILE } from './project-builder'
import { buildQuestion } from './question-builder'
import { parseContentYaml } from './yaml'
import {
  CourseFileSchema,
  GlossaryFileSchema,
  LessonFrontmatterSchema,
  type CourseFile
} from '../../src/shared/schemas'
import {
  LANGUAGES,
  type ContentBundle,
  type CourseSummary,
  type GlossaryEntry,
  type LessonContent,
  type LessonSection,
  type LessonSectionKey,
  type ProjectContent,
  type QuestionContent,
  type QuestionSummary
} from '../../src/shared/types'

export interface ContentIssue {
  file: string
  message: string
}

export interface BuildResult {
  bundle: ContentBundle | null
  issues: ContentIssue[]
}

const SECTION_KEYS: Record<string, LessonSectionKey> = {
  基礎解説: 'basics',
  コード例: 'example',
  コードの解説: 'explanation',
  まとめ: 'summary'
}
const SECTION_ORDER: LessonSectionKey[] = ['basics', 'example', 'explanation', 'summary']
const REQUIRED_SECTIONS: LessonSectionKey[] = ['basics', 'example', 'explanation']

const CODE_LANGS = ['python', 'java', 'css', 'html', 'text'] as const
/** 「コードを試す」画面で実行・表示できる言語 */
const TRYABLE_LANGS = new Set(['python', 'java', 'html', 'css'])
const CODE_LANG_LABEL: Record<string, string> = {
  python: 'Python',
  java: 'Java',
  css: 'CSS',
  html: 'HTML',
  text: 'テキスト'
}

const LESSON_FILE = /^(\d{2})-[a-z0-9-]+\.md$/
const QUESTION_FILE = /^q(\d{2})-[a-z0-9-]+\.yaml$/

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

let highlighterPromise: Promise<Highlighter> | null = null
function getHighlighter(): Promise<Highlighter> {
  highlighterPromise ??= createHighlighter({
    themes: ['github-light', 'tokyo-night'],
    langs: CODE_LANGS.filter((l) => l !== 'text')
  })
  return highlighterPromise
}

/** 1 レッスン分の Markdown 変換の文脈（用語の収集とエラーの記録） */
interface RenderContext {
  file: string
  glossary: Map<string, GlossaryEntry>
  usedTerms: Set<string>
  issues: ContentIssue[]
}

function createMarkdown(highlighter: Highlighter, ctx: () => RenderContext): Marked {
  const termExtension: TokenizerAndRendererExtension = {
    name: 'term',
    level: 'inline',
    start(src: string) {
      const i = src.indexOf('[[')
      return i < 0 ? undefined : i
    },
    tokenizer(src: string) {
      const m = /^\[\[([^\]\n]+?)\]\]/.exec(src)
      if (!m) return undefined
      return { type: 'term', raw: m[0], text: m[1]!.trim() }
    },
    renderer(token) {
      const c = ctx()
      const term = String(token.text)
      if (!c.glossary.has(term)) {
        c.issues.push({ file: c.file, message: `用語「${term}」が glossary.yaml にありません` })
      }
      c.usedTerms.add(term)
      const t = escapeHtml(term)
      return `<button type="button" class="term" data-term="${t}">${t}</button>`
    }
  }

  const marked = new Marked({
    gfm: true,
    extensions: [termExtension],
    walkTokens(token) {
      const c = ctx()
      if (token.type === 'html') {
        c.issues.push({
          file: c.file,
          message: '生の HTML は使えません（コードはコードブロックに書いてください）'
        })
      }
      if (token.type === 'image') {
        c.issues.push({ file: c.file, message: '画像はまだ使えません' })
      }
      if (token.type === 'link' && !String((token as Tokens.Link).href).startsWith('https://')) {
        c.issues.push({
          file: c.file,
          message: `リンクは https:// のみ使えます: ${(token as Tokens.Link).href}`
        })
      }
    },
    renderer: {
      code(token: Tokens.Code) {
        const c = ctx()
        const [lang = 'text', ...rest] = (token.lang ?? '').trim().split(/\s+/)
        const label = rest.join(' ')
        if (lang === 'output') {
          return (
            `<figure class="code-block code-output"><figcaption><span>実行結果</span></figcaption>` +
            `<pre><code>${escapeHtml(token.text)}</code></pre></figure>\n`
          )
        }
        if (!(CODE_LANGS as readonly string[]).includes(lang)) {
          c.issues.push({ file: c.file, message: `未対応のコード言語です: ${lang}` })
        }
        const body =
          lang === 'text' || !(CODE_LANGS as readonly string[]).includes(lang)
            ? `<pre class="shiki"><code>${escapeHtml(token.text)}</code></pre>`
            : highlighter.codeToHtml(token.text, {
                lang,
                themes: { light: 'github-light', dark: 'tokyo-night' },
                defaultColor: false
              })
        const caption = escapeHtml(label || CODE_LANG_LABEL[lang] || lang)
        // 実行できる言語のコード例には「試す」ボタン（「コードを試す」画面に読み込む）を付ける
        const tryButton = TRYABLE_LANGS.has(lang)
          ? `<button type="button" class="try-code">試す</button>`
          : ''
        return (
          `<figure class="code-block" data-lang="${escapeHtml(lang)}"><figcaption><span>${caption}</span>` +
          `<span class="code-actions">${tryButton}<button type="button" class="copy-code">コピー</button></span>` +
          `</figcaption>${body}</figure>\n`
        )
      },
      link(token: Tokens.Link) {
        const text = this.parser.parseInline(token.tokens)
        return `<a href="${escapeHtml(token.href)}" target="_blank" rel="noreferrer">${text}</a>`
      }
    }
  })
  return marked
}

/** frontmatter と本文に分ける */
export function splitFrontmatter(source: string): { data: unknown; body: string } | null {
  const text = source.replace(/\r\n/g, '\n')
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text)
  if (!m) return null
  return { data: parseContentYaml(m[1]!), body: m[2]! }
}

/** 本文を「## 見出し」ごとに分ける（コードブロック内の ## は無視） */
export function splitSections(body: string): {
  sections: { title: string; markdown: string }[]
  preamble: string
} {
  const sections: { title: string; markdown: string }[] = []
  let preamble = ''
  let inFence = false
  let current: { title: string; lines: string[] } | null = null
  for (const line of body.split('\n')) {
    if (/^(```|~~~)/.test(line.trim())) inFence = !inFence
    const h = !inFence ? /^##\s+(.+?)\s*$/.exec(line) : null
    if (h && !line.startsWith('###')) {
      if (current) sections.push({ title: current.title, markdown: current.lines.join('\n') })
      current = { title: h[1]!, lines: [] }
    } else if (current) {
      current.lines.push(line)
    } else {
      preamble += line + '\n'
    }
  }
  if (current) sections.push({ title: current.title, markdown: current.lines.join('\n') })
  return { sections, preamble }
}

function zodIssues(
  file: string,
  error: { issues: { path: PropertyKey[]; message: string }[] }
): ContentIssue[] {
  return error.issues.map((i) => ({
    file,
    message: `${i.path.length ? i.path.map(String).join('.') + ': ' : ''}${i.message}`
  }))
}

/** YAML ファイルを読む。読めないときは指摘を残して undefined を返す */
async function readYaml(path: string, file: string, issues: ContentIssue[]): Promise<unknown> {
  try {
    return parseContentYaml(await readFile(path, 'utf8'))
  } catch (e) {
    issues.push({
      file,
      message: `YAML として読めません: ${e instanceof Error ? e.message : String(e)}`
    })
    return undefined
  }
}

async function listDirs(path: string): Promise<string[]> {
  if (!existsSync(path)) return []
  const entries = await readdir(path, { withFileTypes: true })
  return entries.filter((e) => e.isDirectory()).map((e) => e.name)
}

export async function buildContent(contentDir: string): Promise<BuildResult> {
  const issues: ContentIssue[] = []
  const rel = (p: string) => relative(contentDir, p) || '.'
  const highlighter = await getHighlighter()

  // ---- 用語集 ----
  const glossaryPath = join(contentDir, 'glossary.yaml')
  let glossaryList: GlossaryEntry[] = []
  if (!existsSync(glossaryPath)) {
    issues.push({ file: 'glossary.yaml', message: 'ファイルがありません' })
  } else {
    const parsed = GlossaryFileSchema.safeParse(
      await readYaml(glossaryPath, 'glossary.yaml', issues)
    )
    if (parsed.success) glossaryList = parsed.data
    else issues.push(...zodIssues('glossary.yaml', parsed.error))
  }
  const glossary = new Map<string, GlossaryEntry>()
  for (const g of glossaryList) {
    if (glossary.has(g.term))
      issues.push({ file: 'glossary.yaml', message: `用語「${g.term}」が重複しています` })
    glossary.set(g.term, g)
  }

  // ---- 概念・実績・ミッション ----
  const meta = await readMeta(contentDir, issues)

  let ctx: RenderContext = { file: '', glossary, usedTerms: new Set(), issues }
  const marked = createMarkdown(highlighter, () => ctx)

  const courses: CourseSummary[] = []
  const lessons: Record<string, LessonContent> = {}
  const questions: Record<string, QuestionContent> = {}
  const questionFiles = new Map<string, string>()

  for (const lang of LANGUAGES) {
    const courseDir = join(contentDir, lang)
    const coursePath = join(courseDir, 'course.yaml')
    if (!existsSync(coursePath)) {
      issues.push({ file: rel(coursePath), message: 'ファイルがありません' })
      continue
    }
    const parsedCourse = CourseFileSchema.safeParse(
      await readYaml(coursePath, rel(coursePath), issues)
    )
    if (!parsedCourse.success) {
      issues.push(...zodIssues(rel(coursePath), parsedCourse.error))
      continue
    }
    const course: CourseFile = parsedCourse.data
    if (course.id !== lang) {
      issues.push({ file: rel(coursePath), message: `id は「${lang}」にしてください` })
    }
    const numbers = course.levels.map((l) => l.number)
    if (numbers.join(',') !== '1,2,3,4,5') {
      issues.push({ file: rel(coursePath), message: 'レベルは 1〜5 を順番に並べてください' })
    }

    // course.yaml に無いフォルダ（どこからも辿れない教材）を検出する
    const knownLevelDirs = new Set(course.levels.map((l) => `l${l.number}`))
    for (const d of await listDirs(courseDir)) {
      if (!knownLevelDirs.has(d))
        issues.push({ file: rel(join(courseDir, d)), message: 'course.yaml にないフォルダです' })
    }

    const summary: CourseSummary = {
      id: lang,
      title: course.title,
      tagline: course.tagline,
      description: course.description,
      levels: []
    }

    for (const level of course.levels) {
      const levelId = `${lang}.l${level.number}`
      const levelDir = join(courseDir, `l${level.number}`)
      const unitSlugs = new Set(level.units.map((u) => u.slug))
      for (const d of await listDirs(levelDir)) {
        if (!unitSlugs.has(d))
          issues.push({ file: rel(join(levelDir, d)), message: 'course.yaml にないユニットです' })
      }

      const levelSummary = {
        id: levelId,
        number: level.number,
        title: level.title,
        summary: level.summary,
        units: [] as CourseSummary['levels'][number]['units']
      }

      for (const unit of level.units) {
        const unitId = `${levelId}.${unit.slug}`
        const unitDir = join(levelDir, unit.slug)
        const unitSummary = {
          id: unitId,
          title: unit.title,
          summary: unit.summary,
          lessons: [] as LessonContent[]
        }

        const files = existsSync(unitDir)
          ? (await readdir(unitDir)).filter((f) => !f.startsWith('.')).sort()
          : []
        const seenOrder = new Set<string>()
        const seenQuestionOrder = new Set<string>()
        const unitQuestions: QuestionSummary[] = []
        for (const fileName of files) {
          const filePath = join(unitDir, fileName)
          const file = rel(filePath)
          const qm = QUESTION_FILE.exec(fileName)
          if (qm) {
            if (seenQuestionOrder.has(qm[1]!))
              issues.push({ file, message: `問題の番号 q${qm[1]} が重複しています` })
            seenQuestionOrder.add(qm[1]!)
            ctx = { file, glossary, usedTerms: new Set(), issues }
            let raw: unknown
            try {
              raw = parseContentYaml(await readFile(filePath, 'utf8'))
            } catch (e) {
              issues.push({ file, message: `YAML として読めません: ${(e as Error).message}` })
              continue
            }
            const q = buildQuestion(raw, {
              file,
              unitId,
              language: lang,
              block: (m) => marked.parse(m, { async: false }),
              inline: (m) => marked.parseInline(m, { async: false }),
              issues
            })
            if (!q) continue
            if (questions[q.id] || lessons[q.id]) {
              issues.push({ file, message: `ID「${q.id}」が重複しています` })
              continue
            }
            questions[q.id] = q
            questionFiles.set(q.id, file)
            const { id, title, type, language, difficulty, estimatedMinutes, lessonId } = q
            unitQuestions.push({
              id,
              title,
              type,
              language,
              difficulty,
              estimatedMinutes,
              lessonId
            })
            continue
          }
          const fm = LESSON_FILE.exec(fileName)
          if (!fm) {
            issues.push({
              file,
              message:
                'ファイル名は「01-slug.md」（レッスン）か「q01-slug.yaml」（問題）の形式にしてください'
            })
            continue
          }
          if (seenOrder.has(fm[1]!))
            issues.push({ file, message: `番号 ${fm[1]} が重複しています` })
          seenOrder.add(fm[1]!)

          let split: ReturnType<typeof splitFrontmatter>
          try {
            split = splitFrontmatter(await readFile(filePath, 'utf8'))
          } catch (e) {
            issues.push({
              file,
              message: `frontmatter を YAML として読めません: ${e instanceof Error ? e.message : String(e)}`
            })
            continue
          }
          if (!split) {
            issues.push({ file, message: '先頭に --- で囲んだ frontmatter が必要です' })
            continue
          }
          const meta = LessonFrontmatterSchema.safeParse(split.data)
          if (!meta.success) {
            issues.push(...zodIssues(file, meta.error))
            continue
          }
          const m = meta.data
          if (!m.id.startsWith(unitId + '.')) {
            issues.push({ file, message: `id は「${unitId}.」で始めてください（現在: ${m.id}）` })
          }
          if (lessons[m.id]) {
            issues.push({ file, message: `レッスン ID「${m.id}」が重複しています` })
            continue
          }

          const { sections: rawSections, preamble } = splitSections(split.body)
          if (preamble.trim())
            issues.push({ file, message: '最初の「## 見出し」より前に本文があります' })

          ctx = { file, glossary, usedTerms: new Set(), issues }
          const sections: LessonSection[] = []
          for (const s of rawSections) {
            const key = SECTION_KEYS[s.title]
            if (!key) {
              issues.push({
                file,
                message: `未知のセクション「${s.title}」です（使えるのは ${Object.keys(SECTION_KEYS).join('・')}）`
              })
              continue
            }
            if (sections.some((x) => x.key === key)) {
              issues.push({ file, message: `セクション「${s.title}」が重複しています` })
              continue
            }
            if (!s.markdown.trim())
              issues.push({ file, message: `セクション「${s.title}」が空です` })
            sections.push({ key, title: s.title, html: marked.parse(s.markdown, { async: false }) })
          }
          for (const req of REQUIRED_SECTIONS) {
            if (!sections.some((s) => s.key === req)) {
              const title = Object.entries(SECTION_KEYS).find(([, k]) => k === req)![0]
              issues.push({ file, message: `必須セクション「## ${title}」がありません` })
            }
          }
          const order = sections.map((s) => SECTION_ORDER.indexOf(s.key))
          if (order.some((v, i) => i > 0 && v < order[i - 1]!)) {
            issues.push({
              file,
              message:
                'セクションは 基礎解説 → コード例 → コードの解説 → まとめ の順に並べてください'
            })
          }

          const lesson: LessonContent = {
            id: m.id,
            title: m.title,
            theme: m.theme,
            estimatedMinutes: m.estimatedMinutes,
            objectives: m.objectives,
            sections,
            terms: [...ctx.usedTerms]
          }
          lessons[m.id] = lesson
          unitSummary.lessons.push(lesson)
        }

        levelSummary.units.push({
          id: unitSummary.id,
          title: unitSummary.title,
          summary: unitSummary.summary,
          lessons: unitSummary.lessons.map(({ id, title, theme, estimatedMinutes }) => ({
            id,
            title,
            theme,
            estimatedMinutes
          })),
          questions: unitQuestions
        })
      }
      summary.levels.push(levelSummary)
    }
    courses.push(summary)
  }

  // 問題の関連レッスンは、同じコースのレッスンでなければならない
  for (const q of Object.values(questions)) {
    if (!q.lessonId) continue
    const file = questionFiles.get(q.id) ?? q.id
    if (!lessons[q.lessonId]) {
      issues.push({ file, message: `関連レッスン「${q.lessonId}」がありません` })
    } else if (!q.lessonId.startsWith(`${q.language}.`)) {
      issues.push({ file, message: '関連レッスンは同じコースのレッスンにしてください' })
    }
  }

  // ---- プロジェクト（Phase 4） ----
  const projects: ProjectContent[] = []
  const projectsDir = join(contentDir, 'projects')
  for (const d of await listDirs(projectsDir)) {
    if (!(LANGUAGES as readonly string[]).includes(d))
      issues.push({
        file: rel(join(projectsDir, d)),
        message: 'フォルダ名は python・java・css のどれかにしてください'
      })
  }
  for (const lang of LANGUAGES) {
    const dir = join(projectsDir, lang)
    if (!existsSync(dir)) continue
    const seenOrder = new Set<string>()
    for (const fileName of (await readdir(dir)).filter((f) => !f.startsWith('.')).sort()) {
      const filePath = join(dir, fileName)
      const file = rel(filePath)
      const pm = PROJECT_FILE.exec(fileName)
      if (!pm) {
        issues.push({ file, message: 'ファイル名は「01-slug.yaml」の形にしてください' })
        continue
      }
      if (seenOrder.has(pm[1]!)) issues.push({ file, message: `番号 ${pm[1]} が重複しています` })
      seenOrder.add(pm[1]!)
      const raw = await readYaml(filePath, file, issues)
      if (raw === undefined) continue
      ctx = { file, glossary, usedTerms: new Set(), issues }
      const project = buildProject(raw, {
        file,
        language: lang,
        slug: pm[2]!,
        block: (m) => marked.parse(m, { async: false }),
        inline: (m) => marked.parseInline(m, { async: false }),
        issues
      })
      if (!project) continue
      if (projects.some((x) => x.id === project.id)) {
        issues.push({ file, message: `プロジェクト ID「${project.id}」が重複しています` })
        continue
      }
      for (const lessonId of project.requires) {
        if (!lessons[lessonId]) {
          issues.push({ file, message: `requires のレッスン「${lessonId}」がありません` })
        } else if (!lessonId.startsWith(`${lang}.`)) {
          issues.push({ file, message: `requires には ${lang} のレッスンを指定してください` })
        }
      }
      projects.push(project)
    }
  }

  checkMeta(meta, { courses, lessons, questions, questionFiles, projects }, issues)

  if (issues.length > 0) return { bundle: null, issues }

  const payload = { courses, lessons, questions, glossary: glossaryList, ...meta, projects }
  const version = createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12)
  return {
    bundle: { version, generatedAt: new Date().toISOString(), ...payload },
    issues
  }
}
