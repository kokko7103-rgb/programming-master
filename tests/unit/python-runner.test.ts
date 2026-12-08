import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { loadPyodide } from 'pyodide'
import { beforeAll, describe, expect, it } from 'vitest'
import { PythonSession, type PyodideLike } from '../../src/shared/python/run-python'
import type { RunRequest, TestCase } from '../../src/shared/runner-types'

const harness = readFileSync(resolve(__dirname, '../../src/shared/python/harness.py'), 'utf8')
let session: PythonSession

beforeAll(async () => {
  const py = await loadPyodide({ indexURL: resolve(__dirname, '../../node_modules/pyodide') + '/' })
  session = new PythonSession(py as unknown as PyodideLike, harness)
}, 60_000)

const req = (code: string, extra: Partial<RunRequest> = {}): RunRequest => ({
  language: 'python',
  files: [{ path: 'main.py', content: code }],
  entry: 'main.py',
  stdin: '',
  ...extra
})

describe('Python の実行', () => {
  it('標準出力と標準入力', () => {
    const r = session.run(
      req('name = input()\nprint(f"こんにちは、{name}")\nprint(1 + 2, end="")', { stdin: '太郎\n' })
    )
    expect(r.status).toBe('ok')
    expect(r.stdout).toBe('こんにちは、太郎\n3')
  })

  it('sys.stdin.read() で入力をまとめて読める', () => {
    const r = session.run(req('import sys\nprint(sys.stdin.read().split())', { stdin: '1 2\n3\n' }))
    expect(r.stdout).toBe("['1', '2', '3']\n")
  })

  it('文法エラーは行番号と日本語の補足を返す', () => {
    const r = session.run(req('print("a")\nif True\n    print("b")'))
    expect(r.status).toBe('compile_error')
    expect(r.diagnostics[0]).toMatchObject({ line: 2, severity: 'error' })
    expect(r.hint?.title).toContain('「:」')
    expect(r.stdout).toBe('') // 文法エラーなら 1 行目も実行されない
  })

  it('全角の記号を見つける', () => {
    const r = session.run(req('print（"a"）'))
    expect(r.status).toBe('compile_error')
    expect(r.hint?.title).toBe('全角の文字が混ざっています')
  })

  it('実行時エラーはユーザーのコードの行だけを示すトレースバックを返す', () => {
    const r = session.run(req('print("start")\nx = 1 / 0'))
    expect(r.status).toBe('runtime_error')
    expect(r.stdout).toBe('start\n')
    expect(r.stderr).toContain('File "main.py", line 2')
    expect(r.stderr).toContain('ZeroDivisionError')
    expect(r.stderr).not.toContain('_pyodide') // ハーネスや Pyodide の内部は見せない
    expect(r.diagnostics[0]?.line).toBe(2)
    expect(r.hint?.title).toContain('0 で割り算')
  })

  it('入力が足りないときは EOFError と補足', () => {
    const r = session.run(req('a = input()\nb = input()', { stdin: '1' }))
    expect(r.status).toBe('runtime_error')
    expect(r.hint?.title).toBe('入力が足りません')
  })

  it('出力が上限を超えたら止める', () => {
    const r = session.run(
      req('for i in range(100000):\n    print(i)', { limits: { maxOutputLines: 100 } })
    )
    expect(r.status).toBe('output_exceeded')
    expect(r.stdout.split('\n').length).toBeLessThanOrEqual(101)
  })

  it('実行ごとに名前空間を作り直す', () => {
    session.run(req('secret = 42'))
    const r = session.run(req('print(secret)'))
    expect(r.status).toBe('runtime_error')
    expect(r.hint?.title).toContain('secret')
  })

  it('パソコンのファイルには触れない（仮想ファイルシステム）', () => {
    const r = session.run(
      req('import os\nprint(os.path.exists("/home/user"), os.path.exists("/etc/passwd"))')
    )
    expect(r.stdout.trim()).toBe('False False')
  })

  it('exit() は正常終了として扱う', () => {
    const r = session.run(req('print("a")\nexit()\nprint("b")'))
    expect(r.status).toBe('ok')
    expect(r.stdout).toBe('a\n')
  })
})

describe('Python の採点', () => {
  const tests: TestCase[] = [
    { kind: 'expr', id: 't1', name: 'add(2, 3)', expr: 'add(2, 3)', expected: '5', hidden: false },
    { kind: 'expr', id: 't2', name: 'add(-1, 1)', expr: 'add(-1, 1)', expected: '0', hidden: true },
    {
      kind: 'output',
      id: 't3',
      name: '出力',
      stdin: '',
      expected: '5',
      hidden: false,
      strict: false
    }
  ]

  it('式と出力のテストを実行する', () => {
    const r = session.run(req('def add(a, b):\n    return a + b\n\nprint(add(2, 3))', { tests }))
    expect(r.status).toBe('ok')
    expect(r.tests?.map((t) => t.passed)).toEqual([true, true, true])
  })

  it('型が違えば不正解（"5" と 5、True と 1 を区別）', () => {
    const r = session.run(
      req('def add(a, b):\n    return str(a + b)\n\nprint(add(2, 3))', { tests })
    )
    expect(r.tests?.map((t) => t.passed)).toEqual([false, false, true])
    expect(r.tests?.[0]).toMatchObject({ expected: '5', actual: "'5'" })
  })

  it('小数は誤差を許す', () => {
    const r = session.run(
      req('x = 0.1 + 0.2', {
        tests: [{ kind: 'expr', id: 'f', name: 'x', expr: 'x', expected: '0.3', hidden: false }]
      })
    )
    expect(r.tests?.[0]?.passed).toBe(true)
  })

  it('関数の中のエラーはテストの失敗として扱い、行番号を返す', () => {
    const r = session.run(req('def add(a, b):\n    return a + c\n', { tests: tests.slice(0, 1) }))
    expect(r.status).toBe('runtime_error')
    expect(r.tests?.[0]).toMatchObject({
      passed: false,
      message: expect.stringContaining('NameError')
    })
    expect(r.diagnostics[0]?.line).toBe(2)
  })

  it('文法エラーならすべてのテストが失敗', () => {
    const r = session.run(req('def add(a, b)\n    return a + b', { tests }))
    expect(r.status).toBe('compile_error')
    expect(r.tests?.every((t) => !t.passed)).toBe(true)
    expect(r.tests).toHaveLength(3)
  })

  it('出力の比較は行末の空白と最後の改行を無視する', () => {
    const r = session.run(
      req('print("a  ")\nprint("b")\nprint()', {
        tests: [
          {
            kind: 'output',
            id: 'o',
            name: 'o',
            stdin: '',
            expected: 'a\nb',
            hidden: false,
            strict: false
          }
        ]
      })
    )
    expect(r.tests?.[0]?.passed).toBe(true)
  })
})
