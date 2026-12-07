import { X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { GlossaryEntry } from '@shared/types'

interface PopoverState {
  entry: GlossaryEntry
  /** 画面上の位置（position: fixed 用） */
  top: number
  left: number
  anchor: HTMLElement
}

const WIDTH = 300

/** 本文中の用語ボタン（.term）のクリックで、用語の説明を表示する */
export function useTermPopover(
  containerRef: RefObject<HTMLElement | null>,
  glossary: GlossaryEntry[]
) {
  const [state, setState] = useState<PopoverState | null>(null)
  const close = useCallback(() => {
    setState((s) => {
      s?.anchor.focus()
      return null
    })
  }, [])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('button.term')
      if (!target) return
      const entry = glossary.find((g) => g.term === target.dataset['term'])
      if (!entry) return
      const r = target.getBoundingClientRect()
      const left = Math.min(Math.max(12, r.left), window.innerWidth - WIDTH - 12)
      setState({ entry, top: r.bottom + 8, left, anchor: target })
    }
    el.addEventListener('click', onClick)
    return () => el.removeEventListener('click', onClick)
  }, [containerRef, glossary])

  // スクロールしたら閉じる（位置がずれるため）
  useEffect(() => {
    if (!state) return
    const main = document.getElementById('main')
    const onScroll = () => setState(null)
    main?.addEventListener('scroll', onScroll, { passive: true })
    return () => main?.removeEventListener('scroll', onScroll)
  }, [state])

  return { state, close }
}

export function TermPopover({
  state,
  onClose
}: {
  state: PopoverState | null
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!state) return
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && e.target !== state.anchor)
        onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [state, onClose])

  if (!state) return null
  const { entry } = state
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`用語：${entry.term}`}
      tabIndex={-1}
      className="fixed z-50 rounded-xl border border-line-strong bg-raised p-4 shadow-[0_8px_24px_rgb(0_0_0/0.25)] focus:outline-none"
      style={{ top: state.top, left: state.left, width: WIDTH }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-bold text-text">{entry.term}</div>
          {entry.reading && <div className="text-[12px] text-faint">{entry.reading}</div>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="-mt-1 -mr-1 rounded-md p-1 text-muted hover:bg-card hover:text-text"
        >
          <X size={16} aria-hidden />
        </button>
      </div>
      <p className="mt-2 text-[13.5px] leading-relaxed text-body">{entry.description}</p>
    </div>
  )
}
