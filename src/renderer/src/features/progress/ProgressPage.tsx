import {
  BookOpen,
  Circle,
  CircleCheck,
  CircleDot,
  ListChecks,
  RotateCcw,
  TriangleAlert
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Page } from '../../app/Page'
import { AchievementIcon } from '../../components/achievement-icon'
import { ChartFrame, ColumnChart, DataTable, type ColumnDatum } from '../../components/charts'
import {
  Button,
  ButtonLink,
  Card,
  CardTitle,
  cx,
  ErrorState,
  LanguageMark,
  LoadingState,
  PageHeader,
  ProgressBar
} from '../../components/ui'
import { errorMessage } from '../../lib/api'
import {
  formatMonthDay,
  formatPercent,
  formatTime,
  LANGUAGE_META,
  parseLocalDate
} from '../../lib/format'
import { useHistory, useProgressReport } from '../../lib/queries'
import { AiAdviceCard } from '../ai/AiAdviceCard'
import { WEAK_RULES } from '@shared/gamification'
import { formatDuration } from '@shared/learning-date'
import type {
  ConceptStat,
  HistoryDay,
  HistoryItem,
  Language,
  ProgressReport,
  UserProfile
} from '@shared/types'

/** 学習時間のグラフに出す日数 */
const CHART_DAYS = 30

export function ProgressPage({ profile }: { profile: UserProfile }) {
  const report = useProgressReport()
  return (
    <Page>
      <PageHeader
        title="学習進捗"
        description="学習時間・正答率・苦手分野をまとめて確認できます。"
      />
      {report.isPending ? (
        <LoadingState />
      ) : report.isError ? (
        <ErrorState message={errorMessage(report.error)} onRetry={() => void report.refetch()} />
      ) : (
        <Report report={report.data} profile={profile} />
      )}
    </Page>
  )
}

function Report({ report, profile }: { report: ProgressReport; profile: UserProfile }) {
  const t = report.totals
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatTile
          label="累計学習時間"
          value={formatDuration(t.activeSeconds)}
          sub={`学習した日 ${t.studyDays} 日`}
        />
        <StatTile
          label="正答率"
          value={formatPercent(t.accuracyPercent)}
          sub={
            t.attempts === 0
              ? 'まだ採点した問題がありません'
              : `${t.correct} / ${t.attempts} 回正解`
          }
        />
        <StatTile
          label="正解した問題"
          value={`${t.questionsSolved} / ${t.questionsTotal}`}
          sub={`1 回目で正解 ${t.firstTry} 問`}
        />
        <StatTile
          label="完了したレッスン"
          value={`${t.lessonsCompleted} / ${t.lessonsAvailable}`}
          sub={`実績 ${t.achievementsUnlocked} / ${t.achievementsTotal}`}
        />
      </div>

      <AiAdviceCard />

      <StudyTimeChart report={report} goalMinutes={profile.settings.dailyGoalMinutes} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <ConceptList concepts={report.concepts} />
        <div className="space-y-5">
          <WeakAreas weak={report.weak} />
          <LanguageList report={report} />
        </div>
      </div>

      <HistoryTimeline />
    </div>
  )
}

function StatTile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-1 text-[24px] leading-tight font-bold text-text">{value}</div>
      <div className="mt-1 text-[12.5px] text-muted">{sub}</div>
    </Card>
  )
}

// ---------- 学習時間のグラフ ----------

