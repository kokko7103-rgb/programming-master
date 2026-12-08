import { CircleAlert, CircleCheck, Info, Lightbulb, LoaderCircle, OctagonX } from 'lucide-react'
import { cx } from '../ui'
import { STATUS_LABEL, type Diagnostic, type RunResult } from '@shared/runner-types'

export interface OutputPanelProps {
  running: boolean
  live: { stdout: string; stderr: string }
  result: RunResult | null
  /** 実行の前に表示する案内（準備中など） */
  placeholder?: string
  className?: string
}

/** 実行結果（標準出力・エラー・初心者向けの補足） */
export function OutputPanel({ running, live, result, placeholder, className }: OutputPanelProps) {
  const stdout = result ? result.stdout : live.stdout
  const stderr = result ? result.stderr : live.stderr
  const empty = !running && !result

  return (
    <div className={cx('flex min-h-0 flex-col', className)}>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3 text-[13px]">
        <span className="font-bold text-text">実行結果</span>
        {running && (
          <span className="inline-flex items-center gap-1.5 text-muted" role="status">
            <LoaderCircle size={14} className="animate-spin" aria-hidden /> 実行中…
          </span>
        )}
        {result && <StatusBadge result={result} />}
        {result && result.durationMs > 0 && (
          <span className="ml-auto text-[12px] text-faint tabular-nums">
            {result.durationMs < 10 ? '0.01 秒未満' : `${(result.durationMs / 1000).toFixed(2)} 秒`}
          </span>
        )}
      </div>
      <div
        className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[13.5px] leading-relaxed"
        data-testid="run-output"
        aria-live="polite"
      >
        {empty && <p className="font-sans text-[13.5px] text-muted">{placeholder}</p>}
        {result?.notice && (
          <p className="mb-2 flex gap-2 font-sans text-[13.5px] text-warning">
            <Info size={16} className="mt-0.5 shrink-0" aria-hidden />
            {result.notice}
          </p>
        )}
        {result?.hint && (
          <div className="mb-3 rounded-lg border border-warning/40 bg-warning-soft p-3 font-sans">
            <div className="flex items-center gap-1.5 text-[13.5px] font-bold text-warning">
              <Lightbulb size={15} aria-hidden /> {result.hint.title}
            </div>
            <p className="mt-1 text-[13.5px] whitespace-pre-wrap text-body">{result.hint.body}</p>
          </div>
        )}
        {result && result.diagnostics.length > 0 && <DiagnosticList items={result.diagnostics} />}
        {stdout && <pre className="whitespace-pre-wrap break-all text-text">{stdout}</pre>}
        {stderr && (
          <pre className="mt-1 whitespace-pre-wrap break-all text-danger" data-testid="run-stderr">
            {stderr}
          </pre>
        )}
        {result && result.status === 'ok' && !stdout && !stderr && (
          <p className="font-sans text-[13px] text-faint">（表示された文字はありません）</p>
        )}
      </div>
    </div>
  )
}

function StatusBadge({ result }: { result: RunResult }) {
  const ok = result.status === 'ok'
  const stopped = result.status === 'stopped'
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-bold',
        ok
          ? 'bg-success-soft text-success'
          : stopped
            ? 'bg-raised text-muted'
            : 'bg-danger/15 text-danger'
      )}
      data-testid="run-status"
      data-status={result.status}
    >
      {ok ? (
        <CircleCheck size={13} aria-hidden />
      ) : stopped ? (
        <OctagonX size={13} aria-hidden />
      ) : (
        <CircleAlert size={13} aria-hidden />
      )}
      {STATUS_LABEL[result.status]}
    </span>
  )
}

function DiagnosticList({ items }: { items: Diagnostic[] }) {
  return (
    <ul className="mb-3 space-y-1 font-sans text-[13.5px]">
      {items.slice(0, 10).map((d, i) => (
        <li key={i} className="flex gap-2">
          <span
            className={cx(
              'shrink-0 font-mono text-[12.5px]',
              d.severity === 'error' ? 'text-danger' : 'text-warning'
            )}
          >
            {d.file ? `${d.file}:` : ''}
            {d.line} 行目
          </span>
          <span className="text-body">{d.message}</span>
        </li>
      ))}
    </ul>
  )
}
