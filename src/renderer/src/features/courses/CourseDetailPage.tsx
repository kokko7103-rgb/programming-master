import { ChevronRight, Clock } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { NotFoundPage } from '../../app/NotFoundPage'
import { Page } from '../../app/Page'
import {
  Card,
  cx,
  ErrorState,
  LanguageMark,
  LoadingState,
  StatusIcon,
  Tag
} from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import { useCatalog, useOverview } from '../../lib/queries'
import type { CourseSummary, LessonStatus } from '@shared/types'

export function CourseDetailPage() {
  const { courseId } = useParams()
  const catalog = useCatalog()
  const overview = useOverview()

  if (catalog.isPending) return <LoadingState />
  if (catalog.isError) {
    return (
      <Page>
        <ErrorState message={errorMessage(catalog.error)} onRetry={() => void catalog.refetch()} />
      </Page>
    )
  }
  const course = catalog.data.courses.find((c) => c.id === courseId)
  if (!course) return <NotFoundPage />
  return <CourseDetail course={course} statuses={overview.data?.statuses ?? {}} />
}

/** 最初に開くレベル：まだ完了していない公開済みレッスンがある最初のレベル */
function defaultLevel(course: CourseSummary, statuses: Record<string, LessonStatus>): number {
  for (const level of course.levels) {
    if (level.units.some((u) => u.lessons.some((l) => statuses[l.id] !== 'completed')))
      return level.number
  }
  return 1
}

function CourseDetail({
  course,
  statuses
}: {
  course: CourseSummary
  statuses: Record<string, LessonStatus>
}) {
  const [params, setParams] = useSearchParams()
  const selected = Number(params.get('level')) || defaultLevel(course, statuses)
  const level = course.levels.find((l) => l.number === selected) ?? course.levels[0]!
  const m = LANGUAGE_META[course.id]

  return (
    <Page>
      <nav
        aria-label="パンくずリスト"
        className="mb-4 flex items-center gap-1 text-[13px] text-muted"
      >
        <Link to="/courses" className="hover:text-text">
          学習コース
        </Link>
        <ChevronRight size={14} aria-hidden />
        <span className="text-body">{course.title}</span>
      </nav>

      <header className="mb-6 flex items-center gap-4">
        <LanguageMark language={course.id} size={52} />
        <div className="min-w-0">
          <h1 className="text-[26px] leading-tight font-bold text-text">{course.title}</h1>
          <p className="text-[14px] text-muted">{course.tagline}</p>
        </div>
      </header>

      {/* レベル選択 */}
      <div role="tablist" aria-label="レベル" className="grid grid-cols-5 gap-2">
        {course.levels.map((l) => {
          const lessons = l.units.flatMap((u) => u.lessons)
          const done = lessons.filter((x) => statuses[x.id] === 'completed').length
          const active = l.number === level.number
          return (
            <button
              key={l.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setParams({ level: String(l.number) }, { replace: true })}
              className={cx(
                'rounded-xl border px-3 py-2.5 text-left transition',
                active
                  ? 'border-transparent bg-card shadow-[var(--shadow)]'
                  : 'border-line hover:border-line-strong'
              )}
              style={active ? { boxShadow: `inset 0 0 0 2px ${m.color}` } : undefined}
            >
              <div
                className="font-mono text-[12px] font-bold"
                style={{ color: active ? m.color : 'var(--muted)' }}
              >
                LEVEL {l.number}
              </div>
              <div className="font-bold text-text">{l.title}</div>
              <div className="text-[12px] text-muted tabular-nums">
                {lessons.length === 0 ? '教材準備中' : `${done} / ${lessons.length} 完了`}
              </div>
            </button>
          )
        })}
      </div>

      <section role="tabpanel" aria-label={`LEVEL ${level.number} ${level.title}`} className="mt-6">
        <p className="mb-4 text-[14.5px]">
          <span className="font-bold text-text">LEVEL {level.number} の目標：</span>
          {level.summary}
        </p>
        <ol className="space-y-4">
          {level.units.map((unit, i) => {
            const done = unit.lessons.filter((l) => statuses[l.id] === 'completed').length
            return (
              <li key={unit.id}>
                <Card className="overflow-hidden">
                  <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-raised font-mono text-[13px] font-bold text-muted">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-bold text-text">{unit.title}</h2>
                      <p className="text-[13px] text-muted">{unit.summary}</p>
                    </div>
                    {unit.lessons.length === 0 ? (
                      <Tag>教材準備中</Tag>
                    ) : (
                      <span className="text-[13px] text-muted tabular-nums">
                        {done} / {unit.lessons.length} 完了
                        {unit.questions.length > 0 && (
                          <>
                            {' ・ '}
                            <Link to="/exercises" className="hover:text-accent">
                              問題 {unit.questions.length} 問
                            </Link>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  {unit.lessons.length > 0 && (
                    <ul className="divide-y divide-line">
                      {unit.lessons.map((lesson, j) => (
                        <li key={lesson.id}>
                          <Link
                            to={`/lessons/${lesson.id}`}
                            className="flex items-center gap-3 px-5 py-3 transition hover:bg-card-hover"
                          >
                            <StatusIcon status={statuses[lesson.id] ?? 'not_started'} />
                            <span className="w-6 shrink-0 font-mono text-[13px] text-faint">
                              {String(j + 1).padStart(2, '0')}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-[14.5px] font-bold text-text">
                                {lesson.title}
                              </div>
                              <div className="truncate text-[13px] text-muted">{lesson.theme}</div>
                            </div>
                            <span className="flex shrink-0 items-center gap-1 text-[12.5px] text-muted tabular-nums">
                              <Clock size={13} aria-hidden /> 約 {lesson.estimatedMinutes} 分
                            </span>
                            <ChevronRight size={16} className="shrink-0 text-faint" aria-hidden />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </li>
            )
          })}
        </ol>
      </section>
    </Page>
  )
}
