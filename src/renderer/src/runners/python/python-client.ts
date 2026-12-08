/**
 * Python の実行を管理する（画面側）。
 *  - Worker（Pyodide）を事前に読み込んでおく
 *  - 制限時間を超えたら割り込みで止め、止まらなければ Worker ごと強制終了して作り直す
 *  - 1 度に実行するのは 1 つだけ
 */
import { statusHint } from '@shared/error-hints'
import {
  DEFAULT_LIMITS,
  emptyResult,
  type RunRequest,
  type RunResult,
  type RunStatus,
  type TestResult
} from '@shared/runner-types'
import {
  INTERRUPT_REASON,
  INTERRUPT_SIGNAL,
  REASON_STOPPED,
  REASON_TIMEOUT,
  type FromWorker,
  type ToWorker
} from './protocol'

export type RunnerState = 'idle' | 'loading' | 'ready' | 'running' | 'error'

export interface RunOptions {
  onOutput?: (stream: 'stdout' | 'stderr', text: string) => void
}

/** 割り込みが効かないときに、Worker を強制終了するまでの猶予 */
const KILL_GRACE_MS = 1500

interface ActiveRun {
  id: number
  request: RunRequest
  resolve: (r: RunResult) => void
  stdout: string
  stderr: string
  tests: TestResult[]
  timer: ReturnType<typeof setTimeout> | null
  graceTimer: ReturnType<typeof setTimeout> | null
  /** 強制終了したときの状態 */
  killReason: RunStatus
  started: number
}

export class PythonRunner {
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private shared: SharedArrayBuffer | null = null
  private active: ActiveRun | null = null
  private seq = 0
  private readonly listeners = new Set<() => void>()
  state: RunnerState = 'idle'
  error: string | null = null
  info: { loadMs: number; pythonVersion: string } | null = null

  constructor(private readonly createWorker: () => Worker) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private setState(state: RunnerState, error: string | null = null): void {
    this.state = state
    this.error = error
    for (const l of this.listeners) l()
  }

  /** cross-origin isolation が有効なら、割り込みで止められる */
  get canInterrupt(): boolean {
    return this.shared !== null
  }

  prepare(): Promise<void> {
    if (this.ready) return this.ready
    this.setState('loading')
    const worker = this.createWorker()
    this.worker = worker
    this.shared =
      typeof SharedArrayBuffer !== 'undefined' && globalThis.crossOriginIsolated
        ? new SharedArrayBuffer(8)
        : null
    this.ready = new Promise<void>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data
        if (msg.type === 'ready') {
          this.info = { loadMs: msg.loadMs, pythonVersion: msg.pythonVersion }
          this.setState('ready')
          resolve()
        } else if (msg.type === 'init-error') {
          reject(new Error(msg.message))
        } else {
          this.onRunMessage(msg)
        }
      }
      worker.onerror = (e) => {
        e.preventDefault()
        if (this.active) this.kill('internal_error')
        else reject(new Error(e.message || 'Python の読み込みに失敗しました'))
      }
    })
    this.ready.catch((err: unknown) => {
      this.disposeWorker()
      this.setState('error', err instanceof Error ? err.message : String(err))
    })
    this.post({ type: 'init', interrupt: this.shared })
    return this.ready
  }

  private post(msg: ToWorker): void {
    this.worker?.postMessage(msg)
  }

  private disposeWorker(): void {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
  }

  async run(request: RunRequest, options: RunOptions = {}): Promise<RunResult> {
    if (this.active) {
      return emptyResult('internal_error', {
        notice: '別のコードを実行中です。終わるまで待ってください。'
      })
    }
    try {
      await this.prepare()
    } catch (err) {
      return emptyResult('unavailable', {
        notice: `Python を準備できませんでした: ${err instanceof Error ? err.message : String(err)}`
      })
    }
    const limits = { ...DEFAULT_LIMITS, ...request.limits }
    return new Promise<RunResult>((resolve) => {
      const run: ActiveRun = {
        id: ++this.seq,
        request,
        resolve,
        stdout: '',
        stderr: '',
        tests: [],
        timer: null,
        graceTimer: null,
        killReason: 'timeout',
        started: performance.now()
      }
      this.active = run
      this.onOutput = options.onOutput ?? null
      this.timeoutMs = limits.timeoutMs
      this.setState('running')
      this.post({ type: 'run', id: run.id, request })
    })
  }

  private onOutput: RunOptions['onOutput'] | null = null
  private timeoutMs = DEFAULT_LIMITS.timeoutMs

  /** 実行の単位（テスト 1 件）ごとに制限時間を測り直す */
  private armTimer(run: ActiveRun): void {
    if (run.timer) clearTimeout(run.timer)
    if (run.graceTimer) clearTimeout(run.graceTimer)
    run.graceTimer = null
    run.timer = setTimeout(() => this.interrupt('timeout'), this.timeoutMs)
  }

  private onRunMessage(msg: FromWorker): void {
    const run = this.active
    if (!run || !('id' in msg) || msg.id !== run.id) return
    switch (msg.type) {
      case 'unit':
        this.armTimer(run)
        break
      case 'output':
        if (msg.stream === 'stdout') run.stdout += msg.text
        else run.stderr += msg.text
        this.onOutput?.(msg.stream, msg.text)
        break
      case 'test':
        run.tests.push(msg.result)
        break
      case 'result':
        this.finish(run, msg.result)
        break
    }
  }

  private finish(run: ActiveRun, result: RunResult): void {
    if (run.timer) clearTimeout(run.timer)
    if (run.graceTimer) clearTimeout(run.graceTimer)
    this.active = null
    this.onOutput = null
    this.setState(this.worker ? 'ready' : 'idle')
    run.resolve(result)
  }

  /** 実行中のコードを止める（ユーザーの「停止」ボタン） */
  stop(): void {
    this.interrupt('stopped')
  }

  private interrupt(reason: 'timeout' | 'stopped'): void {
    const run = this.active
    if (!run) return
    run.killReason = reason
    if (this.shared) {
      const view = new Int32Array(this.shared)
      Atomics.store(view, INTERRUPT_REASON, reason === 'stopped' ? REASON_STOPPED : REASON_TIMEOUT)
      Atomics.store(view, INTERRUPT_SIGNAL, 2)
      if (run.graceTimer) clearTimeout(run.graceTimer)
      run.graceTimer = setTimeout(() => this.kill(reason), KILL_GRACE_MS)
    } else {
      this.kill(reason)
    }
  }

  /** 割り込みが効かないとき：Worker ごと終了し、次の実行のために作り直す */
  private kill(status: RunStatus): void {
    const run = this.active
    this.disposeWorker()
    if (run) {
      const done = new Set(run.tests.map((t) => t.id))
      const tests = run.request.tests?.length
        ? [
            ...run.tests,
            ...run.request.tests
              .filter((t) => !done.has(t.id))
              .map((t) => ({
                id: t.id,
                name: t.name,
                passed: false,
                hidden: t.hidden,
                timedOut: status === 'timeout',
                message: status === 'stopped' ? '停止しました' : '制限時間を超えたため中断しました'
              }))
          ]
        : undefined
      this.finish(run, {
        ...emptyResult(status),
        stdout: run.stdout,
        stderr: run.stderr,
        hint: statusHint(status),
        durationMs: Math.round(performance.now() - run.started),
        ...(tests ? { tests } : {})
      })
    }
    void this.prepare().catch(() => undefined)
  }
}

let instance: PythonRunner | null = null

export function getPythonRunner(): PythonRunner {
  instance ??= new PythonRunner(
    () => new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' })
  )
  return instance
}
