import { useState, useSyncExternalStore } from 'react'
import type { AiRunSnapshot } from '@shared/ai'
import type { CodeFile, RunResult } from '@shared/runner-types'

/**
 * エディタ（コードと直前の実行結果）と AI 講師の欄をつなぐ。
 * エディタは別の部品なので、AI に聞くときにここから今のコードを取り出す。
 */
export class AiSource {
  private getFiles: () => CodeFile[] = () => []
  private run: AiRunSnapshot | null = null
  private readonly listeners = new Set<() => void>()

  setFiles(getter: () => CodeFile[]): void {
    this.getFiles = getter
  }

  setRun(result: RunResult | null): void {
    this.run = result ? toRunSnapshot(result) : null
    for (const l of this.listeners) l()
  }

  files(): CodeFile[] {
    return this.getFiles()
  }

  lastRun(): AiRunSnapshot | null {
    return this.run
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}

export function useAiSource(): AiSource {
  return useState(() => new AiSource())[0]
}

/** 直前の実行結果（エラーの説明を使えるかどうかの判断に使う） */
export function useAiLastRun(source: AiSource): AiRunSnapshot | null {
  return useSyncExternalStore(source.subscribe, () => source.lastRun())
}

/** 直前の実行・採点でエラーか不合格があったか */
export function hasProblem(run: AiRunSnapshot | null): boolean {
  if (!run) return false
  return run.status !== 'ok' || run.tests.some((t) => !t.passed)
}

const cap = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s)

/** AI に送る分だけを取り出す（隠しテストの期待値と実際の値は送らない） */
export function toRunSnapshot(r: RunResult): AiRunSnapshot {
  return {
    status: r.status,
    stdout: cap(r.stdout, 20_000),
    stderr: cap(r.stderr, 20_000),
    diagnostics: r.diagnostics.slice(0, 50).map((d) => ({ ...d, message: cap(d.message, 2_000) })),
    tests: (r.tests ?? []).slice(0, 100).map((t) => ({
      name: cap(t.name, 200),
      passed: t.passed,
      hidden: t.hidden,
      ...(!t.hidden && t.expected !== undefined ? { expected: cap(t.expected, 5_000) } : {}),
      ...(!t.hidden && t.actual !== undefined ? { actual: cap(t.actual, 5_000) } : {}),
      ...(t.message ? { message: cap(t.message, 2_000) } : {})
    }))
  }
}
