import {
  Circle,
  CircleCheck,
  CircleDot,
  Construction,
  RotateCcw,
  TriangleAlert
} from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'
import { LANGUAGE_META } from '../lib/format'
import type { Language, LessonStatus } from '@shared/types'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

// ---------- ボタン ----------

type Variant = 'primary' | 'secondary' | 'ghost' | 'success'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:brightness-110',
  secondary: 'border border-line-strong bg-card text-text hover:bg-card-hover',
  ghost: 'text-muted hover:bg-raised hover:text-text',
  success: 'border border-success/40 bg-success-soft text-success hover:brightness-110'
}

export function Button({
  variant = 'primary',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex h-10 min-w-0 items-center justify-center gap-2 rounded-lg px-4 text-[14px] font-bold whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50',
        VARIANT[variant],
        className
      )}
    />
  )
}

export function ButtonLink({
  to,
  children,
  variant = 'primary',
  className
}: {
  to: string
  children: ReactNode
  variant?: Variant
  className?: string
}) {
  return (
    <Link
      to={to}
      className={cx(
        'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-[14px] font-bold whitespace-nowrap transition',
        VARIANT[variant],
        className
      )}
    >
      {children}
    </Link>
  )
}

// ---------- 枠 ----------

export function Card({
  className,
  children,
  id,
  as: Tag = 'section'
}: {
  className?: string
  children: ReactNode
  id?: string
  as?: 'section' | 'div' | 'article'
}) {
  return (
    <Tag
      id={id}
      className={cx('rounded-xl border border-line bg-card shadow-[var(--shadow)]', className)}
    >
      {children}
    </Tag>
  )
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h2 className="text-[14px] font-bold whitespace-nowrap text-text">{children}</h2>
      {action}
    </div>
  )
}

export function PageHeader({
  title,
  description,
  children
}: {
  title: string
  description?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[26px] leading-tight font-bold tracking-[-0.01em] text-text">
          {title}
        </h1>
        {description && <p className="mt-1.5 text-[14.5px] text-muted">{description}</p>}
      </div>
      {children}
    </header>
  )
}

// ---------- 進捗 ----------

export function ProgressBar({
  value,
  max,
  color = 'var(--accent)',
  label
}: {
  value: number
  max: number
  color?: string
  label: string
}) {
  const pct = max === 0 ? 0 : Math.min(100, (value / max) * 100)
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="h-2 w-full overflow-hidden rounded-full bg-raised"
    >
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${pct}%`, background: color }}
      />
    </div>
  )
}

export function ProgressRing({
  percent,
  size = 76,
  label
}: {
  percent: number
  size?: number
  label: string
}) {
  const stroke = 8
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label} ${percent}%`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--raised)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - percent / 100)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[17px] font-bold text-text tabular-nums">
        {percent}%
      </span>
    </div>
  )
}

const STATUS: Record<LessonStatus, { label: string; icon: ReactNode }> = {
  not_started: { label: '未着手', icon: <Circle size={18} className="text-faint" aria-hidden /> },
  in_progress: {
    label: '学習中',
    icon: <CircleDot size={18} className="text-warning" aria-hidden />
  },
  completed: { label: '完了', icon: <CircleCheck size={18} className="text-success" aria-hidden /> }
}

export function StatusIcon({ status }: { status: LessonStatus }) {
  return (
    <span className="inline-flex shrink-0" title={STATUS[status].label}>
      {STATUS[status].icon}
      <span className="sr-only">{STATUS[status].label}</span>
    </span>
  )
}

export function StatusPill({ status }: { status: LessonStatus }) {
  const style: Record<LessonStatus, string> = {
    not_started: 'bg-raised text-muted',
    in_progress: 'bg-warning-soft text-warning',
    completed: 'bg-success-soft text-success'
  }
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12.5px] font-bold',
        style[status]
      )}
    >
      {STATUS[status].label}
    </span>
  )
}

// ---------- 言語 ----------

export function LanguageMark({ language, size = 40 }: { language: Language; size?: number }) {
  const m = LANGUAGE_META[language]
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-[10px] font-mono font-bold"
      style={{
        width: size,
        height: size,
        background: m.soft,
        color: m.color,
        fontSize: m.mark.length > 2 ? size * 0.3 : size * 0.4,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${m.color} 35%, transparent)`
      }}
    >
      {m.mark}
    </span>
  )
}

export function Tag({
  children,
  tone = 'neutral'
}: {
  children: ReactNode
  tone?: 'neutral' | 'warning' | 'accent'
}) {
  const t = {
    neutral: 'bg-raised text-muted',
    warning: 'bg-warning-soft text-warning',
    accent: 'bg-accent-soft text-accent'
  }[tone]
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-md px-2 py-0.5 text-[12px] font-bold whitespace-nowrap',
        t
      )}
    >
      {children}
    </span>
  )
}

// ---------- 状態表示 ----------

export function LoadingState({ label = '読み込み中…' }: { label?: string }) {
  return (
    <div className="grid min-h-[240px] place-items-center text-[14px] text-muted" role="status">
      {label}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card className="flex flex-col items-start gap-3 p-6">
      <div className="flex items-center gap-2 font-bold text-danger">
        <TriangleAlert size={18} aria-hidden /> 読み込めませんでした
      </div>
      <p className="text-[14px]">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          <RotateCcw size={16} aria-hidden /> もう一度読み込む
        </Button>
      )}
    </Card>
  )
}

/** 未実装の機能の場所に置く。「実装済みに見せない」ための共通表示 */
export function PlannedNotice({
  phase,
  title,
  items
}: {
  phase: number
  title: string
  items: readonly string[]
}) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong bg-transparent p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Construction size={17} className="text-warning" aria-hidden />
        <span className="font-bold text-text">{title}</span>
        <Tag tone="warning">Phase {phase} で実装予定</Tag>
      </div>
      {items.length > 0 && (
        <ul className="mt-2.5 space-y-1 pl-6 text-[14px] text-muted">
          {items.map((i) => (
            <li key={i} className="list-disc">
              {i}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
