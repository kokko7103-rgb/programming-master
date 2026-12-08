/**
 * Python Worker：Pyodide を読み込み、ユーザーのコードを実行する。
 * 画面（メインスレッド）とは postMessage だけでやり取りし、DOM・IPC・Node には触れない。
 * さらに読み込みが終わったら、通信に使える API を Worker から取り除いてからユーザーのコードを実行する
 * （外部への通信はセッションの設定でも遮断している：main/security.ts）。
 */
import { loadPyodide } from 'pyodide'
import harness from '@shared/python/harness.py?raw'
import { PythonSession, type PyodideLike } from '@shared/python/run-python'
import { emptyResult } from '@shared/runner-types'
import {
  INTERRUPT_REASON,
  INTERRUPT_SIGNAL,
  REASON_STOPPED,
  type FromWorker,
  type ToWorker
} from './protocol'

const scope = self as unknown as {
  postMessage(message: FromWorker): void
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null
  location: Location
}
const post = scope.postMessage.bind(scope)

let session: PythonSession | null = null
let signal: Int32Array | null = null
let reason: Int32Array | null = null

/** ユーザーのコードから使えると困る API を消す（js モジュール経由で呼べるため） */
function lockdown(): void {
  const names = [
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'WebTransport',
    'EventSource',
    'importScripts',
    'indexedDB',
    'caches',
    'BroadcastChannel',
    'Worker',
    'SharedWorker'
  ]
  for (const name of names) {
    // fetch などは self ではなく WorkerGlobalScope.prototype などにあるので、継承元からも消す
    let target: object | null = self
    while (target) {
      if (Object.prototype.hasOwnProperty.call(target, name)) {
        try {
          delete (target as Record<string, unknown>)[name]
        } catch {
          // 消せないときは下で undefined にする
        }
        if (Object.prototype.hasOwnProperty.call(target, name)) {
          try {
            Object.defineProperty(target, name, {
              value: undefined,
              writable: false,
              configurable: false
            })
          } catch {
            // それでも変えられないものは、セッションの通信遮断（main/security.ts）に任せる
          }
        }
      }
      target = Object.getPrototypeOf(target) as object | null
    }
  }
}

async function init(interrupt: SharedArrayBuffer | null): Promise<void> {
  const started = performance.now()
  const py = await loadPyodide({ indexURL: `${scope.location.origin}/pyodide/` })
  if (interrupt) {
    signal = new Int32Array(interrupt, INTERRUPT_SIGNAL * 4, 1)
    reason = new Int32Array(interrupt, INTERRUPT_REASON * 4, 1)
    py.setInterruptBuffer(signal)
  }
  const version = String(py.runPython('import sys; sys.version.split()[0]'))
  lockdown()
  session = new PythonSession(py as unknown as PyodideLike, harness)
  post({ type: 'ready', loadMs: Math.round(performance.now() - started), pythonVersion: version })
}

scope.onmessage = (e) => {
  const msg = e.data
  if (msg.type === 'init') {
    init(msg.interrupt).catch((err: unknown) => {
      post({ type: 'init-error', message: err instanceof Error ? err.message : String(err) })
    })
    return
  }
  if (msg.type === 'run') {
    const { id, request } = msg
    if (!session) {
      post({ type: 'result', id, result: emptyResult('unavailable') })
      return
    }
    if (signal) Atomics.store(signal, 0, 0)
    if (reason) Atomics.store(reason, 0, 0)
    try {
      const result = session.run(request, {
        onUnitStart: (label) => {
          // テストごとに割り込みの状態を戻す（前のテストの割り込みを持ち越さない）
          if (signal) Atomics.store(signal, 0, 0)
          post({ type: 'unit', id, label })
        },
        onOutput: (stream, text) => post({ type: 'output', id, stream, text }),
        onTestResult: (result) => post({ type: 'test', id, result }),
        requestInterrupt: () => {
          if (signal) Atomics.store(signal, 0, 2)
        },
        interruptReason: () =>
          reason && Atomics.load(reason, 0) === REASON_STOPPED ? 'stopped' : 'timeout'
      })
      post({ type: 'result', id, result })
    } catch (err) {
      post({
        type: 'result',
        id,
        result: emptyResult('internal_error', {
          stderr: err instanceof Error ? err.message : String(err)
        })
      })
    }
  }
}
