import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CircleCheck,
  Clock,
  Flame,
  ListChecks,
  RotateCcw,
  Target,
  TriangleAlert
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Page } from '../../app/Page'
import {
  ButtonLink,
  Card,
  CardTitle,
  ErrorState,
  LanguageMark,
  LoadingState,
  ProgressBar,
  ProgressRing,
  StatusIcon
} from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { formatRelative, formatToday, LANGUAGE_META } from '../../lib/format'
import {
  useActivitySummary,
  useExerciseOverview,
  useGamification,
  useOverview,
  useProgressReport
} from '../../lib/queries'
import { weakReason } from '../progress/ProgressPage'
import { formatDuration } from '@shared/learning-date'
import type { ActivitySummary, ProgressOverview, UserProfile } from '@shared/types'

export function HomePage({ profile }: { profile: UserProfile }) {
  const overview = useOverview()
  const activity = useActivitySummary()

  return (
    <Page>
      <header className="mb-6">
        <p className="text-[13.5px] text-muted">{formatToday()}</p>
        <h1 className="mt-0.5 text-[26px] leading-tight font-bold text-text">
          こんにちは、{profile.username}さん
        </h1>
      </header>

      {overview.isPending || activity.isPending ? (
        <LoadingState />
      ) : overview.isError || activity.isError ? (
        <ErrorState
          message={errorMessage(overview.error ?? activity.error)}
          onRetry={() => {
            void overview.refetch()
            void activity.refetch()
          }}
        />
      ) : (
        <Dashboard overview={overview.data} activity={activity.data} profile={profile} />
      )}
    </Page>
  )
}

