/**
 * Java のコードを実行する（main プロセス側）。docs/design.md §6-2、docs/decisions/0004-java-execution.md
 *
 * 流れ
 *  1. 使い捨ての作業フォルダにソースを書き出す
 *  2. コンパイルと API の検査（codequest.Compile）。ファイル・ネットワークなどの API を使っていたら実行しない
 *  3. 新しい JVM を OS サンドボックスの中で起動して実行する（テストごとに 1 回）
 *  4. 制限時間・出力量を超えたら強制終了し、作業フォルダを消す
 *
 * ユーザーのコードはこの main プロセスの中では決して実行しない。
 */
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { javaCompileHint, javaRuntimeHint, statusHint } from '@shared/error-hints'
import { normalizeNewlines, outputPasses } from '@shared/output-compare'
import {
  DEFAULT_LIMITS,
  emptyResult,
  type Diagnostic,
  type JavaStatus,
  type OutputTest,
  type RunLimits,
  type RunRequest,
  type RunResult,
  type RunStatus,
  type TestResult
} from '@shared/runner-types'
import { buildLaunch, candidateSandbox, SANDBOX_LABEL, type SandboxKind } from './java-sandbox'
import { runProcess, type ProcessResult } from './process'

export interface JavaPaths {
  javaHome: string
  toolsDir: string
}


interface CompileOutput {
  ok: boolean
  text: string
  diagnostics: (Diagnostic & { code?: string })[]
  violations: { file: string | null; line: number; api: string; category: string; message: string }[]
}

const SOURCE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*\.java$/
const exe = process.platform === 'win32' ? '.exe' : ''

export class JavaRunner {
  private statusPromise: Promise<JavaStatus> | null = null
  private sandbox: SandboxKind = 'none'
  private queue: Promise<unknown> = Promise.resolve()
  private current: AbortController | null = null

  constructor(
    private readonly paths: JavaPaths | null,
    private readonly options: {
      /** 'auto' はこの OS で使える OS サンドボックスを試す。テストでは 'none' も指定できる */
      sandbox?: 'auto' | SandboxKind
      timeZone?: string
    } = {}
  ) {}

  /** 実行環境があるか、OS サンドボックスが使えるかを 1 度だけ確かめる */
  status(): Promise<JavaStatus> {
    this.statusPromise ??= this.probe()
    return this.statusPromise
  }

  private async probe(): Promise<JavaStatus> {
    const unavailable = (reason: string): JavaStatus => ({
      available: false,
      reason,
      sandbox: 'none',
      sandboxLabel: SANDBOX_LABEL.none
    })
    if (
      !this.paths ||
      !existsSync(join(this.paths.javaHome, 'bin', `java${exe}`)) ||
      !existsSync(join(this.paths.toolsDir, 'codequest', 'Compile.class'))
    ) {
      return unavailable(
        'Java の実行環境が見つかりません。開発環境では npm run java:prepare を実行してください。'
      )
    }
    const wanted = this.options.sandbox ?? 'auto'
    const order: SandboxKind[] =
      wanted === 'auto' ? [...new Set([candidateSandbox(), 'none' as const])] : [wanted]
    let lastError = ''
    for (const kind of order) {
      this.sandbox = kind
      const r = await this.execute(
        {
          language: 'java',
          files: [{ path: 'Main.java', content: 'void main() { IO.println("ok"); }' }],
          entry: 'Main.java',
          stdin: ''
        },
        new AbortController().signal
      )
      if (r.status === 'ok' && r.stdout.trim() === 'ok') {
        return { available: true, reason: null, sandbox: kind, sandboxLabel: SANDBOX_LABEL[kind] }
      }
      lastError = r.notice ?? r.stderr ?? r.status
      console.warn(`[java] ${kind} では実行できませんでした: ${lastError}`)
    }
    return unavailable(`Java を起動できませんでした: ${lastError}`)
  }

  /** 1 度に 1 つずつ実行する */
  run(req: RunRequest): Promise<RunResult> {
    const task = this.queue.then(async () => {
      const status = await this.status()
      if (!status.available) return emptyResult('unavailable', { notice: status.reason ?? undefined })
      const controller = new AbortController()
      this.current = controller
      try {
        return await this.execute(req, controller.signal)
      } finally {
        this.current = null
      }
    })
    this.queue = task.catch(() => undefined)
    return task
  }

  /** 実行中のプログラムを止める */
  stop(): void {
    this.current?.abort()
  }

