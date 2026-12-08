/**
 * 学習の記録を見せるグラフ（HTML と CSS で描く）。
 *
 * 決まりごと（docs/design.md §7-7）
 *  - 1 系列の棒は 1 色（--accent）。棒の太さは 24px まで、先端だけ 4px の角丸
 *  - 目盛り線は 1px の実線（点線にしない）。文字は文字用の色（系列の色を文字に使わない）
 *  - どの棒・マスにも、マウスを乗せたとき・キーボードで選んだときに詳しい数値を出す
 *  - どのグラフにも「表で見る」を付け、同じ数値を表でも読めるようにする
 *  - ヒートマップは 1 色の濃淡（薄い＝少ない、濃い＝多い）。凡例で段階を示す
 */
import { Table2, ChartColumn } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './ui'

// ---------- 枠（タイトルと「表で見る」の切り替え） ----------

export function ChartFrame({
  title,
  subtitle,
  table,
  children,
  className
}: {
  title: ReactNode
  subtitle?: ReactNode
  /** 表で見るときの中身 */
  table: ReactNode
  children: ReactNode
  className?: string
}) {
  const [asTable, setAsTable] = useState(false)
  const id = useId()
  return (
    <figure
      className={cx(
        'm-0 rounded-xl border border-line bg-card p-5 shadow-[var(--shadow)]',
        className
      )}
      aria-labelledby={id}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={id} className="text-[14px] font-bold text-text">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-[12.5px] text-muted">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          aria-pressed={asTable}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2.5 text-[12.5px] text-muted hover:border-line-strong hover:text-text"
        >
          {asTable ? (
            <>
              <ChartColumn size={14} aria-hidden /> グラフで見る
            </>
          ) : (
            <>
              <Table2 size={14} aria-hidden /> 表で見る
            </>
          )}
        </button>
      </div>
      <div className="mt-4">{asTable ? table : children}</div>
    </figure>
  )
}