function Dashboard({
  overview,
  activity,
  profile
}: {
  overview: ProgressOverview
  activity: ActivitySummary
  profile: UserProfile
}) {
  const goalSeconds = profile.settings.dailyGoalMinutes * 60
  return (
    <div className="space-y-5">
      <NextUp overview={overview} />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat icon={<Target size={17} aria-hidden />} label="今日の学習時間">
          <div className="text-[22px] font-bold text-text tabular-nums">
            {formatDuration(activity.todayActiveSeconds)}
            <span className="ml-1 text-[13px] font-normal text-muted">
              / 目標 {profile.settings.dailyGoalMinutes} 分
            </span>
          </div>
          <div className="mt-2.5">
            <ProgressBar
              value={Math.min(activity.todayActiveSeconds, goalSeconds)}
              max={goalSeconds}
              color="var(--success)"
              label="今日の目標の達成度"
            />
          </div>
        </Stat>
        <Stat icon={<Flame size={17} aria-hidden />} label="学習継続日数">
          <div className="text-[22px] font-bold text-text tabular-nums">
            {activity.streakDays}
            <span className="ml-1 text-[13px] font-normal text-muted">日連続</span>
          </div>
          <p className="mt-1 text-[12.5px] text-muted">
            1 日 1 分以上の学習・レッスン完了・問題の正解で記録
          </p>
        </Stat>
        <Stat icon={<Clock size={17} aria-hidden />} label="累計学習時間">
          <div className="text-[22px] font-bold text-text tabular-nums">
            {formatDuration(activity.totalActiveSeconds)}
          </div>
          <p className="mt-1 text-[12.5px] text-muted">操作していた時間だけを数えています</p>
        </Stat>
        <Card className="flex items-center gap-4 p-4">
          <ProgressRing percent={overview.overallPercent} label="総合進捗率" />
          <div className="min-w-0">
            <div className="text-[13px] text-muted">総合進捗率</div>
            <div className="text-[14px] text-text tabular-nums">
              {overview.totalCompleted} / {overview.totalAvailable} レッスン
            </div>
            <p className="mt-0.5 text-[12px] text-faint">公開中のレッスンに対する割合</p>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <CardTitle
            action={
              <Link to="/courses" className="text-[13px] text-accent hover:underline">
                すべてのコース
              </Link>
            }
          >
            言語ごとの進捗
          </CardTitle>
          <ul className="mt-4 space-y-4">
            {overview.languages.map((l) => (
              <li key={l.language}>
                <Link to={`/courses/${l.language}`} className="group flex items-center gap-3">
                  <LanguageMark language={l.language} size={34} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-bold text-text group-hover:text-accent">{l.title}</span>
                      <span className="text-[13px] text-muted tabular-nums">
                        {l.completed} / {l.available} レッスン
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <ProgressBar
                        value={l.completed}
                        max={l.available}
                        color={LANGUAGE_META[l.language].color}
                        label={`${l.title} の進捗`}
                      />
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <WeekChart activity={activity} goalMinutes={profile.settings.dailyGoalMinutes} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <CardTitle>最近の学習</CardTitle>
          {overview.recent.length === 0 ? (
            <p className="mt-4 text-[14px] text-muted">
              まだ学習の記録がありません。最初のレッスンを開いてみましょう。
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {overview.recent.map((r) => (
                <li key={r.lessonId}>
                  <Link
                    to={`/lessons/${r.lessonId}`}
                    className="flex items-center gap-3 py-2.5 hover:text-text"
                  >
                    <StatusIcon status={r.status} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] text-text">{r.title}</div>
                      <div className="truncate text-[12.5px] text-muted">
                        {r.courseTitle} ・ {r.unitTitle}
                      </div>
                    </div>
                    <span className="shrink-0 text-[12.5px] text-faint tabular-nums">
                      {formatRelative(r.lastViewedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-5">
          <LevelAndMissions />
          <WeakAreaCard />
          <ExerciseCard />
        </div>
      </div>
    </div>
  )
}

function Stat({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <Card className="p-4">
      <div className="mb-1.5 flex items-center gap-1.5 text-[13px] text-muted">
        {icon}
        {label}
      </div>
      {children}
    </Card>
  )
}

/** 「続きから」と「おすすめ」 */
function NextUp({ overview }: { overview: ProgressOverview }) {
  const { resume, recommended } = overview
  const showResume = resume && resume.status !== 'completed'
  const primary = showResume
    ? {
        id: resume.lessonId,
        courseId: resume.courseId,
        title: resume.title,
        sub: `${resume.courseTitle} ・ ${resume.unitTitle}`,
        label: '続きから',
        cta: '続きを学ぶ'
      }
    : recommended
      ? {
          id: recommended.id,
          courseId: recommended.courseId,
          title: recommended.title,
          sub: recommended.reason,
          label: 'おすすめ',
          cta: 'レッスンを始める'
        }
      : null

  if (!primary) {
    return (
      <Card className="p-6">
        <p className="font-bold text-text">公開中のレッスンをすべて完了しました。</p>
        <p className="mt-1 text-[14px] text-muted">新しい教材は順次追加されます。</p>
      </Card>
    )
  }

  const m = LANGUAGE_META[primary.courseId]
  const secondary = showResume && recommended ? recommended : null
  return (
    <Card className="overflow-hidden">
      <div
        className="flex flex-wrap items-center gap-5 p-5"
        style={{ background: `linear-gradient(90deg, ${m.soft}, transparent 70%)` }}
      >
        <LanguageMark language={primary.courseId} size={52} />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-bold" style={{ color: m.color }}>
            {primary.label}
          </div>
          <div className="truncate text-[20px] leading-snug font-bold text-text">
            {primary.title}
          </div>
          <div className="truncate text-[13.5px] text-muted">{primary.sub}</div>
        </div>
        <ButtonLink to={`/lessons/${primary.id}`}>
          {primary.cta} <ArrowRight size={16} aria-hidden />
        </ButtonLink>
      </div>
      {secondary && (
        <Link
          to={`/lessons/${secondary.id}`}
          className="flex items-center gap-2 border-t border-line px-5 py-2.5 text-[13.5px] text-muted hover:bg-card-hover hover:text-text"
        >
          <span className="font-bold text-body">次のおすすめ:</span>
          <span className="truncate">
            {secondary.title}（{secondary.reason}）
          </span>
          <ArrowRight size={14} className="ml-auto shrink-0" aria-hidden />
        </Link>
      )}
    </Card>
  )
}

/** 直近 7 日の学習時間（HTML の棒グラフ） */
function WeekChart({ activity, goalMinutes }: { activity: ActivitySummary; goalMinutes: number }) {
  const days = activity.lastSevenDays.map((d) => {
    const [y, mo, day] = d.date.split('-').map(Number) as [number, number, number]
    return {
      date: d.date,
      minutes: Math.floor(d.activeSeconds / 60),
      weekday: '日月火水木金土'[new Date(y, mo - 1, day).getDay()]!,
      isToday: d.date === activity.today
    }
  })
  const max = Math.max(goalMinutes, ...days.map((d) => d.minutes))
  const pct = (m: number) => (m / max) * 100
  return (
    <Card className="flex flex-col p-5">
      <CardTitle
        action={<span className="text-[12.5px] text-muted">点線は目標 {goalMinutes} 分</span>}
      >
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays size={16} aria-hidden /> 直近 7 日の学習時間
        </span>
      </CardTitle>
      {/* 棒の上に数値を置くため、上に 20px の余白を取る */}
      <div className="mt-3 flex-1 pt-5">
        <div className="relative h-[130px]">
          <div
            className="absolute inset-x-0 border-t border-dashed border-success"
            style={{ bottom: `${pct(goalMinutes)}%` }}
            aria-hidden
          />
          <div className="absolute inset-0 grid grid-cols-7 gap-2">
            {days.map((d) => (
              <div key={d.date} className="relative h-full" title={`${d.date}: ${d.minutes} 分`}>
                <div
                  className="absolute inset-x-1 bottom-0 mx-auto max-w-9 rounded-t-md"
                  style={{
                    height: `${Math.max(d.minutes > 0 ? 3 : 1.5, pct(d.minutes))}%`,
                    background: d.isToday ? 'var(--accent)' : 'var(--border-strong)'
                  }}
                />
                {d.minutes > 0 && (
                  <span
                    className="absolute inset-x-0 text-center text-[11.5px] text-muted tabular-nums"
                    style={{ bottom: `calc(${pct(d.minutes)}% + 2px)` }}
                  >
                    {d.minutes}分
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-1.5 grid grid-cols-7 gap-2 border-t border-line pt-1.5 text-center text-[12px]">
          {days.map((d) => (
            <span key={d.date} className={d.isToday ? 'font-bold text-text' : 'text-muted'}>
              {d.isToday ? '今日' : d.weekday}
            </span>
          ))}
        </div>
      </div>
      <p className="sr-only">{days.map((d) => `${d.date} ${d.minutes}分`).join('、')}</p>
    </Card>
  )
}

/** 問題演習の進み具合と、今日の復習 */
function ExerciseCard() {
  const ex = useExerciseOverview()
  if (!ex.data) return null
  const { solved, totalQuestions, reviewDue } = ex.data
  return (
    <Card className="p-5">
      <CardTitle
        action={
          <Link to="/exercises" className="text-[13px] text-accent hover:underline">
            問題の一覧へ
          </Link>
        }
      >
        問題演習
      </CardTitle>
      <div className="mt-3 flex items-center gap-3">
        <ListChecks size={18} className="text-muted" aria-hidden />
        <div className="flex-1">
          <div className="mb-1 flex justify-between text-[13px] text-muted tabular-nums">
            <span>正解した問題</span>
            <span>
              {solved} / {totalQuestions}
            </span>
          </div>
          <ProgressBar value={solved} max={totalQuestions} label="正解した問題" />
        </div>
      </div>
      {reviewDue > 0 ? (
        <ButtonLink to="/exercises?tab=review" variant="secondary" className="mt-4 w-full">
          <RotateCcw size={16} aria-hidden /> 今日の復習 {reviewDue} 問
        </ButtonLink>
      ) : (
        <p className="mt-3 text-[13px] text-muted">今日復習する問題はありません。</p>
      )}
    </Card>
  )
}

/** レベルと今日のミッション（詳しくは「実績・バッジ」） */
function LevelAndMissions() {
  const g = useGamification()
  if (!g.data) return null
  const { level, missions } = g.data
  const maxed = level.xpForNext === 0
  const done = missions.filter((m) => m.completed).length
  return (
    <Card className="p-5" as="section">
      <CardTitle
        action={
          <Link to="/achievements" className="text-[13px] text-accent hover:underline">
            実績・バッジ
          </Link>
        }
      >
        レベルとミッション
      </CardTitle>
      <div className="mt-3 flex items-center gap-4">
        <div className="text-center">
          <div className="text-[12px] text-muted">レベル</div>
          <div className="text-[30px] leading-none font-bold text-text" data-testid="home-level">
            {level.level}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex justify-between gap-2 text-[12.5px] text-muted">
            <span>
              {maxed
                ? '最大レベル'
                : `次のレベルまで あと ${level.xpForNext - level.xpIntoLevel} XP`}
            </span>
            <span>今日 +{level.todayXp} XP</span>
          </div>
          <ProgressBar
            value={maxed ? 1 : level.xpIntoLevel}
            max={maxed ? 1 : level.xpForNext}
            label="次のレベルまでの経験値"
          />
        </div>
      </div>
      {missions.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="mb-1.5 flex justify-between text-[12.5px] text-muted">
            <span className="font-bold text-body">今日のミッション</span>
            <span className="tabular-nums">
              {done} / {missions.length} 達成
            </span>
          </div>
          <ul className="space-y-1.5">
            {missions.map((m) => (
              <li key={m.id} className="flex items-center gap-2 text-[13.5px]">
                {m.completed ? (
                  <CircleCheck size={16} className="shrink-0 text-success" aria-hidden />
                ) : (
                  <span className="grid size-4 shrink-0 place-items-center" aria-hidden>
                    <span className="size-3 rounded-full border-2 border-line-strong" />
                  </span>
                )}
                <span className={m.completed ? 'flex-1 text-muted' : 'flex-1 text-text'}>
                  {m.title}
                  {m.completed && <span className="sr-only">（達成）</span>}
                </span>
                <span className="text-[12px] text-muted tabular-nums">
                  {m.completed ? `+${m.xp} XP` : `${m.progress} / ${m.target}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

/** 苦手分野があれば、復習するレッスンをすすめる */
function WeakAreaCard() {
  const report = useProgressReport()
  const weak = report.data?.weak[0]
  if (!weak) return null
  return (
    <Card className="p-5" as="section">
      <CardTitle
        action={
          <Link to="/progress" className="text-[13px] text-accent hover:underline">
            学習進捗
          </Link>
        }
      >
        苦手分野の復習
      </CardTitle>
      <div className="mt-3 flex items-start gap-2">
        <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />
        <div className="min-w-0">
          <div className="font-bold text-text">
            {weak.label}
            <span className="ml-2 text-[12px] font-normal text-muted">
              {LANGUAGE_META[weak.language].label}
            </span>
          </div>
          <p className="text-[12.5px] text-muted">{weakReason(weak)}</p>
        </div>
      </div>
      {weak.lesson && (
        <ButtonLink to={`/lessons/${weak.lesson.id}`} variant="secondary" className="mt-3 w-full">
          <BookOpen size={16} aria-hidden /> レッスン「{weak.lesson.title}」を復習
        </ButtonLink>
      )}
    </Card>
  )
}
