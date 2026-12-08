import { CircleCheck, CircleX, EyeOff } from 'lucide-react'
import { cx } from '../ui'
import type { TestResult } from '@shared/runner-types'

/** テストケースの結果。隠しテストは名前と合否だけを表示する */
export function TestResultList({ tests }: { tests: TestResult[] }) {
  const passed = tests.filter((t) => t.passed).length
  return (
    <div data-testid="test-results">
      <p className="mb-2 text-[13.5px] font-bold text-text tabular-nums">
        {tests.length} 件中 {passed} 件のテストに合格
      </p>
      <ul className="space-y-2">
        {tests.map((t) => (
          <li
            key={t.id}
            className={cx(
              'rounded-lg border p-2.5 text-[13.5px]',
              t.passed ? 'border-success/30 bg-success-soft/40' : 'border-danger/30 bg-danger/5'
            )}
            data-passed={t.passed}
          >
            <div className="flex items-center gap-2">
              {t.passed ? (
                <CircleCheck size={16} className="shrink-0 text-success" aria-label="合格" />
              ) : (
                <CircleX size={16} className="shrink-0 text-danger" aria-label="不合格" />
              )}
              <span className="font-bold text-text">{t.name}</span>
              {t.hidden && (
                <span className="inline-flex items-center gap-1 text-[12px] text-faint">
                  <EyeOff size={12} aria-hidden /> 隠しテスト
                </span>
              )}
            </div>
            {!t.passed && !t.hidden && (
              <div className="mt-2 space-y-1.5 pl-6">
                {t.message && <p className="text-body">{t.message}</p>}
                {t.expected !== undefined && (
                  <Compare
                    label={t.contains ? '出力に含まれているべき行（この順番で）' : '期待する結果'}
                    value={t.expected}
                  />
                )}
                {t.actual !== undefined && <Compare label="あなたの結果" value={t.actual} />}
              </div>
            )}
            {!t.passed && t.hidden && (
              <p className="mt-1.5 pl-6 text-[13px] text-muted">
                {t.timedOut
                  ? '制限時間内に終わりませんでした。'
                  : '見えているテストとは別の入力でも正しく動くか確かめています。条件を限定しすぎていないか見直しましょう。'}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Compare({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[12px] text-muted">{label}</div>
      <pre className="mt-0.5 max-h-40 overflow-auto rounded-md bg-code-bg px-2.5 py-1.5 font-mono text-[13px] whitespace-pre-wrap break-all text-text">
        {value === '' ? '（何も表示されない）' : value}
      </pre>
    </div>
  )
}
