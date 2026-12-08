/**
 * Python の実行と採点の中核（Pyodide のインスタンスを受け取って動く）。
 * ブラウザの Worker（本番）と Node（教材の検証テスト）の両方で使えるよう、DOM にも Node にも依存しない。
 * 制限時間の監視と強制停止は呼び出し側（renderer/src/runners/python/python-client.ts）が行う。
 */
import { pythonHint, statusHint } from '../error-hints'
import { OutputLimiter, outputPasses, splitStdin } from '../output-compare'
import {
  DEFAULT_LIMITS,
  type Diagnostic,
  type ErrorHint,
  type ExprTest,
  type OutputTest,
  type RunLimits,
  type RunRequest,
  type RunResult,
  type RunStatus,
  type TestResult
} from '../runner-types'

/** Pyodide の API のうち、ここで使うものだけ */
export interface PyodideLike {
  runPython(code: string, options?: { globals?: unknown }): unknown
  globals: { get(name: string): unknown }
  setStdin(options: { stdin: () => string | undefined; isatty?: boolean }): void
  setStdout(options: { write: (buffer: Uint8Array) => number; isatty?: boolean }): void
  setStderr(options: { write: (buffer: Uint8Array) => number; isatty?: boolean }): void
}

type PyCallable = ((...args: string[]) => string) & { destroy?: () => void }
type PyDict = { get(key: string): unknown }

export interface PythonRunHooks {
  /** 実行の単位（通常の実行、またはテスト 1 件）を始める直前。呼び出し側はここで制限時間を測り直す */
  onUnitStart?(label: string): void
  /** 通常の実行中に出力があったとき（画面に少しずつ表示する） */
  onOutput?(stream: 'stdout' | 'stderr', text: string): void
  /** テスト 1 件の結果が出たとき（途中で強制終了されても、そこまでの結果を残せる） */
  onTestResult?(result: TestResult): void
  /** 出力が上限を超えたとき、Python に割り込んで止める */
  requestInterrupt?(): void
  /** 割り込みの理由。'stopped' はユーザーの停止、それ以外は制限時間 */
  interruptReason?(): 'timeout' | 'stopped' | null
}

interface ErrorInfo {
  type: string
  message: string
  traceback: string
  line: number | null
  column: number | null
}

interface UnitResult {
  phase: null | 'compile' | 'runtime' | 'interrupted'
  error: ErrorInfo | null
  stdout: string
  stderr: string
  exceeded: boolean
}

interface Sink {
  stdout: string
  stderr: string
  limiter: OutputLimiter
  stream: boolean
}

