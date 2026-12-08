import { spawn } from 'node:child_process'
import { OutputLimiter } from '@shared/output-compare'

export interface ProcessOptions {
  command: string
  args: string[]
  stdin: string
  cwd: string
  env: Record<string, string>
  timeoutMs: number
  maxOutputBytes: number
  maxOutputLines: number
  /** 中断（ユーザーの停止） */
  signal?: AbortSignal
}

export interface ProcessResult {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  outputExceeded: boolean
  stopped: boolean
  /** 起動そのものに失敗した（コマンドが無い等） */
  spawnError: string | null
  durationMs: number
}

/**
 * 子プロセスを 1 つ実行する。制限時間・出力量の上限を超えたら強制終了する。
 * 標準出力と標準エラー出力は合わせて上限を数える。
 */
export function runProcess(o: ProcessOptions): Promise<ProcessResult> {
  return new Promise((resolve) => {
    const started = Date.now()
    const limiter = new OutputLimiter(o.maxOutputBytes, o.maxOutputLines)
    const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() }
    const out = { stdout: '', stderr: '' }
    let timedOut = false
    let stopped = false
    let spawnError: string | null = null
    let settled = false

    const child = spawn(o.command, o.args, {
      cwd: o.cwd,
      env: o.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    })

    const kill = () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
    const timer = setTimeout(() => {
      timedOut = true
      kill()
    }, o.timeoutMs)
    const onAbort = () => {
      stopped = true
      kill()
    }
    o.signal?.addEventListener('abort', onAbort, { once: true })
    if (o.signal?.aborted) onAbort()

    const onData = (stream: 'stdout' | 'stderr') => (chunk: Buffer) => {
      const text = decoders[stream].decode(chunk, { stream: true })
      out[stream] += limiter.accept(text)
      if (limiter.exceeded) kill()
    }
    child.stdout.on('data', onData('stdout'))
    child.stderr.on('data', onData('stderr'))
    // 入力を読まずに終わったプログラムへの書き込みエラー（EPIPE）は無視する
    child.stdin.on('error', () => undefined)
    child.stdin.end(o.stdin)

    const finish = (code: number | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      o.signal?.removeEventListener('abort', onAbort)
      resolve({
        code,
        stdout: out.stdout,
        stderr: out.stderr,
        timedOut,
        outputExceeded: limiter.exceeded,
        stopped,
        spawnError,
        durationMs: Date.now() - started
      })
    }
    child.on('error', (e) => {
      spawnError = e.message
      finish(null)
    })
    child.on('close', (code) => finish(code))
  })
}