function StudyTimeChart({ report, goalMinutes }: { report: ProgressReport; goalMinutes: number }) {
  const days = report.daily.slice(-CHART_DAYS)
  const total = days.reduce((s, d) => s + d.activeSeconds, 0)
  const studied = days.filter((d) => d.activeSeconds >= 60).length
  const data: ColumnDatum[] = days.map((d, i) => {
    const minutes = Math.floor(d.activeSeconds / 60)
    const isToday = d.date === report.today
    const date = parseLocalDate(d.date)
    // 横軸は 1 週間ごと（日曜）と今日だけ書く
    const axisLabel = isToday
      ? '今日'
      : date.getDay() === 0 && i < days.length - 3
        ? `${date.getMonth() + 1}/${date.getDate()}`
        : ''
    return {
      key: d.date,
      value: minutes,
      axisLabel,
      emphasize: isToday,
      ariaLabel: `${formatMonthDay(d.date)} ${minutes}分、レッスン完了 ${d.lessonsCompleted}、正解 ${d.questionsSolved} 問、${d.xp} XP`,
      tooltip: {
        title: isToday ? `${formatMonthDay(d.date)}・今日` : formatMonthDay(d.date),
        rows: [
          { label: '分', value: String(minutes) },
          { label: 'レッスン完了', value: String(d.lessonsCompleted) },
          { label: '正解した問題', value: String(d.questionsSolved) },
          { label: '経験値', value: `${d.xp} XP` }
        ]
      }
    }
  })

  return (
    <ChartFrame
      title="学習時間（直近 30 日）"
      subtitle={`合計 ${formatDuration(total)}・1 分以上学習した日 ${studied} 日。棒にマウスを乗せると、その日の記録が見られます。`}
      table={
        <DataTable
          caption="直近 30 日の学習時間"
          columns={[
            { label: '日付' },
            { label: '学習時間（分）', align: 'right' },
            { label: 'レッスン完了', align: 'right' },
            { label: '正解した問題', align: 'right' },
            { label: '経験値（XP）', align: 'right' }
          ]}
          rows={[...days]
            .reverse()
            .map((d) => [
              formatMonthDay(d.date),
              Math.floor(d.activeSeconds / 60),
              d.lessonsCompleted,
              d.questionsSolved,
              d.xp
            ])}
        />
      }
    >
      <ColumnChart
        data={data}
        label="直近 30 日の学習時間（分）"
        reference={{ value: goalMinutes, label: `目標 ${goalMinutes} 分` }}
      />
    </ChartFrame>
  )
}

// ---------- 概念ごとの正答率 ----------

const CONCEPT_STATUS: Record<
  ConceptStat['status'],
  { label: string; icon: ReactNode; className: string }
> = {
  good: {
    label: '得意',
    icon: <CircleCheck size={13} aria-hidden />,
    className: 'bg-success-soft text-success'
  },
  weak: {
    label: '苦手',
    icon: <TriangleAlert size={13} aria-hidden />,
    className: 'bg-warning-soft text-warning'
  },
  learning: {
    label: '学習中',
    icon: <CircleDot size={13} aria-hidden />,
    className: 'bg-raised text-body'
  },
  untried: {
    label: '未挑戦',
    icon: <Circle size={13} aria-hidden />,
    className: 'bg-raised text-muted'
  }
}

function ConceptStatusPill({ status }: { status: ConceptStat['status'] }) {
  const s = CONCEPT_STATUS[status]
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-bold whitespace-nowrap',
        s.className
      )}
    >
      {s.icon}
      {s.label}
    </span>
  )
}

