/**
 * 画面から使うコード実行の窓口（RunnerClient）。言語ごとの実行方式の違いをここで吸収する。
 *  - Python: Pyodide の Worker（renderer 内、ブラウザのサンドボックス）
 *  - Java: main プロセス経由で、OS サンドボックス内の JVM（IPC）
 *  - CSS: スクリプト無効の iframe（renderer 内）
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { api } from '../lib/api'
import { gradeCss } from './css/css-grader'
import { getPythonRunner, type RunnerState } from './python/python-client'
import { emptyResult, type RunRequest, type RunResult } from '@shared/runner-types'
import type { Language } from '@shared/types'

export interface RunHandlers {
  onOutput?: (stream: 'stdout' | 'stderr', text: string) => void
}

export async function runCode(req: RunRequest, handlers: RunHandlers = {}): Promise<RunResult> {
  try {
    switch (req.language) {
      case 'python':
        return await getPythonRunner().run(req, handlers)
      case 'java':
        return await api.runJava(req)
      case 'css':
        return await gradeCss(req)
    }
  } catch (e) {
    return emptyResult('internal_error', {
      notice: e instanceof Error ? e.message : '実行中に予期しないエラーが発生しました。'
    })
  }
}

export function stopCode(language: Language): void {
  if (language === 'python') getPythonRunner().stop()
  if (language === 'java') void api.stopJava()
}

/** Python の準備状況（初回は Pyodide の読み込みに数秒かかる） */
export function usePythonRunnerState(enabled: boolean): RunnerState {
  const runner = getPythonRunner()
  const state = useSyncExternalStore(
    (cb) => runner.subscribe(cb),
    () => runner.state
  )
  useEffect(() => {
    if (enabled) void runner.prepare().catch(() => undefined)
  }, [enabled, runner])
  return state
}

export interface CodeRunState {
  running: boolean
  /** 実行中に少しずつ届く出力 */
  live: { stdout: string; stderr: string }
  result: RunResult | null
  run: (req: RunRequest) => Promise<RunResult>
  /** 実行以外の処理（Java の採点など）の結果を、実行結果として表示する */
  track: (task: () => Promise<RunResult>) => Promise<RunResult>
  stop: () => void
  clear: () => void
}

/** 実行ボタン 1 つ分の状態 */
export function useCodeRun(language: Language): CodeRunState {
  const [running, setRunning] = useState(false)
  const [live, setLive] = useState({ stdout: '', stderr: '' })
  const [result, setResult] = useState<RunResult | null>(null)
  const pending = useRef({ stdout: '', stderr: '' })
  const frame = useRef<number | null>(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    }
  }, [])

  const run = useCallback(async (req: RunRequest) => {
    setRunning(true)
    setResult(null)
    setLive({ stdout: '', stderr: '' })
    pending.current = { stdout: '', stderr: '' }
    const r = await runCode(req, {
      onOutput: (stream, text) => {
        pending.current[stream] += text
        // 出力のたびに描画し直さず、画面の更新 1 回分にまとめる
        frame.current ??= requestAnimationFrame(() => {
          frame.current = null
          if (mounted.current) setLive({ ...pending.current })
        })
      }
    })
    if (mounted.current) {
      setResult(r)
      setRunning(false)
    }
    return r
  }, [])

  const track = useCallback(async (task: () => Promise<RunResult>) => {
    setRunning(true)
    setResult(null)
    setLive({ stdout: '', stderr: '' })
    let r: RunResult
    try {
      r = await task()
    } catch (e) {
      r = emptyResult('internal_error', {
        notice: e instanceof Error ? e.message : '予期しないエラーが発生しました。'
      })
    }
    if (mounted.current) {
      setResult(r)
      setRunning(false)
    }
    return r
  }, [])

  const stop = useCallback(() => stopCode(language), [language])
  const clear = useCallback(() => {
    setResult(null)
    setLive({ stdout: '', stderr: '' })
  }, [])

  return { running, live, result, run, track, stop, clear }
}
