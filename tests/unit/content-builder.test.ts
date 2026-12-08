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

/** 概念・実績・ミッションの最小の定義（本物はレッスンを参照するので、レッスンを差し替えるテストでは使えない） */
const MINIMAL_META: Record<string, string> = {
  'concepts.yaml': '- { id: python.print, label: 表示, description: テスト用 }\n',
  'achievements.yaml':
    '- { id: first-lesson, title: はじめ, description: テスト用, icon: star, condition: { type: lessons_completed, count: 1 } }\n',
  'missions.yaml':
    "- { id: study-goal, title: '{target} 分学習する', metric: study_minutes, target: goal, pick: always }\n"
}

/** 本物の course.yaml と glossary.yaml を使い、レッスンだけ差し替えた教材フォルダを作る */
function fixture(lessons: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'cq-content-'))
  temps.push(dir)
  cpSync(join(CONTENT_DIR, 'glossary.yaml'), join(dir, 'glossary.yaml'))
  for (const [name, text] of Object.entries(MINIMAL_META)) writeFileSync(join(dir, name), text)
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

  it('frontmatter が YAML として読めないときは、止まらずに指摘する', async () => {
    const dir = fixture({
      'python/l1/intro/01-sample.md': validLesson().replace(
        'estimatedMinutes: 5',
        'estimatedMinutes: 5\nnotes:\n  - { と } の対応'
      )
    })
    const { bundle, issues } = await buildContent(dir)
    expect(bundle).toBeNull()
    expect(issues.some((i) => i.message.startsWith('frontmatter を YAML として読めません'))).toBe(
      true
    )
  })

  it('値の先頭の & や ! は YAML の記号として読まれて文字が消えるので、引用符を求める', async () => {
    const dir = fixture({
      'python/l1/intro/01-sample.md': validLesson().replace(
        'estimatedMinutes: 5',
        'estimatedMinutes: 5\nnotes:\n  - && と || で組み合わせる\n  - ! で反対にする'
      )
    })
    const { bundle, issues } = await buildContent(dir)
    expect(bundle).toBeNull()
    const message = issues.find((i) => i.file.endsWith('01-sample.md'))?.message ?? ''
    expect(message).toContain('「&&」')
    expect(message).toContain('「!」')
    expect(message).toContain('引用符で囲んでください')
  })

  it('引用符で囲めば & や ! で始まる値も使える', async () => {
    const dir = fixture({
      'python/l1/intro/01-sample.md': validLesson().replace(
        'theme: テスト用',
        "theme: '&& と || で組み合わせる'"
      )
    })
    const { bundle, issues } = await buildContent(dir)
    expect(issues).toEqual([])
    expect(Object.values(bundle!.lessons)[0]?.theme).toBe('&& と || で組み合わせる')
  })

  it('course.yaml が YAML として読めないときも、止まらずに指摘する', async () => {
    const dir = fixture({})
    writeFileSync(join(dir, 'python/course.yaml'), 'title: [閉じていない')
    const { bundle, issues } = await buildContent(dir)
    expect(bundle).toBeNull()
    expect(
      issues.some(
        (i) => i.file === 'python/course.yaml' && i.message.startsWith('YAML として読めません')
      )
    ).toBe(true)
  })
})

describe('問題ファイルの検証', () => {
  /** CSS の問題（index.html は変更できないファイル）。files の部分だけ差し替える */
  const cssQuestion = (files: string) => `id: css.l1.html.q-sample
title: サンプル
type: code
difficulty: 1
concepts: [css.sample]
estimatedMinutes: 2
prompt: 問題文
explanation: 解説
files:
${files}
tests:
  - name: 見出しが赤い
    selector: h1
    style:
      color: red
`
  const build = async (files: string) => {
    const dir = fixture({ 'css/l1/html/q01-sample.yaml': cssQuestion(files) })
    writeFileSync(
      join(dir, 'concepts.yaml'),
      MINIMAL_META['concepts.yaml'] +
        '- { id: css.sample, label: サンプル, description: テスト用 }\n'
    )
    return buildContent(dir)
  }
  const html = `  - path: index.html
    readonly: true
    starter: '<h1>見出し</h1>'`
  const css = `  - path: style.css
    starter: ''
    solution: 'h1 { color: red; }'`

  it('変更できないファイルは solution を省略でき、starter と同じ内容になる', async () => {
    const { bundle, issues } = await build(`${html}\n${css}`)
    expect(issues).toEqual([])
    const q = bundle!.questions['css.l1.html.q-sample']
    expect(q?.type).toBe('code')
    if (q?.type === 'code') {
      expect(q.files[0]).toMatchObject({ path: 'index.html', solution: '<h1>見出し</h1>' })
    }
  })

  it('変更できるファイルで solution を省略すると指摘する', async () => {
    const { issues } = await build(`${html}\n  - path: style.css\n    starter: ''`)
    expect(issues.some((i) => i.message.includes('solution（模範解答）が必要です'))).toBe(true)
  })

  it('変更できないファイルの solution が starter と違うと指摘する', async () => {
    const { issues } = await build(`${html}\n    solution: '<h1>別の内容</h1>'\n${css}`)
    expect(issues.some((i) => i.message.includes('index.html は変更できない'))).toBe(true)
  })

  it('CSS の size の検査は width か height が必要', async () => {
    const dir = fixture({
      'css/l1/html/q01-sample.yaml': cssQuestion(`${html}\n${css}`).replace(
        '    style:\n      color: red\n',
        '    size: {}\n'
      )
    })
    writeFileSync(
      join(dir, 'concepts.yaml'),
      MINIMAL_META['concepts.yaml'] +
        '- { id: css.sample, label: サンプル, description: テスト用 }\n'
    )
    const { issues } = await buildContent(dir)
    expect(issues.some((i) => i.message.includes('width か height が必要です'))).toBe(true)
  })
})