function ConceptList({ concepts }: { concepts: ConceptStat[] }) {
  const languages = [...new Set(concepts.map((c) => c.language))]
  return (
    <Card className="p-5">
      <CardTitle>概念ごとの正答率</CardTitle>
      <p className="mt-1 text-[12.5px] text-muted">
        その概念を使う問題の、採点した回数に対する正解の割合です。{WEAK_RULES.minAttempts}{' '}
        回以上採点すると、得意（{WEAK_RULES.goodFromPercent}% 以上）・苦手を判定します。
      </p>
      <div className="mt-4 space-y-5">
        {languages.map((lang) => (
          <section key={lang} aria-label={`${LANGUAGE_META[lang].label} の概念`}>
            <div className="mb-2 flex items-center gap-2">
              <LanguageMark language={lang} size={22} />
              <h3 className="text-[13px] font-bold text-text">{LANGUAGE_META[lang].label}</h3>
            </div>
            <ul className="divide-y divide-line">
              {concepts
                .filter((c) => c.language === lang)
                .map((c) => (
                  <li
                    key={c.id}
                    className="grid grid-cols-[minmax(0,1fr)_110px_44px_68px] items-center gap-3 py-2"
                    data-testid={`concept-${c.id}`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[14px] text-text">{c.label}</div>
                      <div className="truncate text-[12px] text-muted">
                        正解した問題 {c.questionsSolved} / {c.questionsTotal}
                        {c.attempts > 0 && `・採点 ${c.attempts} 回`}
                      </div>
                    </div>
                    <div
                      className="h-2 overflow-hidden rounded-full"
                      style={{ background: 'var(--accent-soft)' }}
                      role="img"
                      aria-label={`正答率 ${formatPercent(c.accuracyPercent)}`}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${c.accuracyPercent ?? 0}%`, background: 'var(--accent)' }}
                      />
                    </div>
                    <span className="text-right text-[13px] text-text tabular-nums">
                      {formatPercent(c.accuracyPercent)}
                    </span>
                    <span className="justify-self-end">
                      <ConceptStatusPill status={c.status} />
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </Card>
  )
}

// ---------- 苦手分野 ----------

export function weakReason(c: ConceptStat): string {
  const parts = [`正答率 ${formatPercent(c.accuracyPercent)}（${c.correct} / ${c.attempts} 回）`]
  if (c.recentWrong >= WEAK_RULES.recentWrongAtLeast) {
    parts.push(`直近 ${WEAK_RULES.recentDays} 日に ${c.recentWrong} 回まちがえ`)
  }
  return parts.join('・')
}

function WeakAreas({ weak }: { weak: ConceptStat[] }) {
  return (
    <Card className="p-5">
      <CardTitle>苦手分野</CardTitle>
      {weak.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-muted">
          今のところ苦手分野はありません。{WEAK_RULES.minAttempts}{' '}
          回以上採点した概念のうち、正答率が {WEAK_RULES.weakBelowPercent}% 未満、または直近{' '}
          {WEAK_RULES.recentDays} 日に {WEAK_RULES.recentWrongAtLeast}{' '}
          回以上まちがえた概念をここに表示します。
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {weak.map((c) => (
            <li key={c.id} className="rounded-lg border border-line p-3">
              <div className="flex items-center gap-2">
                <TriangleAlert size={15} className="shrink-0 text-warning" aria-hidden />
                <span className="font-bold text-text">{c.label}</span>
                <span className="text-[12px] text-muted">{LANGUAGE_META[c.language].label}</span>
              </div>
              <p className="mt-0.5 text-[12.5px] text-muted">{weakReason(c)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {c.lesson && (
                  <ButtonLink
                    to={`/lessons/${c.lesson.id}`}
                    variant="secondary"
                    className="h-8 px-3 text-[13px]"
                  >
                    <BookOpen size={14} aria-hidden /> レッスン「{c.lesson.title}」を復習
                  </ButtonLink>
                )}
                <ButtonLink
                  to="/exercises?tab=review"
                  variant="ghost"
                  className="h-8 px-3 text-[13px]"
                >
                  <ListChecks size={14} aria-hidden /> 復習する問題を見る
                </ButtonLink>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ---------- 言語ごと ----------

function LanguageList({ report }: { report: ProgressReport }) {
  return (
    <Card className="p-5">
      <CardTitle>言語ごとの学習</CardTitle>
      <ul className="mt-3 space-y-4">
        {report.languages.map((l) => (
          <li key={l.language}>
            <div className="flex items-center gap-2.5">
              <LanguageMark language={l.language} size={28} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold text-text">{l.title}</span>
                  <span className="text-[12.5px] text-muted tabular-nums">
                    {formatDuration(l.activeSeconds)}
                  </span>
                </div>
                <div className="mt-1">
                  <ProgressBar
                    value={l.lessonsCompleted}
                    max={l.lessonsAvailable}
                    color={LANGUAGE_META[l.language].color}
                    label={`${l.title} のレッスンの進捗`}
                  />
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-[12px] text-muted tabular-nums">
                  <span>
                    レッスン {l.lessonsCompleted} / {l.lessonsAvailable}
                  </span>
                  <span>
                    問題 {l.questionsSolved} / {l.questionsTotal}
                  </span>
                  <span>
                    正答率{' '}
                    {formatPercent(
                      l.attempts === 0 ? null : Math.round((l.correct / l.attempts) * 100)
                    )}
                  </span>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[12px] text-faint">
        言語ごとの学習時間は、レッスン・問題・コードの実行画面を開いていた時間です。
      </p>
    </Card>
  )
}

// ---------- 学習履歴 ----------

const HISTORY_INITIAL_DAYS = 7

function HistoryTimeline() {
  const history = useHistory()
  const [showAll, setShowAll] = useState(false)
  return (
    <Card className="p-5" as="section">
      <CardTitle>学習履歴（直近 30 日）</CardTitle>
      {history.isPending ? (
        <LoadingState />
      ) : history.isError ? (
        <p className="mt-3 text-[13.5px] text-danger">{errorMessage(history.error)}</p>
      ) : history.data.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-muted">
          まだ学習の記録がありません。レッスンを完了したり問題を解いたりすると、ここに記録されます。
        </p>
      ) : (
        <>
          <ol className="mt-4 space-y-5">
            {(showAll ? history.data : history.data.slice(0, HISTORY_INITIAL_DAYS)).map((d) => (
              <HistoryDayView key={d.date} day={d} />
            ))}
          </ol>
          {!showAll && history.data.length > HISTORY_INITIAL_DAYS && (
            <Button variant="ghost" className="mt-3" onClick={() => setShowAll(true)}>
              さらに {history.data.length - HISTORY_INITIAL_DAYS} 日分を表示
            </Button>
          )}
        </>
      )}
    </Card>
  )
}

function HistoryDayView({ day }: { day: HistoryDay }) {
  return (
    <li>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line pb-1.5">
        <h3 className="text-[14px] font-bold text-text">{formatMonthDay(day.date)}</h3>
        <span className="text-[12.5px] text-muted tabular-nums">
          {day.activeSeconds > 0 ? formatDuration(day.activeSeconds) : '学習時間の記録なし'}
          {` ・ ${day.xp} XP`}
          {day.missionsTotal > 0 &&
            ` ・ ミッション ${day.missionsCompleted} / ${day.missionsTotal}`}
        </span>
      </div>
      {day.items.length === 0 ? (
        <p className="mt-2 text-[13px] text-faint">レッスンや問題の記録はありません。</p>
      ) : (
        <ul className="mt-1.5 space-y-0.5">
          {day.items.map((item) => (
            <HistoryItemView key={`${item.kind}-${itemKey(item)}`} item={item} />
          ))}
        </ul>
      )}
    </li>
  )
}

function itemKey(item: HistoryItem): string {
  if (item.kind === 'lesson') return item.lessonId
  if (item.kind === 'question') return item.questionId
  return item.id
}

function HistoryItemView({ item }: { item: HistoryItem }) {
  let icon: ReactNode
  let text: ReactNode
  let to: string | null = null
  let lang: Language | null = null
  switch (item.kind) {
    case 'lesson':
      icon = <CircleCheck size={15} className="text-success" aria-hidden />
      text = <>レッスン「{item.title}」を完了</>
      to = `/lessons/${item.lessonId}`
      lang = item.courseId
      break
    case 'question':
      icon = item.solved ? (
        <CircleCheck size={15} className="text-success" aria-hidden />
      ) : (
        <RotateCcw size={15} className="text-warning" aria-hidden />
      )
      text = (
        <>
          問題「{item.title}」
          {item.firstSolve ? 'に初めて正解' : item.solved ? 'に正解' : 'に挑戦（まだ不正解）'}
          <span className="ml-1.5 text-[12px] text-faint">採点 {item.attempts} 回</span>
        </>
      )
      to = `/exercises/${item.questionId}`
      lang = item.courseId
      break
    case 'achievement':
      icon = <AchievementIcon name={item.icon} size={15} className="text-accent" />
      text = <>実績「{item.title}」を獲得</>
      to = '/achievements'
      break
  }
  const content = (
    <>
      <span className="flex w-5 shrink-0 justify-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {lang && <span className="text-[12px] text-muted">{LANGUAGE_META[lang].label}</span>}
      <span className="w-11 shrink-0 text-right text-[12px] text-faint tabular-nums">
        {formatTime(item.at)}
      </span>
    </>
  )
  return (
    <li>
      {to ? (
        <Link
          to={to}
          className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[13.5px] text-body hover:bg-raised hover:text-text"
        >
          {content}
        </Link>
      ) : (
        <div className="flex items-center gap-2 px-1.5 py-1 text-[13.5px]">{content}</div>
      )}
    </li>
  )
}
