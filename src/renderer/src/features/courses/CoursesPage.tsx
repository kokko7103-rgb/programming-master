import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { Page } from '../../app/Page'
import {
  Card,
  ErrorState,
  LanguageMark,
  LoadingState,
  PageHeader,
  ProgressBar
} from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import { useCatalog, useOverview } from '../../lib/queries'

export function CoursesPage() {
  const catalog = useCatalog()
  const overview = useOverview()

  return (
    <Page>
      <PageHeader
        title="学習コース"
        description="学びたい言語を選びましょう。各コースは LEVEL 1（入門）から LEVEL 5（発展）までの 5 段階です。"
      />
      {catalog.isPending ? (
        <LoadingState />
      ) : catalog.isError ? (
        <ErrorState message={errorMessage(catalog.error)} onRetry={() => void catalog.refetch()} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {catalog.data.courses.map((course) => {
            const units = course.levels.flatMap((l) => l.units)
            const lessons = units.flatMap((u) => u.lessons)
            const publishedUnits = units.filter((u) => u.lessons.length > 0).length
            const progress = overview.data?.languages.find((l) => l.language === course.id)
            const m = LANGUAGE_META[course.id]
            return (
              <Link key={course.id} to={`/courses/${course.id}`} className="group block">
                <Card className="flex h-full flex-col overflow-hidden transition group-hover:border-line-strong group-hover:bg-card-hover">
                  <div className="h-1.5" style={{ background: m.color }} aria-hidden />
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-center gap-3">
                      <LanguageMark language={course.id} size={44} />
                      <div>
                        <h2 className="text-[19px] font-bold text-text">{course.title}</h2>
                        <p className="text-[13px] text-muted">{course.tagline}</p>
                      </div>
                    </div>
                    <p className="mt-4 flex-1 text-[14px] leading-relaxed">{course.description}</p>
                    <dl className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-raised px-3 py-2.5 text-center">
                      <div>
                        <dt className="text-[11.5px] text-muted">レベル</dt>
                        <dd className="font-bold text-text tabular-nums">{course.levels.length}</dd>
                      </div>
                      <div>
                        <dt className="text-[11.5px] text-muted">学習項目</dt>
                        <dd className="font-bold text-text tabular-nums">{units.length}</dd>
                      </div>
                      <div>
                        <dt className="text-[11.5px] text-muted">公開中</dt>
                        <dd className="font-bold text-text tabular-nums">
                          {lessons.length} レッスン
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-[12px] text-faint">
                      {units.length} 項目中 {publishedUnits}{' '}
                      項目の教材を公開中。残りは順次追加します。
                    </p>
                    <div className="mt-4">
                      <div className="mb-1.5 flex justify-between text-[13px]">
                        <span className="text-muted">進捗</span>
                        <span className="text-text tabular-nums">
                          {progress?.completed ?? 0} / {lessons.length}
                        </span>
                      </div>
                      <ProgressBar
                        value={progress?.completed ?? 0}
                        max={lessons.length}
                        color={m.color}
                        label={`${course.title} の進捗`}
                      />
                    </div>
                    <span className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-bold text-accent">
                      コースを開く{' '}
                      <ArrowRight
                        size={16}
                        className="transition group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    </span>
                  </div>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </Page>
  )
}
