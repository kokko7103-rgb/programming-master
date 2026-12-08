/**
 * 教材の問題の検証（実際に実行して確かめる）。
 *  - 模範解答は、すべてのテストに合格する
 *  - 初期コードは、少なくとも 1 つのテストに落ちる（何もしなくても正解になる問題を作らない）
 *  - 誤答例（wrongAnswers）は、少なくとも 1 つのテストに落ちる（テストが甘くないか）
 *
 * Python は Pyodide（Node）、Java は同梱する JDK（npm run java:prepare が必要。無ければスキップ）、
 * CSS は Playwright の Chromium に採点プログラムを読み込んで実行する。
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, type Browser, type Page } from '@playwright/test'
import { build } from 'esbuild'
import { loadPyodide } from 'pyodide'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { JavaRunner } from '../../src/main/java/java-runner'
import { PythonSession, type PyodideLike } from '../../src/shared/python/run-python'
import type { CodeFile, RunRequest, RunResult } from '../../src/shared/runner-types'
import type { CodeQuestionContent, ContentBundle } from '../../src/shared/types'

const ROOT = resolve(import.meta.dirname, '../..')
const bundle = JSON.parse(
  readFileSync(resolve(ROOT, 'resources/content.json'), 'utf8')
) as ContentBundle
const codeQuestions = Object.values(bundle.questions).filter(
  (q): q is CodeQuestionContent => q.type === 'code' || q.type === 'fix' || q.type === 'practical'
)
const byLanguage = (lang: string) => codeQuestions.filter((q) => q.language === lang)

type Variant = { label: string; files: CodeFile[]; expectPass: boolean }

/** 1 問から、確かめるコードの組み合わせ（模範解答・初期コード・誤答例）を作る */
function variants(q: CodeQuestionContent): Variant[] {
  const solution = q.files.map((f) => ({ path: f.path, content: f.solution }))
  const starter = q.files.map((f) => ({
    path: f.path,
    content: f.readonly ? f.solution : f.starter
  }))
  const list: Variant[] = [
    { label: '模範解答', files: solution, expectPass: true },
    { label: '初期コード', files: starter, expectPass: false }
  ]
  for (const w of q.wrongAnswers) {
    list.push({
      label: `誤答例「${w.note}」`,
      // 誤答例に書いていないファイルは初期コードのまま
      files: starter.map((f) => ({ path: f.path, content: w.files[f.path] ?? f.content })),
      expectPass: false
    })
  }
  return list
}

function passed(r: RunResult, q: CodeQuestionContent): boolean {
  return (
    r.status === 'ok' &&
    (r.tests ?? []).length === q.tests.length &&
    r.tests!.every((t) => t.passed)
  )
}

function describeFailure(r: RunResult): string {
  const failed = (r.tests ?? [])
    .filter((t) => !t.passed)
    .map((t) => `${t.name}: ${t.message ?? ''} actual=${JSON.stringify(t.actual)}`)
  return `status=${r.status} ${r.notice ?? ''} ${r.stderr.slice(0, 400)} ${failed.join(' / ')}`
}

function request(q: CodeQuestionContent, files: CodeFile[]): RunRequest {
  return { language: q.language, files, entry: q.entry, stdin: '', tests: q.tests }
}

it('問題が 1 問以上ある', () => {
  expect(Object.keys(bundle.questions).length).toBeGreaterThan(0)
})

// ---------- Python ----------

describe('Python の問題', () => {
  let session: PythonSession
  beforeAll(async () => {
    const py = await loadPyodide({ indexURL: resolve(ROOT, 'node_modules/pyodide') + '/' })
    session = new PythonSession(
      py as unknown as PyodideLike,
      readFileSync(resolve(ROOT, 'src/shared/python/harness.py'), 'utf8')
    )
  }, 60_000)

  for (const q of byLanguage('python')) {
    for (const v of variants(q)) {
      it(`${q.id}：${v.label}は${v.expectPass ? '合格する' : '不合格になる'}`, () => {
        const r = session.run(request(q, v.files))
        expect(passed(r, q), describeFailure(r)).toBe(v.expectPass)
      })
    }
  }
})

// ---------- Java ----------

const javaHome = resolve(ROOT, 'resources/jdk')
const hasJava = ['java', 'java.exe'].some((f) => existsSync(resolve(javaHome, 'bin', f)))

describe.skipIf(!hasJava)('Java の問題', () => {
  const runner = new JavaRunner({ javaHome, toolsDir: resolve(ROOT, 'resources/java-tools') })

  for (const q of byLanguage('java')) {
    for (const v of variants(q)) {
      it(`${q.id}：${v.label}は${v.expectPass ? '合格する' : '不合格になる'}`, async () => {
        const r = await runner.run(request(q, v.files))
        expect(r.status).not.toBe('unavailable')
        expect(passed(r, q), describeFailure(r)).toBe(v.expectPass)
      }, 60_000)
    }
  }
})

// ---------- CSS ----------

describe('CSS の問題', () => {
  let browser: Browser
  let page: Page

  beforeAll(async () => {
    // 画面と同じ採点プログラムを 1 つのファイルにまとめ、ブラウザに読み込む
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

  for (const q of byLanguage('css')) {
    for (const v of variants(q)) {
      it(`${q.id}：${v.label}は${v.expectPass ? '合格する' : '不合格になる'}`, async () => {
        const r = await page.evaluate(
          (req) =>
            (
              globalThis as unknown as {
                CssGrader: { gradeCss: (r: unknown) => Promise<RunResult> }
              }
            ).CssGrader.gradeCss(req),
          request(q, v.files)
        )
        expect(passed(r, q), describeFailure(r)).toBe(v.expectPass)
      })
    }
  }
})
