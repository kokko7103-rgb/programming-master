/**
 * 教材のプロジェクトの検証（実際に実行して確かめる）。
 *  - 完成例は、すべての手順のテストにまとめて合格する（画面で最後の手順を確かめるときと同じ）
 *  - 初期コードは、最初の手順のテストに落ちる（何もしなくても進める手順を作らない）
 *  - 誤答例（wrongAnswers）は、その手順までのテストに落ちる（テストが甘くないか）
 *
 * 実行環境の用意は questions.test.ts と同じ（Python は Pyodide、Java は同梱の JDK、CSS は Chromium）。
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, type Browser, type Page } from '@playwright/test'
import { build } from 'esbuild'
import { loadPyodide } from 'pyodide'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { JavaRunner } from '../../src/main/java/java-runner'
import { freeProjectTemplate } from '../../src/shared/projects'
import { PythonSession, type PyodideLike } from '../../src/shared/python/run-python'
import type { CodeFile, RunRequest, RunResult, TestCase } from '../../src/shared/runner-types'
import type { ContentBundle, ProjectContent } from '../../src/shared/types'

const ROOT = resolve(import.meta.dirname, '../..')
const bundle = JSON.parse(
  readFileSync(resolve(ROOT, 'resources/content.json'), 'utf8')
) as ContentBundle
const projects = bundle.projects ?? []
const byLanguage = (lang: string) => projects.filter((p) => p.language === lang)

interface Case {
  label: string
  files: CodeFile[]
  tests: TestCase[]
  expectPass: boolean
}

function cases(p: ProjectContent): Case[] {
  const solution = p.files.map((f) => ({ path: f.path, content: f.solution }))
  const testsUpTo = (stepId: string) =>
    p.steps.slice(0, p.steps.findIndex((s) => s.id === stepId) + 1).flatMap((s) => s.tests)
  return [
    {
      label: '完成例は、すべての手順に合格する',
      files: solution,
      tests: p.steps.flatMap((s) => s.tests),
      expectPass: true
    },
    {
      label: '初期コードは、最初の手順に合格しない',
      files: p.files.map((f) => ({ path: f.path, content: f.starter })),
      tests: p.steps[0]!.tests,
      expectPass: false
    },
    // 誤答例：書いていないファイルは完成例のまま
    ...p.wrongAnswers.map((w) => ({
      label: `誤答例「${w.note}」は、手順「${w.step}」までで不合格になる`,
      files: solution.map((f) => ({ path: f.path, content: w.files[f.path] ?? f.content })),
      tests: testsUpTo(w.step),
      expectPass: false
    }))
  ]
}

function request(p: ProjectContent, c: Case): RunRequest {
  return { language: p.language, files: c.files, entry: p.entry, stdin: p.stdin, tests: c.tests }
}

function passed(r: RunResult, c: Case): boolean {
  return (
    r.status === 'ok' &&
    (r.tests ?? []).length === c.tests.length &&
    r.tests!.every((t) => t.passed)
  )
}

function describeFailure(r: RunResult): string {
  const failed = (r.tests ?? [])
    .filter((t) => !t.passed)
    .map((t) => `${t.id} ${t.name}: ${t.message ?? ''} actual=${JSON.stringify(t.actual)}`)
  return `status=${r.status} ${r.notice ?? ''} ${r.stderr.slice(0, 400)} ${failed.join(' / ')}`
}

it('プロジェクトが各言語に 1 つ以上ある', () => {
  for (const lang of ['python', 'java', 'css']) expect(byLanguage(lang).length).toBeGreaterThan(0)
})

it('テストの ID は「手順の ID.」で始まり、重複しない', () => {
  for (const p of projects) {
    const ids = p.steps.flatMap((s) => s.tests.map((t) => t.id))
    expect(new Set(ids).size, p.id).toBe(ids.length)
    for (const s of p.steps) for (const t of s.tests) expect(t.id.startsWith(`${s.id}.`)).toBe(true)
  }
})

describe('Python のプロジェクト', () => {
  let session: PythonSession
  beforeAll(async () => {
    const py = await loadPyodide({ indexURL: resolve(ROOT, 'node_modules/pyodide') + '/' })
    session = new PythonSession(
      py as unknown as PyodideLike,
      readFileSync(resolve(ROOT, 'src/shared/python/harness.py'), 'utf8')
    )
  }, 60_000)

  for (const p of byLanguage('python')) {
    for (const c of cases(p)) {
      it(`${p.id}：${c.label}`, () => {
        // でたらめな値を使うプロジェクトもあるので、何回か続けて確かめる
        for (let i = 0; i < (c.expectPass ? 5 : 1); i++) {
          const r = session.run(request(p, c))
          expect(passed(r, c), describeFailure(r)).toBe(c.expectPass)
        }
      })
    }
  }

  it('自由制作の最初のファイルは、そのまま実行できる', () => {
    const r = session.run({
      language: 'python',
      files: freeProjectTemplate('python', 'テスト'),
      entry: 'main.py',
      stdin: ''
    })
    expect(r.status, r.stderr).toBe('ok')
    expect(r.stdout).toBe('こんにちは！\n')
  })
})

const javaHome = resolve(ROOT, 'resources/jdk')
const hasJava = ['java', 'java.exe'].some((f) => existsSync(resolve(javaHome, 'bin', f)))

describe.skipIf(!hasJava)('Java のプロジェクト', () => {
  const runner = new JavaRunner({ javaHome, toolsDir: resolve(ROOT, 'resources/java-tools') })

  for (const p of byLanguage('java')) {
    for (const c of cases(p)) {
      it(`${p.id}：${c.label}`, async () => {
        const r = await runner.run(request(p, c))
        expect(r.status).not.toBe('unavailable')
        expect(passed(r, c), describeFailure(r)).toBe(c.expectPass)
      }, 120_000)
    }
  }

  it('自由制作：最初のファイルに、追加したクラスのファイルを足しても実行できる', async () => {
    const [main] = freeProjectTemplate('java', '図書の管理')
    const r = await runner.run({
      language: 'java',
      files: [
        {
          path: 'Main.java',
          content: main!.content.replace(
            'IO.println("こんにちは！");',
            'IO.println(new Book("坊っちゃん").label());'
          )
        },
        {
          path: 'Book.java',
          content:
            'class Book {\n    private final String title;\n    Book(String title) { this.title = title; }\n    String label() { return "『" + title + "』"; }\n}\n'
        }
      ],
      entry: 'Main.java',
      stdin: ''
    })
    expect(r.status, r.stderr).toBe('ok')
    expect(r.stdout).toBe('『坊っちゃん』\n')
  }, 120_000)
})

describe('CSS のプロジェクト', () => {
  let browser: Browser
  let page: Page

  beforeAll(async () => {
    const out = await build({
      entryPoints: [resolve(ROOT, 'src/renderer/src/runners/css/css-grader.ts')],
      bundle: true,
      write: false,
      format: 'iife',
      globalName: 'CssGrader',
      alias: { '@shared': resolve(ROOT, 'src/shared') },
      platform: 'browser'
    })
    browser = await chromium.launch()
    page = await browser.newPage()
    await page.setContent('<!doctype html><html><body></body></html>')
    await page.addScriptTag({ content: out.outputFiles[0]!.text })
  }, 60_000)

  afterAll(async () => {
    await browser?.close()
  })

  for (const p of byLanguage('css')) {
    for (const c of cases(p)) {
      it(`${p.id}：${c.label}`, async () => {
        const r = await page.evaluate(
          (req) =>
            (
              globalThis as unknown as {
                CssGrader: { gradeCss: (r: unknown) => Promise<RunResult> }
              }
            ).CssGrader.gradeCss(req),
          request(p, c)
        )
        expect(passed(r, c), describeFailure(r)).toBe(c.expectPass)
      })
    }
  }
})
