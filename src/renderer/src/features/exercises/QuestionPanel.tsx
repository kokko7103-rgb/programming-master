import { ChevronRight, Clock, Eye, Lightbulb, Star } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Button, cx, LanguageMark, Tag } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import { useCodeCopy } from '../lesson/useCodeCopy'
import { useTryCode } from '../lesson/useTryCode'
import { QuestionStatusPill } from './status'
import type { ExerciseState } from './useExerciseState'
import { QUESTION_TYPE_LABEL, type QuestionProgress, type QuestionView } from '@shared/types'

/** 問題文・ヒント・解答例（左側の欄） */
export function QuestionPanel({
  question,
  progress,
  state,
  compact = false,
  children
}: {
  question: QuestionView
  progress: QuestionProgress | undefined
  state: ExerciseState
  compact?: boolean
  /** 解答欄（選択式・穴埋め・並び替え）。問題文とヒントの間に入れる */
  children?: ReactNode
}) {
  const loc = question.location
  const rootRef = useRef<HTMLDivElement>(null)
  useCodeCopy(rootRef)
  useTryCode(rootRef, question.title)
  const [hints, setHints] = useState(0)
  const [solutionError, setSolutionError] = useState<string | null>(null)
  const [loadingSolution, setLoadingSolution] = useState(false)

  const openSolution = async () => {
    setSolutionError(null)
    let confirm = false
    if (!progress?.canViewSolution) {
      confirm = window.confirm(
        'まだ 2 回採点していません。自分で考える時間が学習になります。それでも解答例を見ますか？'
      )
      if (!confirm) return
    }
    setLoadingSolution(true)
    try {
      await state.showSolution(confirm)
    } catch (e) {
      setSolutionError(errorMessage(e))
    } finally {
      setLoadingSolution(false)
    }
  }

  return (
    <div ref={rootRef} className={cx('space-y-5', compact ? 'p-5' : '')}>
      <nav
        aria-label="パンくずリスト"
        className="flex flex-wrap items-center gap-1 text-[12.5px] text-muted"
      >
        <Link to="/exercises" className="hover:text-text">
          問題演習
        </Link>
        <ChevronRight size={13} aria-hidden />
        <Link to={`/courses/${loc.courseId}?level=${loc.levelNumber}`} className="hover:text-text">
          {loc.courseTitle} LEVEL {loc.levelNumber}
        </Link>
        <ChevronRight size={13} aria-hidden />
        <span className="text-body">{loc.unitTitle}</span>
      </nav>

      <header>
        <div className="flex flex-wrap items-center gap-2">
          <LanguageMark language={question.language} size={22} />
          <Tag tone="accent">{QUESTION_TYPE_LABEL[question.type]}</Tag>
          <span
            className="inline-flex items-center gap-0.5"
            title={`難しさ ${question.difficulty} / 5`}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                size={12}
                className={n <= question.difficulty ? 'text-warning' : 'text-line-strong'}
                fill="currentColor"
                aria-hidden
              />
            ))}
            <span className="sr-only">難しさ {question.difficulty} / 3</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[12.5px] text-muted">
            <Clock size={13} aria-hidden /> 約 {question.estimatedMinutes} 分
          </span>
          {progress && <QuestionStatusPill status={progress.status} />}
        </div>
        <h1 className="mt-2 text-[22px] leading-snug font-bold text-text">{question.title}</h1>
      </header>

      {/* 問題文はビルド時に検証済みの同梱データ */}
      <div className="lesson-prose" dangerouslySetInnerHTML={{ __html: question.promptHtml }} />

      {children}

      {question.type === 'practical' && question.checklist.length > 0 && (
        <Checklist items={question.checklist} />
      )}

      {question.hintsHtml.length > 0 && (
        <section aria-label="ヒント" className="space-y-2">
          {question.hintsHtml.slice(0, hints).map((h, i) => (
            <div key={i} className="rounded-lg border border-warning/30 bg-warning-soft p-3">
              <div className="mb-1 flex items-center gap-1.5 text-[13px] font-bold text-warning">
                <Lightbulb size={14} aria-hidden /> ヒント {i + 1}
              </div>
              <div className="lesson-prose text-[14px]" dangerouslySetInnerHTML={{ __html: h }} />
            </div>
          ))}
          {hints < question.hintsHtml.length && (
            <Button variant="secondary" className="h-9" onClick={() => setHints(hints + 1)}>
              <Lightbulb size={15} aria-hidden />
              {hints === 0 ? 'ヒントを見る' : '次のヒントを見る'}
              <span className="font-normal text-muted tabular-nums">
                （{hints + 1} / {question.hintsHtml.length}）
              </span>
            </Button>
          )}
        </section>
      )}

      <section aria-label="解答例と解説">
        {state.reveal ? (
          <div className="rounded-xl border border-line bg-card p-4" data-testid="explanation">
            <h2 className="mb-2 font-bold text-text">解説</h2>
            <div
              className="lesson-prose text-[14.5px]"
              dangerouslySetInnerHTML={{ __html: state.reveal.explanationHtml }}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="ghost"
              className="h-9 px-2.5"
              onClick={() => void openSolution()}
              disabled={loadingSolution}
            >
              <Eye size={15} aria-hidden /> 解答例と解説を見る
            </Button>
            {!progress?.canViewSolution && (
              <span className="text-[12.5px] text-faint">2 回採点すると確認なしで見られます</span>
            )}
          </div>
        )}
        {solutionError && (
          <p role="alert" className="mt-2 text-[13px] text-danger">
            {solutionError}
          </p>
        )}
      </section>

      {!compact && <QuestionNav question={question} />}
    </div>
  )
}