  private baseEnv(): Record<string, string> {
    // 環境変数は引き継がない（JAVA_TOOL_OPTIONS などで JVM の設定を変えられないようにする）
    const env: Record<string, string> = {}
    if (process.platform === 'win32' && process.env['SystemRoot']) env['SystemRoot'] = process.env['SystemRoot']
    return env
  }

  private async execute(req: RunRequest, signal: AbortSignal): Promise<RunResult> {
    const started = Date.now()
    const limits: RunLimits = { ...DEFAULT_LIMITS, ...req.limits }
    const paths = this.paths!
    for (const f of req.files) {
      if (!SOURCE_NAME.test(f.path)) {
        return emptyResult('internal_error', { notice: `ファイル名が正しくありません: ${f.path}` })
      }
    }
    const mainClass = req.entry.replace(/\.java$/, '')
    const workDir = await mkdtemp(join(tmpdir(), 'code-quest-java-'))
    try {
      await mkdir(join(workDir, 'src'))
      await mkdir(join(workDir, 'classes'))
      for (const f of req.files) await writeFile(join(workDir, 'src', f.path), f.content, 'utf8')
      const sandboxPaths = { javaHome: paths.javaHome, workDir, toolsDir: paths.toolsDir }

      // ---- コンパイルと API の検査 ----
      const compileLaunch = buildLaunch(this.sandbox, sandboxPaths, true, (p) => [
        '-Xshare:auto',
        '-XX:TieredStopAtLevel=1',
        '-XX:+UseSerialGC',
        '-XX:-UsePerfData',
        '-Xmx512m',
        '-Duser.language=ja',
        '-Dstdout.encoding=UTF-8',
        '-Dstderr.encoding=UTF-8',
        '-cp',
        p.tools,
        'codequest.Compile',
        `${p.work}/src`,
        `${p.work}/classes`
      ])
      const compiled = await runProcess({
        ...compileLaunch,
        stdin: '',
        cwd: workDir,
        env: this.baseEnv(),
        timeoutMs: limits.compileTimeoutMs,
        maxOutputBytes: 4_000_000,
        maxOutputLines: 100_000,
        signal
      })
      if (compiled.stopped) return finish(emptyResult('stopped'), started)
      if (compiled.timedOut) {
        return finish(
          emptyResult('timeout', { notice: 'コンパイルが制限時間内に終わりませんでした。' }),
          started
        )
      }
      let out: CompileOutput
      try {
        out = JSON.parse(compiled.stdout.trim().split('\n').pop() ?? '') as CompileOutput
      } catch {
        return finish(
          emptyResult('internal_error', {
            notice: compiled.spawnError ?? 'Java のコンパイラを起動できませんでした。',
            stderr: compiled.stderr
          }),
          started
        )
      }
      if (!out.ok) return finish(compileFailure(out), started)

      // ---- 実行 ----
      const runOnce = (stdin: string) => {
        const launch = buildLaunch(this.sandbox, sandboxPaths, false, (p) => [
          '-Xshare:auto',
          '-XX:TieredStopAtLevel=1',
          '-XX:+UseSerialGC',
          '-XX:-UsePerfData',
          `-Xmx${limits.memoryMb}m`,
          '-Xss1m',
          '-XX:MaxMetaspaceSize=96m',
          '-XX:ReservedCodeCacheSize=32m',
          '-XX:MaxDirectMemorySize=16m',
          '-XX:ActiveProcessorCount=2',
          '-Dstdout.encoding=UTF-8',
          '-Dstderr.encoding=UTF-8',
          '-Dstdin.encoding=UTF-8',
          '-Dfile.encoding=UTF-8',
          '-Duser.language=ja',
          '-Duser.country=JP',
          `-Duser.timezone=${this.options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}`,
          `-Djava.io.tmpdir=${p.tmp}`,
          '-cp',
          `${p.work}/classes`,
          mainClass
        ])
        return runProcess({
          ...launch,
          stdin,
          cwd: workDir,
          env: this.baseEnv(),
          timeoutMs: limits.timeoutMs,
          maxOutputBytes: limits.maxOutputBytes,
          maxOutputLines: limits.maxOutputLines,
          signal
        }).then(withLf)
      }

      const tests = (req.tests ?? []).filter((t): t is OutputTest => t.kind === 'output')
      if (tests.length === 0) {
        const r = await runOnce(req.stdin)
        return finish(interpretRun(r, req), started)
      }

      const results: TestResult[] = []
      let overall: RunResult | null = null
      for (const t of tests) {
        const r = await runOnce(t.stdin)
        const one = interpretRun(r, req)
        if (one.status !== 'ok' && !overall) overall = one
        const passed = one.status === 'ok' && outputPasses(r.stdout, t)
        results.push({
          id: t.id,
          name: t.name,
          passed,
          hidden: t.hidden,
          expected: t.expected,
          actual: r.stdout,
          ...(t.contains ? { contains: true } : {}),
          ...(one.status !== 'ok'
            ? { message: firstLine(one.stderr) || statusMessage(one.status), timedOut: one.status === 'timeout' }
            : {})
        })
        if (one.status === 'stopped') {
          for (const rest of tests.slice(results.length)) {
            results.push({ id: rest.id, name: rest.name, passed: false, hidden: rest.hidden, message: '停止しました' })
          }
          break
        }
      }
      const base = overall ?? emptyResult('ok')
      return finish({ ...base, stdout: '', tests: results }, started)
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
}

/**
 * 改行を LF にそろえる。Windows の Java は println などで CRLF を出力するため、
 * どの OS でも同じ出力・同じエラーの表示になるようにする
 */
function withLf(r: ProcessResult): ProcessResult {
  return { ...r, stdout: normalizeNewlines(r.stdout), stderr: normalizeNewlines(r.stderr) }
}

function finish(r: RunResult, started: number): RunResult {
  return { ...r, durationMs: Date.now() - started }
}

function firstLine(s: string): string {
  return s.split('\n').find((l) => l.trim())?.trim() ?? ''
}

function statusMessage(status: RunStatus): string {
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

function compileFailure(out: CompileOutput): RunResult {
  if (out.violations.length > 0) {
    const diagnostics: Diagnostic[] = out.violations.map((v) => ({
      ...(v.file ? { file: v.file } : {}),
      line: v.line,
      severity: 'error',
      message: v.message
    }))
    return emptyResult('blocked', {
      stderr: out.violations.map((v) => `${v.file ?? ''}:${v.line}: ${v.message}`).join('\n'),
      diagnostics,
      hint: {
        title: '安全のため、使えない機能があります',
        body: 'このアプリの Java では、ファイル・ネットワーク・外部プログラム・リフレクション・スレッドの作成は使えません。標準入力（Scanner など）と標準出力（System.out・IO）を使って書きましょう。'
      }
    })
  }
  const errors = out.diagnostics
    .filter((d) => d.severity === 'error')
    .sort((a, b) => a.line - b.line || (a.column ?? 0) - (b.column ?? 0))
  const first = errors[0]
  return emptyResult('compile_error', {
    stderr: normalizeNewlines(out.text),
    diagnostics: out.diagnostics.map(({ code: _code, ...d }) => d),
    hint: first ? javaCompileHint(first.code ?? '', first.message) : null
  })
}

function interpretRun(r: ProcessResult, req: RunRequest): RunResult {
  if (r.spawnError) {
    return emptyResult('internal_error', { notice: `Java を起動できませんでした: ${r.spawnError}` })
  }
  const base = { stdout: r.stdout, stderr: r.stderr, diagnostics: [] as Diagnostic[], durationMs: r.durationMs }
  if (r.stopped) return { ...emptyResult('stopped'), ...base }
  if (r.outputExceeded) return { ...emptyResult('output_exceeded'), ...base, hint: statusHint('output_exceeded') }
  if (r.timedOut) return { ...emptyResult('timeout'), ...base, hint: statusHint('timeout') }
  if (/java\.lang\.OutOfMemoryError/.test(r.stderr)) {
    return { ...emptyResult('memory_exceeded'), ...base, hint: statusHint('memory_exceeded') }
  }
  const crashed = /Exception in thread "|^Exception in |java\.lang\.\w*Error/m.test(r.stderr)
  if (crashed) {
    const userFiles = new Set(req.files.map((f) => f.path))
    const diagnostics: Diagnostic[] = []
    for (const m of r.stderr.matchAll(/\(([\w$]+\.java):(\d+)\)/g)) {
      if (userFiles.has(m[1]!)) {
        const message = firstLine(r.stderr)
        diagnostics.push({ file: m[1]!, line: Number(m[2]), severity: 'error', message })
        break
      }
    }
    return { ...emptyResult('runtime_error'), ...base, diagnostics, hint: javaRuntimeHint(r.stderr) }
  }
  return {
    ...emptyResult('ok'),
    ...base,
    ...(r.code ? { notice: `プログラムは終了コード ${r.code} で終わりました。` } : {})
  }
}
