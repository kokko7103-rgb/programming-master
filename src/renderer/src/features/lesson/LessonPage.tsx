import { ArrowLeft, ArrowRight, Check, ChevronRight, CircleCheck, Clock, Undo2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router'
import { Page } from '../../app/Page'
import {
  Button,
  Card,
  ErrorState,
  LanguageMark,
  LoadingState,
  PlannedNotice,
  StatusPill
} from '../../components/ui'
import { useStudyLanguage } from '../../lib/activity'
import { ApiError, errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import {
  useLesson,
  useLessonProgress,
  useMarkLessonViewed,
  useSetLessonCompleted
} from '../../lib/queries'
import { NotFoundPage } from '../../app/NotFoundPage'
import { useCodeCopy } from './useCodeCopy'
import { TermPopover, useTermPopover } from './TermPopover'
import { FEATURES } from '@shared/feature-flags'
import type { LessonDetail } from '@shared/types'

export function LessonPage() {
  const { lessonId = '' } = useParams()
  const lesson = useLesson(lessonId)

  if (lesson.isPending) return <LoadingState />
  if (lesson.isError) {
    if (
      lesson.error instanceof ApiError &&
      (lesson.error.code === 'NOT_FOUND' || lesson.error.code === 'INVALID_INPUT')
    ) {
      return <NotFoundPage />
    }
    return (
      <Page>
        <ErrorState message={errorMessage(lesson.error)} onRetry={() => void lesson.refetch()} />
      </Page>
    )
  }
  return <Lesson key={lesson.data.id} lesson={lesson.data} />
}

function Lesson({ lesson }: { lesson: LessonDetail }) {
  const { location: loc } = lesson
  const meta = LANGUAGE_META[loc.courseId]
  const progress = useLessonProgress(lesson.id)
  const markViewed = useMarkLessonViewed()
  const setCompleted = useSetLessonCompleted()
  const articleRef = useRef<HTMLElement>(null)
  const popover = useTermPopover(articleRef, lesson.glossary)
  useCodeCopy(articleRef)
  useStudyLanguage(loc.courseId)

  const { mutate: markViewedMutate } = markViewed
  useEffect(() => {
    document.getElementById('main')?.scrollTo({ top: 0 })
    markViewedMutate(lesson.id)
  }, [lesson.id, markViewedMutate])

  const status = progress.data?.status ?? 'not_started'
  const completed = status === 'completed'
  const toc = [
    { id: 'objectives', title: '学習目標' },
    ...lesson.sections.map((s) => ({ id: `sec-${s.key}`, title: s.title })),
    { id: 'practice', title: '実践問題' },
    { id: 'check', title: '理解度チェック' }
  ]

  return (
    <Page wide>
      <nav
        aria-label="パンくずリスト"
        className="mb-4 flex flex-wrap items-center gap-1 text-[13px] text-muted"
      >
        <Link to="/courses" className="hover:text-text">
          学習コース
        </Link>
        <ChevronRight size={14} aria-hidden />
        <Link to={`/courses/${loc.courseId}`} className="hover:text-text">
          {loc.courseTitle}
        </Link>
        <ChevronRight size={14} aria-hidden />
        <Link to={`/courses/${loc.courseId}?level=${loc.levelNumber}`} className="hover:text-text">
          LEVEL {loc.levelNumber} {loc.levelTitle}
        </Link>
        <ChevronRight size={14} aria-hidden />
        <span className="text-body">{loc.unitTitle}</span>
      </nav>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_240px]">
        <article ref={articleRef} className="min-w-0 max-w-[780px]">
          <header className="mb-6">
            <div
              className="flex items-center gap-2 text-[13px] font-bold"
              style={{ color: meta.color }}
            >
              <LanguageMark language={loc.courseId} size={22} />
              {loc.unitTitle} ・ レッスン {loc.position} / {loc.unitLessonCount}
            </div>
            <h1 className="mt-2 text-[30px] leading-tight font-bold tracking-[-0.01em] text-text">
              {lesson.title}
            </h1>
            <p className="mt-1 text-[16px] text-body">テーマ：{lesson.theme}</p>
            <div className="mt-3 flex items-center gap-3 text-[13px] text-muted">
              <span className="inline-flex items-center gap-1">
                <Clock size={14} aria-hidden /> 約 {lesson.estimatedMinutes} 分
              </span>
              <StatusPill status={status} />
            </div>
          </header>

          <Card className="mb-8 p-5" as="div">
            <h2 id="objectives" className="scroll-mt-6 font-bold text-text">
              このレッスンの学習目標
            </h2>
            <ul className="mt-2.5 space-y-1.5">
              {lesson.objectives.map((o) => (
                <li key={o} className="flex gap-2 text-[15px]">
                  <Check size={18} className="mt-0.5 shrink-0 text-success" aria-hidden />
                  {o}
                </li>
              ))}
            </ul>
          </Card>

          {lesson.sections.map((s) => (
            <section key={s.key} aria-labelledby={`sec-${s.key}`} className="mb-10">
              <h2
                id={`sec-${s.key}`}
                className="mb-4 scroll-mt-6 border-b border-line pb-2 text-[20px] font-bold text-text"
              >
                {s.title}
              </h2>
              {/* 教材はビルド時に検証済みの同梱データ（生 HTML は禁止）なので、そのまま表示する */}
              <div className="lesson-prose" dangerouslySetInnerHTML={{ __html: s.html }} />
            </section>
          ))}

          <section aria-labelledby="practice" className="mb-6">
            <h2 id="practice" className="mb-3 scroll-mt-6 text-[20px] font-bold text-text">
              実践問題
            </h2>
            <PlannedNotice
              phase={FEATURES.codeEditor.phase}
              title="コードを書いて実行する問題は準備中です"
              items={FEATURES.codeEditor.plannedSummary}
            />
          </section>
          <section aria-labelledby="check" className="mb-10">
            <h2 id="check" className="mb-3 scroll-mt-6 text-[20px] font-bold text-text">
              理解度チェック
            </h2>
            <PlannedNotice
              phase={FEATURES.exercises.phase}
              title="選択式・穴埋めのチェック問題は準備中です"
              items={[]}
            />
          </section>

          <Card className="mb-6 p-5" as="div">
            {completed ? (
              <div className="flex flex-wrap items-center gap-3">
                <CircleCheck size={22} className="text-success" aria-hidden />
                <div className="flex-1">
                  <div className="font-bold text-text">このレッスンを完了しました</div>
                  <div className="text-[13px] text-muted">
                    {lesson.next
                      ? `次は「${lesson.next.title}」です。`
                      : 'このコースの公開中のレッスンはここまでです。'}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  onClick={() => setCompleted.mutate({ id: lesson.id, completed: false })}
                  disabled={setCompleted.isPending}
                >
                  <Undo2 size={16} aria-hidden /> 未完了に戻す
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex-1">
                  <div className="font-bold text-text">読み終わったら完了にしましょう</div>
                  <div className="text-[13px] text-muted">
                    学習目標を確認して、説明できるようになったら完了です。
                  </div>
                </div>
                <Button
                  variant="success"
                  onClick={() => setCompleted.mutate({ id: lesson.id, completed: true })}
                  disabled={setCompleted.isPending}
                >
                  <Check size={17} aria-hidden /> このレッスンを完了にする
                </Button>
              </div>
            )}
            {setCompleted.isError && (
              <p role="alert" className="mt-3 text-[13.5px] text-danger">
                {errorMessage(setCompleted.error)}
              </p>
            )}
          </Card>

          <nav aria-label="前後のレッスン" className="grid grid-cols-2 gap-4">
            {lesson.prev ? (
              <Link
                to={`/lessons/${lesson.prev.id}`}
                className="group rounded-xl border border-line p-4 transition hover:border-line-strong hover:bg-card"
              >
                <div className="flex items-center gap-1 text-[12.5px] text-muted">
                  <ArrowLeft size={14} aria-hidden /> 前のレッスン
                </div>
                <div className="mt-0.5 truncate font-bold text-text group-hover:text-accent">
                  {lesson.prev.title}
                </div>
              </Link>
            ) : (
              <span />
            )}
            {lesson.next ? (
              <Link
                to={`/lessons/${lesson.next.id}`}
                className="group rounded-xl border p-4 text-right transition hover:bg-card"
                style={{ borderColor: completed ? meta.color : 'var(--border)' }}
              >
                <div className="flex items-center justify-end gap-1 text-[12.5px] text-muted">
                  次のレッスン <ArrowRight size={14} aria-hidden />
                </div>
                <div className="mt-0.5 truncate font-bold text-text group-hover:text-accent">
                  {lesson.next.title}
                </div>
              </Link>
            ) : (
              <Link
                to={`/courses/${loc.courseId}`}
                className="rounded-xl border border-line p-4 text-right transition hover:border-line-strong hover:bg-card"
              >
                <div className="text-[12.5px] text-muted">コースの一覧へ</div>
                <div className="mt-0.5 font-bold text-text">{loc.courseTitle} のコースに戻る</div>
              </Link>
            )}
          </nav>
        </article>

        <aside className="hidden xl:block">
          <div className="sticky top-8 space-y-6">
            <nav aria-label="このページの目次">
              <h2 className="mb-2 text-[12.5px] font-bold text-muted">目次</h2>
              <ul className="space-y-0.5 border-l border-line">
                {toc.map((t) => (
                  <li key={t.id}>
                    <a
                      href={`#${t.id}`}
                      onClick={(e) => {
                        e.preventDefault() // HashRouter と衝突しないよう、スクロールだけ行う
                        document
                          .getElementById(t.id)
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }}
                      className="-ml-px block border-l-2 border-transparent py-1 pl-3 text-[13.5px] text-muted hover:border-line-strong hover:text-text"
                    >
                      {t.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            {lesson.glossary.length > 0 && (
              <section>
                <h2 className="mb-2 text-[12.5px] font-bold text-muted">このレッスンの用語</h2>
                <dl className="space-y-2.5">
                  {lesson.glossary.map((g) => (
                    <div key={g.term}>
                      <dt className="text-[13.5px] font-bold text-text">
                        {g.term}
                        {g.reading && (
                          <span className="ml-1.5 text-[12px] font-normal text-faint">
                            {g.reading}
                          </span>
                        )}
                      </dt>
                      <dd className="text-[12.5px] leading-relaxed text-muted">{g.description}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
        </aside>
      </div>
      <TermPopover state={popover.state} onClose={popover.close} />
    </Page>
  )
}
