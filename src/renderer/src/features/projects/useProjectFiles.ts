import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import type { SaveState } from '../../components/workbench/useWorkspace'
import type { CodeFile } from '@shared/runner-types'

/** 入力が止まってから自動保存するまでの時間 */
const AUTOSAVE_DELAY_MS = 1000

/**
 * プロジェクトのファイルと、その自動保存。
 * プロジェクトが変わるときは、呼び出し側で key を変えて作り直すこと。
 *  - 入力が 1 秒止まったら保存し、画面を離れるとき・ウィンドウを閉じるときにも保存する
 *  - ファイルの追加・削除はすぐに保存する
 */
export function useProjectFiles(userProjectId: string, initial: CodeFile[]) {
  const [files, setFiles] = useState<CodeFile[]>(initial)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const pending = useRef<CodeFile[] | null>(null)
  const timer = useRef<number | null>(null)

  const flush = useCallback((): Promise<void> => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    const toSave = pending.current
    pending.current = null
    if (!toSave) return Promise.resolve()
    setSaveState('saving')
    return api
      .saveProjectFiles(userProjectId, toSave)
      .then(() => setSaveState('saved'))
      .catch(() => setSaveState('error'))
  }, [userProjectId])

  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      void flush()
    }
  }, [flush])

  const schedule = useCallback(
    (next: CodeFile[]) => {
      pending.current = next
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush(), AUTOSAVE_DELAY_MS)
    },
    [flush]
  )

  const update = useCallback(
    (path: string, content: string) => {
      setFiles((prev) => {
        const current = prev.find((f) => f.path === path)
        if (!current || current.content === content) return prev
        const next = prev.map((f) => (f.path === path ? { ...f, content } : f))
        schedule(next)
        return next
      })
    },
    [schedule]
  )

  /** すべてのファイルを置き換えてすぐに保存する（ファイルの追加・削除、完成例の読み込みなど） */
  const replace = useCallback(
    (next: CodeFile[]) => {
      setFiles(next)
      pending.current = next
      return flush()
    },
    [flush]
  )

  /** 保存はせずに、画面のファイルだけを置き換える（main 側で保存済みのとき。やり直しなど） */
  const load = useCallback((next: CodeFile[]) => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    pending.current = null
    setFiles(next)
  }, [])

  return { files, update, replace, load, flush, saveState }
}

export type ProjectFiles = ReturnType<typeof useProjectFiles>
