import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cx } from '../../components/ui'

/**
 * エディタの画面の下に置く、開閉できる AI 講師の欄（コードを試す画面・自由制作）。
 * 閉じても中身は残す（回答の途中で閉じても止まらない）。
 */
export function AiDock({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div
      className={cx(
        'flex shrink-0 flex-col border-t border-line bg-card',
        open && 'max-h-[55%] min-h-[180px]'
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex shrink-0 items-center gap-2 px-4 py-2 text-left text-[13.5px] font-bold text-text hover:bg-raised"
      >
        <Sparkles size={15} className="text-accent" aria-hidden />
        AI 講師に聞く
        <span className="font-normal text-muted">エラーの説明・コードの解説・質問</span>
        {open ? (
          <ChevronDown size={16} className="ml-auto text-muted" aria-hidden />
        ) : (
          <ChevronUp size={16} className="ml-auto text-muted" aria-hidden />
        )}
      </button>
      <div className={cx('min-h-0 overflow-y-auto px-4 pb-4', !open && 'hidden')}>{children}</div>
    </div>
  )
}