describe('概念・実績・ミッションの検証（Phase 3）', () => {
  /** MINIMAL_META の一部を差し替える */
  function withMeta(meta: Record<string, string>, lessons: Record<string, string> = {}): string {
    const dir = fixture(lessons)
    for (const [name, text] of Object.entries(meta)) writeFileSync(join(dir, name), text)
    return dir
  }

  it('最小の定義はすべての検証に通る', async () => {
    const { bundle, issues } = await buildContent(fixture({}))
    expect(issues).toEqual([])
    expect(bundle?.concepts.map((c) => c.id)).toEqual(['python.print'])
    expect(bundle?.achievements).toHaveLength(1)
    expect(bundle?.missions).toHaveLength(1)
  })

  it('ないレッスンを参照する概念を指摘する', async () => {
    const dir = withMeta({
      'concepts.yaml':
        '- { id: python.print, label: 表示, description: d, lesson: python.l1.intro.missing }\n'
    })
    const { issues } = await buildContent(dir)
    expect(issues.map((i) => i.message)).toContain(
      '概念「python.print」のレッスン「python.l1.intro.missing」がありません'
    )
  })

  it('別の言語のレッスンを参照する概念を指摘する', async () => {
    const dir = withMeta(
      {
        'concepts.yaml':
          '- { id: java.println, label: 表示, description: d, lesson: python.l1.intro.sample }\n'
      },
      { 'python/l1/intro/01-sample.md': validLesson() }
    )
    const { issues } = await buildContent(dir)
    expect(issues.map((i) => i.message)).toContain(
      '概念「java.println」のレッスンは同じ言語のレッスンにしてください'
    )
  })

  it('概念の ID の重複を指摘する', async () => {
    const dir = withMeta({
      'concepts.yaml':
        '- { id: python.print, label: 表示, description: d }\n- { id: python.print, label: 表示2, description: d }\n'
    })
    const { issues } = await buildContent(dir)
    expect(issues.map((i) => i.message)).toContain('概念「python.print」が重複しています')
  })

  it('course.yaml にないユニットの修了を条件にした実績を指摘する', async () => {
    const dir = withMeta({
      'achievements.yaml':
        '- { id: unit, title: 修了, description: d, icon: graduation-cap, condition: { type: unit_completed, unit: python.l1.nowhere } }\n'
    })
    const { issues } = await buildContent(dir)
    expect(issues.map((i) => i.message)).toContain(
      '実績「unit」のユニット「python.l1.nowhere」が course.yaml にありません'
    )
  })

  it('レベルの修了：教材準備中のユニットがあるレベルを指摘する', async () => {
    const dir = withMeta(
      {
        'achievements.yaml':
          '- { id: py-l1, title: 修了, description: d, icon: medal, condition: { type: level_completed, language: python, level: 1 } }\n'
      },
      { 'python/l1/intro/01-sample.md': validLesson() }
    )
    const { issues } = await buildContent(dir)
    // この教材では、LEVEL 1 の「変数・データ型」などのユニットにレッスンがない
    expect(issues.map((i) => `${i.file}: ${i.message}`)).toContainEqual(
      expect.stringMatching(
        /^achievements\.yaml: 実績「py-l1」の python の LEVEL 1 には、教材準備中のユニット（変数・データ型/
      )
    )
  })

  it('レベルの修了：LEVEL は 1〜5', async () => {
    const dir = withMeta({
      'achievements.yaml':
        '- { id: py-l9, title: 修了, description: d, icon: medal, condition: { type: level_completed, language: python, level: 9 } }\n'
    })
    const { issues } = await buildContent(dir)
    expect(issues.map((i) => `${i.file}: ${i.message}`)).toContainEqual(
      expect.stringMatching(/^achievements\.yaml: 0\.condition\.level/)
    )
  })

  it('使えないアイコンの実績を拒否する', async () => {
    const dir = withMeta({
      'achievements.yaml':
        '- { id: a, title: t, description: d, icon: rocket, condition: { type: level, level: 2 } }\n'
    })
    const { bundle, issues } = await buildContent(dir)
    expect(bundle).toBeNull()
    expect(issues.some((i) => i.file === 'achievements.yaml')).toBe(true)
  })

  it('title に {target} がないミッションを指摘する', async () => {
    const dir = withMeta({
      'missions.yaml':
        '- { id: m, title: たくさん学習する, metric: study_minutes, target: 30, pick: always }\n'
    })
    const { issues } = await buildContent(dir)
    expect(issues.map((i) => i.message)).toContain(
      'ミッション「m」の title に {target}（目標の数）を入れてください'
    )
  })

  it('target: goal を学習時間以外のミッションに使うと指摘する', async () => {
    const dir = withMeta({
      'missions.yaml':
        "- { id: m, title: '{target} 問解く', metric: questions_correct, target: goal, pick: random }\n"
    })
    const { issues } = await buildContent(dir)
    expect(issues.map((i) => i.message)).toContain(
      'ミッション「m」：target: goal は study_minutes でだけ使えます'
    )
  })

  it('定義ファイルがなければ指摘する', async () => {
    const dir = fixture({})
    rmSync(join(dir, 'missions.yaml'))
    const { bundle, issues } = await buildContent(dir)
    expect(bundle).toBeNull()
    expect(issues).toContainEqual({ file: 'missions.yaml', message: 'ファイルがありません' })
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
