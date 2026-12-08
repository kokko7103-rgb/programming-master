import { Maximize2, Monitor, Smartphone, Tablet } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { buildCssDocument, PREVIEW_SANDBOX } from '../../runners/css/css-document'
import { cx } from '../ui'
import type { CodeFile } from '@shared/runner-types'

export const VIEWPORTS = [
  { width: 375, label: 'スマートフォン', icon: Smartphone },
  { width: 768, label: 'タブレット', icon: Tablet },
  { width: 1280, label: 'パソコン', icon: Monitor }
] as const

/** 入力が止まってからプレビューを更新するまでの時間 */
const PREVIEW_DELAY_MS = 300

/** HTML・CSS のライブプレビュー。スクリプトは動かさない（sandbox に allow-scripts を付けない） */
export function CssPreview({ files, className }: { files: CodeFile[]; className?: string }) {
  // null は「枠の幅に合わせる」
  const [viewport, setViewport] = useState<number | null>(null)
  const [doc, setDoc] = useState(() => buildCssDocument(files))
  const box = useRef<HTMLDivElement>(null)
  const [boxWidth, setBoxWidth] = useState(0)

  useEffect(() => {
    const t = window.setTimeout(() => setDoc(buildCssDocument(files)), PREVIEW_DELAY_MS)
    return () => window.clearTimeout(t)
  }, [files])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setBoxWidth(entry?.contentRect.width ?? 0))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const scale = viewport && boxWidth > 0 ? Math.min(1, boxWidth / viewport) : 1

  return (
    <div className={cx('flex min-h-0 flex-col', className)}>
      <div className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-line px-2 text-[13px] whitespace-nowrap">
        <span className="px-1 font-bold text-text">プレビュー</span>
        {viewport && scale < 1 && (
          <span className="text-[12px] text-faint tabular-nums">{Math.round(scale * 100)}%</span>
        )}
        <div className="ml-auto flex items-center gap-0.5" role="group" aria-label="画面の幅">
          <button
            type="button"
            onClick={() => setViewport(null)}
            aria-pressed={viewport === null}
            title="プレビューの枠の幅に合わせる"
            className={cx(
              'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px]',
              viewport === null
                ? 'bg-accent-soft font-bold text-accent'
                : 'text-muted hover:bg-raised'
            )}
          >
            <Maximize2 size={13} aria-hidden />
            自動
          </button>
          {VIEWPORTS.map(({ width, label, icon: Icon }) => (
            <button
              key={width}
              type="button"
              onClick={() => setViewport(width)}
              aria-pressed={viewport === width}
              title={`${label}（幅 ${width}px）`}
              aria-label={`${label}（幅 ${width}px）`}
              className={cx(
                'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] tabular-nums',
                viewport === width
                  ? 'bg-accent-soft font-bold text-accent'
                  : 'text-muted hover:bg-raised'
              )}
            >
              <Icon size={14} aria-hidden />
              {width}
            </button>
          ))}
        </div>
      </div>
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden bg-white">
        <iframe
          title="プレビュー"
          sandbox={PREVIEW_SANDBOX}
          srcDoc={doc}
          data-testid="css-preview"
          className="absolute top-0 left-0 origin-top-left border-0 bg-white"
          style={{
            width: viewport ?? '100%',
            height: `${100 / scale}%`,
            transform: `scale(${scale})`
          }}
        />
      </div>
    </div>
  )
}