function Checklist({ items }: { items: string[] }) {
  const [checked, setChecked] = useState<boolean[]>(() => items.map(() => false))
  return (
    <section className="rounded-xl border border-line p-4">
      <h2 className="font-bold text-text">自己チェック</h2>
      <p className="mt-0.5 text-[12.5px] text-muted">
        採点されない項目です。できたら自分でチェックしましょう（保存はされません）。
      </p>
      <ul className="mt-2 space-y-1.5">
        {items.map((item, i) => (
          <li key={item}>
            <label className="flex items-start gap-2 text-[14px]">
              <input
                type="checkbox"
                checked={checked[i]}
                onChange={(e) =>
                  setChecked(checked.map((c, j) => (j === i ? e.target.checked : c)))
                }
                className="mt-1 accent-[var(--accent)]"
              />
              {/* 教材（ビルド時に検証済み）の HTML */}
              <span dangerouslySetInnerHTML={{ __html: item }} />
            </label>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function QuestionNav({ question }: { question: QuestionView }) {
  const { prev, next, lesson, courseId } = question.location
  const color = LANGUAGE_META[courseId].color
  return (
    <nav
      aria-label="前後の問題"
      className="flex flex-wrap items-center gap-2 border-t border-line pt-4 text-[13.5px]"
    >
      {prev && (
        <Link
          to={`/exercises/${prev.id}`}
          className="rounded-lg px-2.5 py-1.5 text-muted hover:bg-raised hover:text-text"
        >
          ← 前の問題
        </Link>
      )}
      {lesson && (
        <Link
          to={`/lessons/${lesson.id}`}
          className="rounded-lg px-2.5 py-1.5 text-muted hover:bg-raised hover:text-text"
        >
          レッスン「{lesson.title}」を読む
        </Link>
      )}
      {next && (
        <Link
          to={`/exercises/${next.id}`}
          className="ml-auto rounded-lg border px-3 py-1.5 font-bold text-text hover:bg-raised"
          style={{ borderColor: color }}
        >
          次の問題：{next.title} →
        </Link>
      )}
    </nav>
  )
}
