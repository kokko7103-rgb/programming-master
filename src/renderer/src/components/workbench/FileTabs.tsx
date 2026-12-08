import { Lock } from 'lucide-react'
import { cx } from '../ui'

export function FileTabs({
  paths,
  active,
  onSelect,
  readonlyPaths = []
}: {
  paths: string[]
  active: string
  onSelect: (path: string) => void
  readonlyPaths?: string[]
}) {
  return (
    <div
      role="tablist"
      aria-label="ファイル"
      className="flex min-w-0 items-end gap-0.5 overflow-x-auto"
    >
      {paths.map((p) => (
        <button
          key={p}
          type="button"
          role="tab"
          aria-selected={p === active}
          onClick={() => onSelect(p)}
          className={cx(
            'inline-flex h-9 items-center gap-1.5 border-b-2 px-3 font-mono text-[13px] whitespace-nowrap',
            p === active
              ? 'border-accent text-text'
              : 'border-transparent text-muted hover:text-text'
          )}
        >
          {p}
          {readonlyPaths.includes(p) && <Lock size={12} aria-label="読み取り専用" />}
        </button>
      ))}
    </div>
  )
}
