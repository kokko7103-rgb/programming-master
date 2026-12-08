/**
 * レッスンのコード例の検証（実際に実行して確かめる）。
 * Python・Java のコード例のすぐ後に ```output（実行結果）があれば、アプリと同じ実行系で動かして比べる。
 * コード例と実行結果の間に ```text 入力 があれば、それを標準入力として渡す。
 *
 *  - 正常に終わるコード例：出力が実行結果と一致する（行末の空白と最後の空行は無視）
 *  - エラーになるコード例（エラーの読み方を説明する例）：実行結果のうちエラーの種類と内容の行
 *    （Python は「NameError: …」、Java は「エラー: …」「…Exception: …」）が、実際の出力に含まれる
 *
 * Java は同梱する JDK（npm run java:prepare）があるときだけ確かめる。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadPyodide } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import { JavaRunner } from '../../src/main/java/java-runner'
import { normalizeOutput } from '../../src/shared/output-compare'
import { PythonSession, type PyodideLike } from '../../src/shared/python/run-python'
import type { RunResult } from '../../src/shared/runner-types'

const ROOT = resolve(import.meta.dirname, '../..')
const CONTENT = join(ROOT, 'content')

interface Example {
  file: string
  index: number
  language: 'python' | 'java'
  code: string
  stdin: string
  expected: string
}

/** コード例 → （入力）→ 実行結果 の並びを集める */
function collect(): Example[] {
  const out: Example[] = []
  const files = (readdirSync(CONTENT, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.md') && !f.endsWith('README.md'))
    .sort()
  const re =
    /```(python|java)[^\n]*\n((?:(?!```)[\s\S])*)```\s*(?:```text 入力\n([\s\S]*?)```\s*)?```output\n([\s\S]*?)```/g
  for (const f of files) {
    const text = readFileSync(join(CONTENT, f), 'utf8')
    let i = 0
    for (const m of text.matchAll(re)) {
      out.push({
        file: f,
        index: ++i,
        language: m[1] as 'python' | 'java',
        code: m[2]!,
        stdin: m[3] ?? '',
        expected: m[4]!
      })
    }
  }
  return out
}

const examples = collect()

function check(e: Example, r: RunResult) {
  const actual = r.stdout + r.stderr
  if (r.status === 'ok') {
    expect(normalizeOutput(r.stdout).trimEnd(), `${e.file} の ${e.index} つ目のコード例`).toBe(
      normalizeOutput(e.expected).trimEnd()
    )
  } else {
    // エラーの種類と内容の行（ファイル名・行番号の表示や「エラー1個」の集計は実行環境によって違うので比べない）
    const lines = e.expected
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /(Error|Exception|エラー:)/.test(l))
    expect(
      lines.length,
      `${e.file} の ${e.index} つ目：実行結果にエラーの行がない（${r.status}）`
    ).toBeGreaterThan(0)
    // 実行時エラーより前に表示された部分は、そのまま比べる
    const before = e.expected.split(/^(?:Traceback|Exception in thread)/m)[0]!
    if (r.status === 'runtime_error') {
      expect(normalizeOutput(r.stdout).trimEnd(), `${e.file} の ${e.index} つ目のコード例`).toBe(
        normalizeOutput(before).trimEnd()
      )
    }
    for (const l of lines) {
      const message = l.replace(/^\S+\.java:\d+: /, '')
      expect(actual, `${e.file} の ${e.index} つ目のコード例（${r.status}）`).toContain(message)
    }
  }
}

it('実行結果つきのコード例がある', () => {
  expect(examples.length).toBeGreaterThan(0)
})

describe('Python のコード例', () => {
  let session: PythonSession
  beforeAll(async () => {
    const py = await loadPyodide({ indexURL: resolve(ROOT, 'node_modules/pyodide') + '/' })
    session = new PythonSession(
      py as unknown as PyodideLike,
      readFileSync(resolve(ROOT, 'src/shared/python/harness.py'), 'utf8')
    )
  }, 60_000)

  for (const e of examples.filter((x) => x.language === 'python')) {
    it(`${e.file} の ${e.index} つ目`, () => {
      const r = session.run({
        language: 'python',
        files: [{ path: 'main.py', content: e.code }],
        entry: 'main.py',
        stdin: e.stdin
      })
      check(e, r)
    })
  }
})

const javaHome = resolve(ROOT, 'resources/jdk')
const hasJava = ['java', 'java.exe'].some((f) => existsSync(resolve(javaHome, 'bin', f)))

describe.skipIf(!hasJava)('Java のコード例', () => {
  const runner = new JavaRunner(
    { javaHome, toolsDir: resolve(ROOT, 'resources/java-tools') },
    { timeZone: 'Asia/Tokyo' }
  )
  for (const e of examples.filter((x) => x.language === 'java')) {
    it(`${e.file} の ${e.index} つ目`, async () => {
      const r = await runner.run({
        language: 'java',
        files: [{ path: 'Main.java', content: e.code }],
        entry: 'Main.java',
        stdin: e.stdin
      })
      expect(r.status).not.toBe('unavailable')
      check(e, r)
    }, 60_000)
  }
})
