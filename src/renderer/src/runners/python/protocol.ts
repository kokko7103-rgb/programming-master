import type { RunRequest, RunResult, TestResult } from '@shared/runner-types'

/** 画面 → Python Worker */
export type ToWorker =
  | {
      type: 'init'
      /** 割り込み用の SharedArrayBuffer（cross-origin isolation が無効なときは null） */
      interrupt: SharedArrayBuffer | null
    }
  | { type: 'run'; id: number; request: RunRequest }

/** Python Worker → 画面 */
export type FromWorker =
  | { type: 'ready'; loadMs: number; pythonVersion: string }
  | { type: 'init-error'; message: string }
  | { type: 'unit'; id: number; label: string }
  | { type: 'output'; id: number; stream: 'stdout' | 'stderr'; text: string }
  | { type: 'test'; id: number; result: TestResult }
  | { type: 'result'; id: number; result: RunResult }

/**
 * 割り込み用の共有メモリの配置（Int32 × 2）
 *  [0] Pyodide が見る割り込みシグナル（2 = SIGINT）
 *  [1] 割り込みの理由（1 = 制限時間、2 = ユーザーの停止）
 */
export const INTERRUPT_SIGNAL = 0
export const INTERRUPT_REASON = 1
export const REASON_TIMEOUT = 1
export const REASON_STOPPED = 2
