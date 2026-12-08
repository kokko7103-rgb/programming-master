import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import type { CodeFile } from '@shared/runner-types'

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

/** 入力が止まってから自動保存するまでの時間 */
const AUTOSAVE_DELAY_MS = 1000

export interface WorkspaceOptions {
  /** 読み取り専用のファイル（下書きに保存しない・下書きから読み込まない） */
  readonlyPaths?: string[]
  /** 下書きの代わりに読み込むコード（レッスンの「試す」など）。読み込む前のコードは previous に残す */
  override?: CodeFile[] | null
}

/**
 * エディタで編集中のファイルと、その自動保存（下書き）。
 * targetId が変わるときは、呼び出し側で key を変えて作り直すこと。
 *  - 開いたときに下書きがあれば、それを読み込む（教材にないファイル・読み取り専用のファイルは読み込まない）
 *  - 入力が 1 秒止まったら保存し、画面を離れるときにも保存する
 */
export function useWorkspace(
  targetId: string,
  initial: CodeFile[],
  options: WorkspaceOptions = {}
) {
  // 1 回の表示の間は変わらない値として扱う
  const [fixed] = useState(() => ({
    targetId,
    initial,
    readonlyPaths: options.readonlyPaths ?? [],
    override: options.override ?? null
  }))
  const [files, setFiles] = useState<CodeFile[] | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [restored, setRestored] = useState(false)
  const [previous, setPrevious] = useState<CodeFile[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const pending = useRef<CodeFile[] | null>(null)
  const timer = useRef<number | null>(null)

  const flush = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current)
      timer.current = null
    }
    const toSave = pending.current
    pending.current = null
    if (!toSave) return
    const list = toSave.filter((f) => !fixed.readonlyPaths.includes(f.path))
    if (list.length === 0) return
    setSaveState('saving')
    api
      .saveDraft(fixed.targetId, list)
      .then(() => setSaveState('saved'))
      .catch(() => setSaveState('error'))
  }, [fixed])

  // 下書きを読み込む
  useEffect(() => {
    let cancelled = false
    const { initial: base, readonlyPaths, override } = fixed
    const apply = (draft: CodeFile[] | null) => {
      const byPath = new Map((draft ?? []).map((f) => [f.path, f.content]))
      const merged = base.map((f) =>
        readonlyPaths.includes(f.path) || !byPath.has(f.path)
          ? f
          : { path: f.path, content: byPath.get(f.path)! }
      )
      if (override) {
        setPrevious(merged)
        setFiles(override)
        pending.current = override
        flush()
      } else {
        setRestored(merged.some((f, i) => f.content !== base[i]!.content))
        setFiles(merged)
      }
    }
    api
      .getDraft(fixed.targetId)
      .then((draft) => {
        if (!cancelled) apply(draft)
      })
      .catch(() => {
        if (cancelled) return
        // 下書きが読めなくても、最初のコードで続けられるようにする
        setLoadError('保存していたコードを読み込めませんでした。最初のコードを表示しています。')
        apply(null)
      })
    return () => {
      cancelled = true
      flush()
    }
  }, [fixed, flush])

  // ウィンドウを閉じるときも保存する
  useEffect(() => {
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [flush])

  const update = useCallback(
    (path: string, content: string) => {
      setFiles((prev) => {
        if (!prev) return prev
        const current = prev.find((f) => f.path === path)
        if (!current || current.content === content) return prev
        const next = prev.map((f) => (f.path === path ? { ...f, content } : f))
        pending.current = next
        if (timer.current !== null) window.clearTimeout(timer.current)
        timer.current = window.setTimeout(flush, AUTOSAVE_DELAY_MS)
        return next
      })
    },
    [flush]
  )

  /** 読み込む前のコードに戻す（override を使ったとき） */
  const restorePrevious = useCallback(() => {
    if (!previous) return
    if (timer.current !== null) window.clearTimeout(timer.current)
    setFiles(previous)
    pending.current = previous
    flush()
    setPrevious(null)
  }, [previous, flush])

  /** 最初のコードに戻し、下書きを消す */
  const reset = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    pending.current = null
    setFiles(fixed.initial)
    setRestored(false)
    setPrevious(null)
    setSaveState('idle')
    api.clearDraft(fixed.targetId).catch(() => setSaveState('error'))
  }, [fixed])

  /** すべてのファイルを置き換えて保存する（解答例をエディタに読み込むなど） */
  const replace = useCallback(
    (next: CodeFile[]) => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      setFiles(next)
      pending.current = next
      flush()
    },
    [flush]
  )

  return {
    files,
    update,
    reset,
    replace,
    restorePrevious,
    previous,
    saveState,
    restored,
    loadError
  }
}
