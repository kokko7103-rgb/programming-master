import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildContent, splitSections } from '../../scripts/lib/content-builder'

const CONTENT_DIR = resolve(__dirname, '../../content')

const temps: string[] = []
afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true })
})

/** 本物の course.yaml と glossary.yaml を使い、レッスンだけ差し替えた教材フォルダを作る */
function fixture(lessons: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'cq-content-'))
  temps.push(dir)
  cpSync(join(CONTENT_DIR, 'glossary.yaml'), join(dir, 'glossary.yaml'))
  for (const lang of ['python', 'java', 'css']) {
    mkdirSync(join(dir, lang), { recursive: true })
    cpSync(join(CONTENT_DIR, lang, 'course.yaml'), join(dir, lang, 'course.yaml'))
  }
  for (const [path, text] of Object.entries(lessons)) {
    const full = join(dir, path)
    mkdirSync(resolve(full, '..'), { recursive: true })
    writeFileSync(full, text)
  }
  return dir
}

const validLesson = (id = 'python.l1.intro.sample', extra = '') => `---
id: ${id}
title: サンプル
theme: テスト用
objectives:
  - テストできる
estimatedMinutes: 5
---

## 基礎解説

[[関数]]の説明です。${extra}

## コード例

\`\`\`python
print("hi")
\`\`\`

## コードの解説

説明です。
`

describe('同梱の教材', () => {
  it('すべての検証に通る', async () => {
    const { bundle, issues } = await buildContent(CONTENT_DIR)
    expect(issues).toEqual([])
    expect(bundle).not.toBeNull()
    expect(bundle!.courses.map((c) => c.id)).toEqual(['python', 'java', 'css'])
    for (const course of bundle!.courses) {
      expect(course.levels.map((l) => l.number)).toEqual([1, 2, 3, 4, 5])
    }
  })

  it('全レッスンに必須セクションがあり、用語はすべて用語集にある', async () => {
    const { bundle } = await buildContent(CONTENT_DIR)
    const terms = new Set(bundle!.glossary.map((g) => g.term))
    for (const lesson of Object.values(bundle!.lessons)) {
      const keys = lesson.sections.map((s) => s.key)
      expect(keys).toEqual(expect.arrayContaining(['basics', 'example', 'explanation']))
      for (const t of lesson.terms) expect(terms.has(t)).toBe(true)
    }
  })
})

describe('教材の書式', () => {
  /** 表示幅（全角 = 2 桁）。コードは全角が半角のちょうど 2 倍になる等幅フォントで表示する */
  const width = (s: string) =>
    [...s].reduce((w, c) => w + (/[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(c) ? 2 : 1), 0)

  it('コード例の行末コメントは表示位置がそろっている', async () => {
    const { readdirSync, readFileSync } = await import('node:fs')
    const files = (readdirSync(CONTENT_DIR, { recursive: true }) as string[]).filter((f) =>
      f.endsWith('.md')
    )
    const problems: string[] = []
    for (const f of files) {
      const text = readFileSync(join(CONTENT_DIR, f), 'utf8')
      for (const [, block] of text.matchAll(/```(?:python|java|css|html)[^\n]*\n([\s\S]*?)```/g)) {
        const cols = block!
          .split('\n')
          .map((line) => ({ line, m: /(\s{2,})(#|\/\/|\/\*)/.exec(line) }))
          .filter(({ line, m }) => m && line.slice(0, m.index).trim())
          .map(({ line, m }) => ({ line, col: width(line.slice(0, m!.index + m![1]!.length)) }))
        if (new Set(cols.map((c) => c.col)).size > 1)
          problems.push(`${f}:\n${cols.map((c) => `  ${c.col} ${c.line}`).join('\n')}`)
      }
    }
    expect(problems).toEqual([])
  })
})

describe('教材の検証', () => {
  it('正しいレッスンを受け付け、用語をボタンに変換する', async () => {
    const dir = fixture({ 'python/l1/intro/01-sample.md': validLesson() })
    const { bundle, issues } = await buildContent(dir)
    expect(issues).toEqual([])
    const lesson = bundle!.lessons['python.l1.intro.sample']!
    expect(lesson.terms).toEqual(['関数'])
    expect(lesson.sections[0]!.html).toContain(
      '<button type="button" class="term" data-term="関数">関数</button>'
    )
    expect(lesson.sections[1]!.html).toContain('class="code-block"')
  })

  it('必須セクションが欠けていると指摘する', async () => {
    const text = validLesson().replace(/## コードの解説[\s\S]*$/, '')
    const dir = fixture({ 'python/l1/intro/01-sample.md': text })
    const { bundle, issues } = await buildContent(dir)
    expect(bundle).toBeNull()
    expect(issues.map((i) => i.message)).toContain('必須セクション「## コードの解説」がありません')
  })

  it('用語集にない用語を指摘する', async () => {
    const dir = fixture({
      'python/l1/intro/01-sample.md': validLesson(undefined, '[[存在しない用語]]')
    })
    const { issues } = await buildContent(dir)
    expect(issues.map((i) => i.message)).toContain(
      '用語「存在しない用語」が glossary.yaml にありません'
    )
  })

  it('ユニットと合わない ID を指摘する', async () => {
    const dir = fixture({ 'python/l1/intro/01-sample.md': validLesson('python.l2.loops.sample') })
    const { issues } = await buildContent(dir)
    expect(issues.some((i) => i.message.includes('python.l1.intro.'))).toBe(true)
  })

  it('ID の重複を指摘する', async () => {
    const dir = fixture({
      'python/l1/intro/01-a.md': validLesson(),
      'python/l1/intro/02-b.md': validLesson()
    })
    const { issues } = await buildContent(dir)
    expect(issues.some((i) => i.message.includes('重複'))).toBe(true)
  })

  it('生の HTML と https 以外のリンクを拒否する', async () => {
    const dir = fixture({
      'python/l1/intro/01-sample.md': validLesson(
        undefined,
        '\n\n<div>raw</div>\n\n[link](http://example.com)'
      )
    })
    const { issues } = await buildContent(dir)
    const messages = issues.map((i) => i.message)
    expect(messages.some((m) => m.includes('生の HTML'))).toBe(true)
    expect(messages.some((m) => m.includes('https://'))).toBe(true)
  })

  it('course.yaml にないユニットのフォルダを指摘する', async () => {
    const dir = fixture({
      'python/l1/unknown-unit/01-sample.md': validLesson('python.l1.unknown-unit.sample')
    })
    const { issues } = await buildContent(dir)
    expect(issues.some((i) => i.message === 'course.yaml にないユニットです')).toBe(true)
  })

  it('frontmatter のスキーマ違反を指摘する', async () => {
    const dir = fixture({
      'python/l1/intro/01-sample.md': validLesson().replace(
        'estimatedMinutes: 5',
        'estimatedMinutes: 0'
      )
    })
    const { issues } = await buildContent(dir)
    expect(issues.some((i) => i.message.startsWith('estimatedMinutes'))).toBe(true)
  })
})

describe('splitSections', () => {
  it('コードブロック内の ## を見出しとして扱わない', () => {
    const { sections } = splitSections(
      '## 基礎解説\n\n```python\n## not heading\n```\n\n## コード例\nx'
    )
    expect(sections.map((s) => s.title)).toEqual(['基礎解説', 'コード例'])
  })
})