export class PythonSession {
  private readonly runProgram: PyCallable
  private readonly evalExpr: PyCallable
  private stdinLines: string[] = []
  private sink: Sink | null = null
  private hooks: PythonRunHooks = {}
  private readonly decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() }

  constructor(py: PyodideLike, harnessSource: string) {
    // ハーネスは専用の名前空間に読み込み、ユーザーのコードの名前空間と混ぜない
    const makeDict = py.globals.get('dict') as () => PyDict
    const ns = makeDict()
    py.runPython(harnessSource, { globals: ns })
    this.runProgram = ns.get('run_program') as PyCallable
    this.evalExpr = ns.get('eval_expr_test') as PyCallable

    py.setStdin({
      stdin: () => {
        const line = this.stdinLines.shift()
        return line === undefined ? undefined : line + '\n'
      },
      isatty: false
    })
    py.setStdout({ write: (buf) => this.write('stdout', buf), isatty: true })
    py.setStderr({ write: (buf) => this.write('stderr', buf), isatty: true })
  }

  private write(stream: 'stdout' | 'stderr', buf: Uint8Array): number {
    const text = this.decoders[stream].decode(buf, { stream: true })
    const sink = this.sink
    if (!sink) return buf.length
    const accepted = sink.limiter.accept(text)
    sink[stream] += accepted
    if (accepted && sink.stream) this.hooks.onOutput?.(stream, accepted)
    if (sink.limiter.exceeded) this.hooks.requestInterrupt?.()
    return buf.length
  }

  private execute(source: string, stdin: string, limits: RunLimits, stream: boolean): UnitResult {
    this.stdinLines = splitStdin(stdin)
    const sink: Sink = {
      stdout: '',
      stderr: '',
      limiter: new OutputLimiter(limits.maxOutputBytes, limits.maxOutputLines),
      stream
    }
    this.sink = sink
    try {
      const raw = JSON.parse(this.runProgram(source)) as {
        phase: UnitResult['phase']
        error: ErrorInfo | null
      }
      return { ...raw, stdout: sink.stdout, stderr: sink.stderr, exceeded: sink.limiter.exceeded }
    } finally {
      this.sink = null
    }
  }

  run(req: RunRequest, hooks: PythonRunHooks = {}): RunResult {
    this.hooks = hooks
    const started = Date.now()
    const limits: RunLimits = { ...DEFAULT_LIMITS, ...req.limits }
    const file = req.files.find((f) => f.path === req.entry)
    const source = file?.content ?? ''
    try {
      const tests = (req.tests ?? []).filter(
        (t): t is OutputTest | ExprTest => t.kind === 'output' || t.kind === 'expr'
      )
      const result =
        tests.length > 0
          ? this.grade(source, req.stdin, tests, limits)
          : this.runOnce(source, req.stdin, limits)
      return { ...result, durationMs: Date.now() - started }
    } finally {
      this.hooks = {}
    }
  }

  private runOnce(source: string, stdin: string, limits: RunLimits): RunResult {
    this.hooks.onUnitStart?.('実行')
    const unit = this.execute(source, stdin, limits, true)
    const { status, diagnostics, hint, errorText } = this.interpret(unit)
    return {
      status,
      stdout: unit.stdout,
      stderr: unit.stderr + errorText,
      diagnostics,
      hint,
      durationMs: 0
    }
  }

  /** 1 回の実行結果を、状態・エラー位置・補足に変換する */
  private interpret(unit: UnitResult): {
    status: RunStatus
    diagnostics: Diagnostic[]
    hint: ErrorHint | null
    errorText: string
  } {
    if (unit.exceeded) {
      return {
        status: 'output_exceeded',
        diagnostics: [],
        hint: statusHint('output_exceeded'),
        errorText: ''
      }
    }
    if (unit.phase === 'interrupted') {
      const status: RunStatus = this.hooks.interruptReason?.() === 'stopped' ? 'stopped' : 'timeout'
      return { status, diagnostics: [], hint: statusHint(status), errorText: '' }
    }
    if (unit.phase && unit.error) {
      const e = unit.error
      const status: RunStatus =
        unit.phase === 'compile'
          ? 'compile_error'
          : e.type === 'MemoryError'
            ? 'memory_exceeded'
            : 'runtime_error'
      const diagnostics: Diagnostic[] = e.line
        ? [
            {
              file: 'main.py',
              line: e.line,
              ...(e.column ? { column: e.column } : {}),
              severity: 'error',
              message: `${e.type}: ${e.message}`
            }
          ]
        : []
      return { status, diagnostics, hint: pythonHint(e.type, e.message), errorText: e.traceback }
    }
    return { status: 'ok', diagnostics: [], hint: null, errorText: '' }
  }

  private grade(
    source: string,
    stdin: string,
    tests: (OutputTest | ExprTest)[],
    limits: RunLimits
  ): RunResult {
    const results: TestResult[] = []
    let status: RunStatus = 'ok'
    let diagnostics: Diagnostic[] = []
    let hint: ErrorHint | null = null
    let stderr = ''
    const push = (r: TestResult) => {
      results.push(r)
      this.hooks.onTestResult?.(r)
    }
    /** 最初に起きたエラーを、結果全体の状態として残す */
    const noteError = (unit: UnitResult) => {
      const info = this.interpret(unit)
      if (status === 'ok' && info.status !== 'ok') {
        status = info.status
        diagnostics = info.diagnostics
        hint = info.hint
        stderr = unit.stderr + info.errorText
      }
      return info
    }
    const failAll = (rest: (OutputTest | ExprTest)[], message: string) => {
      for (const t of rest) push(base(t, false, { message }))
    }

    const exprTests = tests.filter((t): t is ExprTest => t.kind === 'expr')
    const outputTests = tests.filter((t): t is OutputTest => t.kind === 'output')

    if (exprTests.length > 0) {
      // 関数などを定義するために、まずプログラム全体を 1 回実行する
      this.hooks.onUnitStart?.('準備')
      const setup = this.execute(source, stdin, limits, false)
      const info = noteError(setup)
      if (info.status !== 'ok') {
        failAll(tests, setupFailureMessage(info.status))
        return { status, stdout: '', stderr, diagnostics, hint, tests: results, durationMs: 0 }
      }
      for (const t of exprTests) {
        this.hooks.onUnitStart?.(t.name)
        this.sink = {
          stdout: '',
          stderr: '',
          limiter: new OutputLimiter(limits.maxOutputBytes, limits.maxOutputLines),
          stream: false
        }
        let r: {
          passed?: boolean
          expected?: string
          actual?: string
          error?: string
          errorType?: string
          line?: number | null
          interrupted?: boolean
          invalid?: string
        }
        try {
          r = JSON.parse(this.evalExpr(t.expr, t.expected)) as typeof r
        } finally {
          this.sink = null
        }
        if (r.invalid) {
          push(base(t, false, { message: r.invalid }))
          if (status === 'ok') status = 'internal_error'
        } else if (r.interrupted) {
          const reason = this.hooks.interruptReason?.() === 'stopped' ? 'stopped' : 'timeout'
          push(base(t, false, { message: '制限時間を超えました', timedOut: reason === 'timeout' }))
          if (status === 'ok') {
            status = reason
            hint = statusHint(reason)
          }
        } else {
          push(
            base(t, r.passed === true, {
              expected: r.expected,
              ...(r.actual !== undefined ? { actual: r.actual } : {}),
              ...(r.error ? { message: r.error } : {})
            })
          )
          if (r.error && status === 'ok') {
            status = 'runtime_error'
            hint = pythonHint(r.errorType ?? '', r.error)
            if (r.line)
              diagnostics = [{ file: 'main.py', line: r.line, severity: 'error', message: r.error }]
          }
        }
      }
    }

    for (let i = 0; i < outputTests.length; i++) {
      const t = outputTests[i]!
      this.hooks.onUnitStart?.(t.name)
      const unit = this.execute(source, t.stdin, limits, false)
      const info = noteError(unit)
      if (info.status === 'compile_error') {
        failAll(outputTests.slice(i), setupFailureMessage('compile_error'))
        break
      }
      const passed = info.status === 'ok' && outputPasses(unit.stdout, t)
      push(
        base(t, passed, {
          expected: t.expected,
          actual: unit.stdout,
          ...(t.contains ? { contains: true } : {}),
          ...(info.status !== 'ok'
            ? {
                message: unit.error
                  ? `${unit.error.type}: ${unit.error.message}`
                  : statusLabel(info.status),
                timedOut: info.status === 'timeout'
              }
            : {})
        })
      )
      if (info.status === 'stopped') {
        failAll(outputTests.slice(i + 1), '停止しました')
        break
      }
    }

    return { status, stdout: '', stderr, diagnostics, hint, tests: results, durationMs: 0 }
  }
}

function base(t: OutputTest | ExprTest, passed: boolean, extra: Partial<TestResult>): TestResult {
  return { id: t.id, name: t.name, passed, hidden: t.hidden, ...extra }
}

function setupFailureMessage(status: RunStatus): string {
  switch (status) {
    case 'compile_error':
      return 'コードに文法エラーがあるため、テストを実行できませんでした'
    case 'timeout':
      return 'プログラムが制限時間内に終わらなかったため、テストを実行できませんでした'
    case 'stopped':
      return '停止しました'
    default:
      return 'プログラムの実行中にエラーが起きたため、テストを実行できませんでした'
  }
}

function statusLabel(status: RunStatus): string {
  switch (status) {
    case 'timeout':
      return '制限時間を超えました'
    case 'output_exceeded':
      return '出力が多すぎます'
    case 'memory_exceeded':
      return 'メモリが足りなくなりました'
    default:
      return 'エラーが起きました'
  }
}
