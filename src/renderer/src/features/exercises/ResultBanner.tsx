import { CircleCheck, CircleX, PartyPopper } from 'lucide-react'
import { cx } from '../../components/ui'
import type { SubmissionOutcome } from '@shared/types'

export function ResultBanner({ outcome }: { outcome: SubmissionOutcome }) {
  const { correct, firstSolve, feedback, progress } = outcome
  return (
    <div
      role="status"
      data-testid="result-banner"
      data-correct={correct}
      className={cx(
        'rounded-xl border p-4',
        correct ? 'border-success/40 bg-success-soft' : 'border-danger/40 bg-danger/10'
      )}
    >
      <div
        className={cx(
          'flex items-center gap-2 text-[16px] font-bold',
          correct ? 'text-success' : 'text-danger'
        )}
      >
        {correct ? <CircleCheck size={20} aria-hidden /> : <CircleX size={20} aria-hidden />}
        {correct ? '正解です！' : '不正解です'}
        {correct && firstSolve && (
          <span className="inline-flex items-center gap-1 text-[13px] font-normal text-body">
            <PartyPopper size={15} aria-hidden /> はじめて正解しました
          </span>
        )}
      </div>
      {feedback.length > 0 && (
        <ul className="mt-2 space-y-1 pl-7 text-[14px] text-body">
          {feedback.map((f) => (
            // フィードバックは教材（ビルド時に検証済み）か、アプリが作る文
            <li key={f} className="list-disc" dangerouslySetInnerHTML={{ __html: f }} />
          ))}
        </ul>
      )}
      {!correct && (
        <p className="mt-2 pl-7 text-[13px] text-muted">
          {progress.attempts >= 2
            ? '解答例と解説を表示しました。どこが違ったか比べてみましょう。'
            : 'ヒントを見ながら、もう一度挑戦してみましょう。間違えた問題は「復習」に追加されます。'}
        </p>
      )}
      {correct && progress.review?.status === 'learning' && (
        <p className="mt-2 pl-7 text-[13px] text-muted">
          復習の予定：{progress.review.nextReviewOn}（{progress.review.box} / 5 段目）
        </p>
      )}
    </div>
  )
}
