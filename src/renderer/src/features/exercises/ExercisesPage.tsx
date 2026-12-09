import { CalendarClock, ListChecks, RotateCcw, Sparkles } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { Page } from '../../app/Page'
import {
  Card,
  cx,
  ErrorState,
  LanguageMark,
  LoadingState,
  PageHeader,
  ProgressBar,
  Tag
} from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import { useAiQuestions, useCatalog, useExerciseOverview, useReviewQueue } from '../../lib/queries'
import { QuestionStatusIcon } from './status'
import {
  QUESTION_TYPE_LABEL,
  type CourseSummary,
  type QuestionStatus,
  type QuestionSummary,
  type ReviewItem
} from '@shared/types'

type Tab = 'all' | 'review' | 'ai'

export function ExercisesPage() {
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  const tab: Tab = tabParam === 'review' || tabParam === 'ai' ? tabParam : 'all'
  const overview = useExerciseOverview()
  const due = overview.data?.reviewDue ?? 0

  return (
    <Page>
      <PageHeader
        title="問題演習"
        description="問題を解いて、自動採点で理解を確かめましょう。間違えた問題は復習に追加されます。"
      >
        {overview.data && (
          <div className="w-56">
            <div className="mb-1 flex justify-between text-[13px] text-muted tabular-nums">
              <span>正解した問題</span>
              <span>
                {overview.data.solved} / {overview.data.totalQuestions}
              </span>
            </div>
            <ProgressBar
              value={overview.data.solved}
              max={overview.data.totalQuestions}
              label="正解した問題"
            />
          </div>
        )}
      </PageHeader>

      <div role="tablist" aria-label="表示" className="mb-6 flex gap-1 border-b border-line">
        {(
          [
            { key: 'all', label: 'すべての問題', icon: ListChecks },
            { key: 'review', label: '復習', icon: RotateCcw },
            { key: 'ai', label: 'AI の練習問題', icon: Sparkles }
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setParams(key === 'all' ? {} : { tab: key })}
            className={cx(
              'inline-flex h-10 items-center gap-2 border-b-2 px-3 text-[14px] font-bold',
              tab === key
                ? 'border-accent text-text'
                : 'border-transparent text-muted hover:text-text'
            )}
          >
            <Icon size={16} aria-hidden />
            {label}
            {key === 'review' && due > 0 && (
              <span className="rounded-full bg-warning px-1.5 text-[11.5px] text-accent-ink tabular-nums">
                {due}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'all' && <AllQuestions statuses={overview.data?.statuses ?? {}} />}
      {tab === 'review' && <ReviewList />}
      {tab === 'ai' && <AiPracticeList />}
    </Page>
  )
}

function AllQuestions({ statuses }: { statuses: Record<string, QuestionStatus> }) {
  const catalog = useCatalog()
  if (catalog.isPending) return <LoadingState />
  if (catalog.isError) {
    return (
      <ErrorState message={errorMessage(catalog.error)} onRetry={() => void catalog.refetch()} />
    )
  }
  const courses = catalog.data.courses.filter((c) => countQuestions(c) > 0)
  if (courses.length === 0) {
    return <p className="text-[14px] text-muted">公開中の問題はまだありません。</p>
  }
  return (
    <div className="space-y-8">
      {courses.map((course) => (
        <CourseQuestions key={course.id} course={course} statuses={statuses} />
      ))}
    </div>
  )
}

function countQuestions(course: CourseSummary): number {
  return course.levels.reduce((n, l) => n + l.units.reduce((m, u) => m + u.questions.length, 0), 0)
}

function CourseQuestions({
  course,
  statuses
}: {
  course: CourseSummary
  statuses: Record<string, QuestionStatus>
}) {
  const all = course.levels.flatMap((l) => l.units.flatMap((u) => u.questions))
  const solved = all.filter((q) => statuses[q.id] === 'solved').length
  return (
    <section aria-labelledby={`course-${course.id}`}>
      <div className="mb-3 flex items-center gap-3">
        <LanguageMark language={course.id} size={30} />
        <h2 id={`course-${course.id}`} className="text-[18px] font-bold text-text">
          {course.title}
        </h2>
        <span className="text-[13px] text-muted tabular-nums">
          {solved} / {all.length} 問 正解
        </span>
      </div>
      <div className="space-y-4">
        {course.levels.flatMap((level) =>
          level.units
            .filter((u) => u.questions.length > 0)
            .map((unit) => (
              <Card key={unit.id} className="p-4">
                <h3 className="mb-2 text-[13.5px] font-bold text-muted">
                  LEVEL {level.number} ・ {unit.title}
                </h3>
                <ul className="divide-y divide-line">
                  {unit.questions.map((q) => (
                    <QuestionRow key={q.id} q={q} status={statuses[q.id] ?? 'not_attempted'} />
                  ))}
                </ul>
              </Card>
            ))
        )}
      </div>
    </section>
  )
}

export function QuestionRow({ q, status }: { q: QuestionSummary; status: QuestionStatus }) {
  return (
    <li>
      <Link
        to={`/exercises/${q.id}`}
        className="group flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-raised"
      >
        <QuestionStatusIcon status={status} />
        <span className="min-w-0 flex-1 truncate text-[14.5px] text-text group-hover:text-accent">
          {q.title}
        </span>
        <Tag>{QUESTION_TYPE_LABEL[q.type]}</Tag>
        <span className="w-14 text-right text-[12.5px] text-faint tabular-nums">
          約 {q.estimatedMinutes} 分
        </span>
      </Link>
    </li>
  )
}

function ReviewList() {
  const queue = useReviewQueue()
  if (queue.isPending) return <LoadingState />
  if (queue.isError) {
    return <ErrorState message={errorMessage(queue.error)} onRetry={() => void queue.refetch()} />
  }
  if (queue.data.length === 0) {
    return (
      <Card className="p-6 text-center">
        <p className="font-bold text-text">復習する問題はありません</p>
        <p className="mt-1 text-[13.5px] text-muted">
          間違えた問題はここに追加され、1 日後・3 日後・7 日後・14 日後と間隔をあけて出題されます。
        </p>
      </Card>
    )
  }
  const due = queue.data.filter((r) => r.due)
  const later = queue.data.filter((r) => !r.due)
  return (
    <div className="space-y-6">
      <ReviewSection title="今日の復習" items={due} empty="今日復習する問題はありません。" />
      {later.length > 0 && <ReviewSection title="これからの復習" items={later} />}
    </div>
  )
}

function ReviewSection({
  title,
  items,
  empty
}: {
  title: string
  items: ReviewItem[]
  empty?: string
}) {
  return (
    <section>
      <h2 className="mb-2 text-[15px] font-bold text-text">
        {title}
        <span className="ml-2 text-[13px] font-normal text-muted tabular-nums">
          {items.length} 問
        </span>
      </h2>
      {items.length === 0 ? (
        <p className="text-[13.5px] text-muted">{empty}</p>
      ) : (
        <Card className="p-2">
          <ul className="divide-y divide-line">
            {items.map((r) => (
              <li key={r.question.id}>
                <Link
                  to={`/exercises/${r.question.id}`}
                  className="group flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-raised"
                >
                  <span
                    className="h-6 w-1 shrink-0 rounded-full"
                    style={{ background: LANGUAGE_META[r.question.language].color }}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14.5px] text-text group-hover:text-accent">
                      {r.question.title}
                    </div>
                    <div className="text-[12px] text-muted">
                      {r.question.courseTitle} ・ {r.question.unitTitle} ・ 間違えた回数{' '}
                      {r.wrongCount}
                    </div>
                  </div>
                  <Tag>{QUESTION_TYPE_LABEL[r.question.type]}</Tag>
                  <span
                    className={cx(
                      'inline-flex w-28 items-center justify-end gap-1 text-[12.5px] tabular-nums',
                      r.due ? 'font-bold text-warning' : 'text-faint'
                    )}
                  >
                    <CalendarClock size={13} aria-hidden />
                    {r.due ? '今日' : r.review.nextReviewOn}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  )
}

function AiPracticeList() {
  const list = useAiQuestions()
  if (list.isPending) return <LoadingState />
  if (list.isError) {
    return <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
  }
  if (list.data.length === 0) {
    return (
      <Card className="p-6 text-center">
        <p className="font-bold text-text">AI が作った練習問題はまだありません</p>
        <p className="mt-1 text-[13.5px] text-muted">
          Python・Java のコードを書く問題の画面で「似た問題を作る」を押すと、AI
          が練習問題を作ります。
        </p>
      </Card>
    )
  }
  return (
    <Card className="p-2">
      <ul className="divide-y divide-line" data-testid="ai-practice-list">
        {list.data.map((q) => (
          <li key={q.id}>
            <Link
              to={`/exercises/ai/${q.id}`}
              className="group flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-raised"
            >
              <span
                className="h-6 w-1 shrink-0 rounded-full"
                style={{ background: LANGUAGE_META[q.language].color }}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14.5px] text-text group-hover:text-accent">
                  {q.title}
                </div>
                <div className="text-[12px] text-muted">
                  {q.sourceTitle ? `元の問題：${q.sourceTitle} ・ ` : ''}採点 {q.attempts} 回
                </div>
              </div>
              {q.solvedAt ? <Tag tone="accent">正解済み</Tag> : <Tag>挑戦中</Tag>}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}