export function DataTable({
  columns,
  rows,
  caption
}: {
  columns: { label: string; align?: 'left' | 'right' }[]
  rows: (string | number)[][]
  caption: string
}) {
  return (
    <div className="max-h-[320px] overflow-auto rounded-lg border border-line">
      <table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-raised">
          <tr>
            {columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                className={cx(
                  'px-3 py-2 font-bold whitespace-nowrap text-text',
                  c.align === 'right' ? 'text-right' : 'text-left'
                )}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td
                  key={j}
                  className={cx(
                    'px-3 py-1.5 whitespace-nowrap',
                    columns[j]?.align === 'right' ? 'text-right tabular-nums' : 'text-body'
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------- ツールチップ ----------

export interface TooltipContent {
  title: string
  /** 最初の行が主な値（強調して表示する） */
  rows: { label: string; value: string }[]
}

function Tooltip({ content }: { content: TooltipContent }) {
  const [main, ...rest] = content.rows
  return (
    <div className="min-w-[140px] rounded-lg border border-line-strong bg-raised px-3 py-2 text-[12.5px] shadow-[0_6px_18px_rgb(0_0_0_/_0.25)]">
      <div className="text-muted">{content.title}</div>
      {main && (
        <div className="mt-0.5 flex items-baseline gap-1.5">
          <span className="text-[15px] font-bold text-text">{main.value}</span>
          <span className="text-muted">{main.label}</span>
        </div>
      )}
      {rest.length > 0 && (
        <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
          {rest.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-muted">{r.label}</dt>
              <dd className="text-right text-text tabular-nums">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

/** 矢印キーで選ぶ要素を動かす（選んでいる 1 つだけが Tab で止まる） */
function useRovingFocus(count: number, initial: number) {
  const [focusIndex, setFocusIndex] = useState(initial)
  const refs = useRef<(HTMLElement | null)[]>([])
  const move = (to: number) => {
    const i = Math.max(0, Math.min(count - 1, to))
    setFocusIndex(i)
    refs.current[i]?.focus()
  }
  const onKeyDown = (e: KeyboardEvent, i: number, step: { left: number; up?: number }) => {
    const map: Record<string, number> = {
      ArrowLeft: i - step.left,
      ArrowRight: i + step.left,
      Home: 0,
      End: count - 1
    }
    if (step.up !== undefined) {
      map.ArrowUp = i - step.up
      map.ArrowDown = i + step.up
    }
    const to = map[e.key]
    if (to === undefined) return
    e.preventDefault()
    move(to)
  }
  return { focusIndex: Math.min(focusIndex, count - 1), refs, onKeyDown }
}

// ---------- 縦棒グラフ（1 系列） ----------

export interface ColumnDatum {
  key: string
  value: number
  /** 横軸の文字（空文字なら出さない） */
  axisLabel: string
  /** 強調する（今日など） */
  emphasize?: boolean
  tooltip: TooltipContent
  /** スクリーンリーダー向けの説明 */
  ariaLabel: string
}

/** 目盛りの間隔を、きりのよい数にする */
export function niceTicks(max: number, maxTicks = 4): number[] {
  const steps = [1, 2, 5, 10, 15, 20, 30, 60, 90, 120, 180, 240, 300, 600]
  const top = Math.max(max, 1)
  const step = steps.find((s) => top / s <= maxTicks) ?? Math.ceil(top / maxTicks)
  const n = Math.ceil(top / step)
  return Array.from({ length: n + 1 }, (_, i) => i * step)
}

export function ColumnChart({
  data,
  label,
  reference,
  formatTick = (v) => String(v),
  height = 180
}: {
  data: ColumnDatum[]
  /** グラフ全体の名前（スクリーンリーダー向け） */
  label: string
  /** 目標などの基準線 */
  reference?: { value: number; label: string }
  formatTick?: (v: number) => string
  height?: number
}) {
  const ticks = niceTicks(Math.max(reference?.value ?? 0, ...data.map((d) => d.value)))
  const top = ticks[ticks.length - 1]!
  const pct = (v: number) => (v / top) * 100
  const [hover, setHover] = useState<number | null>(null)
  const roving = useRovingFocus(data.length, data.length - 1)
  const [focused, setFocused] = useState<number | null>(null)
  const active = hover ?? focused
  const activeDatum = active === null ? null : data[active]

  return (
    <div className="flex gap-2">
      {/* 縦軸の目盛り */}
      <div className="relative w-8 shrink-0" style={{ height }} aria-hidden>
        {ticks.map((t) => (
          <span
            key={t}
            className="absolute right-0 translate-y-1/2 text-[11.5px] text-faint tabular-nums"
            style={{ bottom: `${pct(t)}%` }}
          >
            {formatTick(t)}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative" style={{ height }}>
          {ticks.map((t) => (
            <div
              key={t}
              className="absolute inset-x-0 border-t border-line"
              style={{ bottom: `${pct(t)}%` }}
              aria-hidden
            />
          ))}
          {reference && reference.value > 0 && (
            <div
              className="absolute inset-x-0 border-t border-muted"
              style={{ bottom: `${pct(reference.value)}%` }}
              aria-hidden
            />
          )}
          <div
            role="group"
            aria-label={label}
            className="absolute inset-0 flex"
            onPointerLeave={() => setHover(null)}
          >
            {data.map((d, i) => (
              <button
                key={d.key}
                type="button"
                ref={(el) => {
                  roving.refs.current[i] = el
                }}
                tabIndex={i === roving.focusIndex ? 0 : -1}
                aria-label={d.ariaLabel}
                onPointerEnter={() => setHover(i)}
                onFocus={() => setFocused(i)}
                onBlur={() => setFocused(null)}
                onKeyDown={(e) => roving.onKeyDown(e, i, { left: 1 })}
                className="group relative h-full min-w-0 flex-1 rounded-none focus-visible:outline-offset-0"
              >
                <span
                  className={cx(
                    'absolute bottom-0 left-1/2 w-[60%] max-w-6 -translate-x-1/2 rounded-t-[4px] transition-[filter]',
                    active === i && 'brightness-125'
                  )}
                  style={{
                    height: d.value > 0 ? `max(2px, ${pct(d.value)}%)` : 0,
                    background: 'var(--accent)',
                    opacity: active === null || active === i ? 1 : 0.55
                  }}
                />
              </button>
            ))}
          </div>
          {activeDatum && active !== null && (
            <div
              className="pointer-events-none absolute z-10"
              style={{
                left: `${((active + 0.5) / data.length) * 100}%`,
                bottom: `calc(${Math.min(pct(activeDatum.value), 70)}% + 10px)`,
                transform: `translateX(${active < data.length * 0.2 ? '-10%' : active > data.length * 0.8 ? '-90%' : '-50%'})`
              }}
            >
              <Tooltip content={activeDatum.tooltip} />
            </div>
          )}
        </div>
        <div className="flex border-t border-line-strong pt-1" aria-hidden>
          {data.map((d) => (
            <span
              key={d.key}
              className={cx(
                'min-w-0 flex-1 text-center text-[11.5px] whitespace-nowrap',
                d.emphasize ? 'font-bold text-text' : 'text-faint'
              )}
            >
              {d.axisLabel}
            </span>
          ))}
        </div>
        {reference && reference.value > 0 && (
          <div className="mt-2 flex items-center gap-1.5 text-[12px] text-muted">
            <span className="inline-block h-px w-5 bg-muted" aria-hidden />
            {reference.label}
          </div>
        )}
      </div>
    </div>
  )
}

// ---------- ヒートマップ（週 × 曜日） ----------

export interface HeatCell {
  date: string
  /** 0（記録なし）〜 4（多い） */
  level: 0 | 1 | 2 | 3 | 4
  tooltip: TooltipContent
  ariaLabel: string
  isToday: boolean
  /** 未来の日（表示しない） */
  future: boolean
}

/** 1 色の濃淡。0 は記録なし（下地の色） */
export const HEAT_COLORS = [
  'var(--raised)',
  'color-mix(in oklab, var(--accent) 34%, var(--card))',
  'color-mix(in oklab, var(--accent) 56%, var(--card))',
  'color-mix(in oklab, var(--accent) 78%, var(--card))',
  'var(--accent)'
] as const

export function Heatmap({
  weeks,
  label,
  legend
}: {
  /** 列（週）ごとに、日曜〜土曜の 7 マス */
  weeks: HeatCell[][]
  label: string
  /** 凡例の両端の文字と、各段階の説明 */
  legend: { low: string; high: string; levels: string[] }
}) {
  const cells = weeks.flat()
  // 未来の日は最後の週の後ろにだけある。矢印キーで動けるのは今日まで
  const selectable = cells.filter((c) => !c.future).length
  const todayIndex = Math.max(
    0,
    cells.findIndex((c) => c.isToday)
  )
  const roving = useRovingFocus(selectable, todayIndex)
  const [active, setActive] = useState<number | null>(null)
  const activeCell = active === null ? null : cells[active]
  const CELL = 22
  const GAP = 4
  // 月の変わり目の週の上に「12月」などと書く
  const months = weeks.map((w, i) => {
    const first = w[0]?.date ?? ''
    const prev = weeks[i - 1]?.[0]?.date ?? ''
    return i === 0 || first.slice(5, 7) !== prev.slice(5, 7) ? `${Number(first.slice(5, 7))}月` : ''
  })

  return (
    <div>
      <div className="flex gap-2 pt-5">
        <div
          className="grid shrink-0 text-[11px] leading-none text-faint"
          style={{ gridTemplateRows: `repeat(7, ${CELL}px)`, rowGap: GAP }}
          aria-hidden
        >
          {['日', '月', '火', '水', '木', '金', '土'].map((w, i) => (
            <span key={w} className="flex items-center">
              {i % 2 === 1 ? w : ''}
            </span>
          ))}
        </div>
        <div className="relative">
          <div
            className="absolute -top-5 left-0 grid text-[11px] leading-none text-faint"
            style={{ gridTemplateColumns: `repeat(${weeks.length}, ${CELL}px)`, columnGap: GAP }}
            aria-hidden
          >
            {months.map((m, i) => (
              <span key={i} className="whitespace-nowrap">
                {m}
              </span>
            ))}
          </div>
          <div
            role="group"
            aria-label={label}
            className="grid grid-flow-col"
            style={{
              gridTemplateRows: `repeat(7, ${CELL}px)`,
              gridAutoColumns: `${CELL}px`,
              gap: GAP
            }}
            onPointerLeave={() => setActive(null)}
          >
            {cells.map((c, i) =>
              c.future ? (
                <span key={c.date} aria-hidden />
              ) : (
                <button
                  key={c.date}
                  type="button"
                  ref={(el) => {
                    roving.refs.current[i] = el
                  }}
                  tabIndex={i === roving.focusIndex ? 0 : -1}
                  aria-label={c.ariaLabel}
                  onPointerEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  onKeyDown={(e) => roving.onKeyDown(e, i, { left: 7, up: 1 })}
                  className={cx(
                    'rounded-[4px] transition-[filter]',
                    active === i && 'brightness-125',
                    c.isToday && 'ring-1 ring-text ring-offset-1 ring-offset-card'
                  )}
                  style={{ background: HEAT_COLORS[c.level] }}
                />
              )
            )}
          </div>
          {activeCell && active !== null && (
            <div
              className="pointer-events-none absolute z-10"
              style={{
                left: Math.floor(active / 7) * (CELL + GAP) + CELL / 2,
                top: (active % 7) * (CELL + GAP) - 8,
                transform: `translate(${Math.floor(active / 7) > weeks.length / 2 ? '-90%' : '-10%'}, -100%)`
              }}
            >
              <Tooltip content={activeCell.tooltip} />
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted">
        <span>{legend.low}</span>
        {HEAT_COLORS.map((c, i) => (
          <span
            key={c}
            className="inline-block size-3 rounded-[3px]"
            style={{ background: c }}
            title={legend.levels[i]}
          />
        ))}
        <span>{legend.high}</span>
      </div>
      <p className="sr-only">{legend.levels.map((l, i) => `段階 ${i}：${l}`).join('、')}</p>
    </div>
  )
}
