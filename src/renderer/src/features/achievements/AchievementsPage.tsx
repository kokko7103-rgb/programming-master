import { CalendarCheck, CircleCheck, Flame, Lock, Sparkles, Trophy } from 'lucide-react'
import { Page } from '../../app/Page'
import { AchievementIcon } from '../../components/achievement-icon'
import { ChartFrame, DataTable, Heatmap, type HeatCell } from '../../components/charts'
import {
  Card,
  CardTitle,
  cx,
  ErrorState,
  LoadingState,
  PageHeader,
  ProgressBar
} from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { formatMonthDay, parseLocalDate } from '../../lib/format'
import { useGamification, useProgressReport } from '../../lib/queries'
import { XP_RULES } from '@shared/gamification'
import { addDays, formatDuration, formatLocalDate } from '@shared/learning-date'
import type {
  AchievementStatus,
  DailyMission,
  DailyReport,
  GamificationStatus,
  LevelStatus,
  ProgressReport,
  UserProfile
} from '@shared/types'

export function AchievementsPage({ profile }: { profile: UserProfile }) {
  const status = useGamification()
  const report = useProgressReport()
  return (
    <Page>
      <PageHeader
        title="実績・バッジ"
        description="レベル、今日のミッション、連続学習の記録、獲得した実績を確認できます。"
      />
      {status.isPending || report.isPending ? (
        <LoadingState />
      ) : status.isError || report.isError ? (
        <ErrorState
          message={errorMessage(status.error ?? report.error)}
          onRetry={() => {
            void status.refetch()
            void report.refetch()
          }}
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <LevelCard level={status.data.level} />
            <MissionsCard
              missions={status.data.missions}
              dayStartHour={profile.settings.dayStartHour}
            />
          </div>
          <StreakCard report={report.data} goalMinutes={profile.settings.dailyGoalMinutes} />
          <BadgeGrid status={status.data} />
        </div>
      )}
    </Page>
  )
}

// ---------- レベルと経験値 ----------

export function LevelCard({ level }: { level: LevelStatus }) {
  const maxed = level.xpForNext === 0
  return (
    <Card className="p-5" as="section">
      <CardTitle>レベルと経験値</CardTitle>
      <div className="mt-3 flex items-end gap-5">
        <div>
          <div className="text-[13px] text-muted">レベル</div>
          <div className="text-[52px] leading-none font-bold text-text" data-testid="level-value">
            {level.level}
          </div>
        </div>
        <div className="min-w-0 flex-1 pb-1">
          <div className="mb-1.5 flex justify-between gap-2 text-[13px] text-muted">
            <span>
              {maxed
                ? '最大レベルです'
                : `次のレベルまで あと ${level.xpForNext - level.xpIntoLevel} XP`}
            </span>
            {!maxed && (
              <span className="tabular-nums">
                {level.xpIntoLevel} / {level.xpForNext}
              </span>
            )}
          </div>
          <ProgressBar
            value={maxed ? 1 : level.xpIntoLevel}
            max={maxed ? 1 : level.xpForNext}
            label="次のレベルまでの経験値"
          />
          <div className="mt-2 flex gap-4 text-[13px] text-muted">
            <span>
              累計 <span className="font-bold text-text">{level.totalXp} XP</span>
            </span>
            <span>
              今日 <span className="font-bold text-text">+{level.todayXp} XP</span>
            </span>
          </div>
        </div>
      </div>
      <details className="mt-4 rounded-lg border border-line px-3 py-2 text-[13px]">
        <summary className="cursor-pointer font-bold text-body">経験値がもらえること</summary>
        <ul className="mt-2 space-y-1 pl-1 text-muted">
          <li>レッスンを初めて完了する：{XP_RULES.lessonCompleted} XP</li>
          <li>
            問題に初めて正解する：難易度に応じて {XP_RULES.questionFirstSolve[1]} /{' '}
            {XP_RULES.questionFirstSolve[2]} / {XP_RULES.questionFirstSolve[3]} XP
            （答えを見てからの正解は {XP_RULES.questionSolvedAfterAnswer} XP）
          </li>
          <li>復習の問題に正解する：{XP_RULES.reviewCorrect} XP（同じ問題は 1 日 1 回まで）</li>
          <li>デイリーミッションを達成する：{XP_RULES.missionCompleted} XP</li>
          <li className="text-faint">同じレッスン・問題で何度も経験値をもらうことはできません。</li>
        </ul>
      </details>
    </Card>
  )
}

// ---------- デイリーミッション ----------

export function MissionsCard({
  missions,
  dayStartHour,
  compact = false
}: {
  missions: DailyMission[]
  dayStartHour: number
  compact?: boolean
}) {
  const done = missions.filter((m) => m.completed).length
  return (
    <Card className="p-5" as="section">
      <CardTitle
        action={
          <span className="text-[12.5px] text-muted tabular-nums">
            {done} / {missions.length} 達成
          </span>
        }
      >
        <span className="inline-flex items-center gap-1.5">
          <CalendarCheck size={16} aria-hidden /> 今日のミッション
        </span>
      </CardTitle>
      {missions.length === 0 ? (
        <p className="mt-3 text-[13.5px] text-muted">今日のミッションはありません。</p>
      ) : (
        <ul className="mt-3 space-y-3" data-testid="missions">
          {missions.map((m) => (
            <li key={m.id} className="flex items-center gap-3">
              {m.completed ? (
                <span className="inline-flex shrink-0">
                  <CircleCheck size={20} className="text-success" aria-hidden />
                  <span className="sr-only">達成</span>
                </span>
              ) : (
                <span className="grid size-5 shrink-0 place-items-center" aria-hidden>
                  <span className="size-3.5 rounded-full border-2 border-line-strong" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={cx('truncate text-[14px]', m.completed ? 'text-muted' : 'text-text')}
                  >
                    {m.title}
                  </span>
                  <span className="shrink-0 text-[12.5px] text-muted tabular-nums">
                    {m.completed ? `+${m.xp} XP 獲得` : `${m.progress} / ${m.target}・+${m.xp} XP`}
                  </span>
                </div>
                {!m.completed && (
                  <div className="mt-1">
                    <ProgressBar value={m.progress} max={m.target} label={`${m.title}の進み具合`} />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!compact && (
        <p className="mt-4 text-[12.5px] text-faint">
          ミッションは毎日 午前 {dayStartHour} 時に新しくなります（設定の「1 日の切り替え時刻」）。
        </p>
      )}
    </Card>
  )
}

// ---------- 連続学習 ----------

const HEAT_LEVEL_LABELS = [
  '学習の記録なし',
  '目標の半分未満',
  '目標の半分以上',
  '目標を達成',
  '目標の 2 倍以上'
]

function studied(d: DailyReport | undefined): boolean {
  return !!d && (d.activeSeconds >= 60 || d.lessonsCompleted > 0 || d.questionsSolved > 0)
}

/** 直近 12 週（日曜始まり）。今日より後のマスは出さない */
export function buildHeatmap(report: ProgressReport, goalMinutes: number): HeatCell[][] {
  const byDate = new Map(report.daily.map((d) => [d.date, d]))
  const weekday = parseLocalDate(report.today).getDay()
  const start = addDays(report.today, -weekday - 7 * 11)
  const goal = goalMinutes * 60
  const weeks: HeatCell[][] = []
  for (let w = 0; w < 12; w++) {
    const week: HeatCell[] = []
    for (let i = 0; i < 7; i++) {
      const date = addDays(start, w * 7 + i)
      const d = byDate.get(date)
      const sec = d?.activeSeconds ?? 0
      const level: HeatCell['level'] = !studied(d)
        ? 0
        : sec >= goal * 2
          ? 4
          : sec >= goal
            ? 3
            : sec >= goal / 2
              ? 2
              : 1
      const minutes = Math.floor(sec / 60)
      week.push({
        date,
        level,
        isToday: date === report.today,
        future: date > report.today,
        ariaLabel: `${formatMonthDay(date)} ${minutes}分、${HEAT_LEVEL_LABELS[level]}`,
        tooltip: {
          title: formatMonthDay(date),
          rows: [
            { label: '分', value: String(minutes) },
            { label: 'レッスン完了', value: String(d?.lessonsCompleted ?? 0) },
            { label: '正解した問題', value: String(d?.questionsSolved ?? 0) }
          ]
        }
      })
    }
    weeks.push(week)
  }
  return weeks
}

function StreakCard({ report, goalMinutes }: { report: ProgressReport; goalMinutes: number }) {
  const t = report.totals
  const weeks = buildHeatmap(report, goalMinutes)
  const cells = weeks.flat().filter((c) => !c.future)
  const studiedDays = cells.filter((c) => c.level > 0).length
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <Card className="p-5" as="section">
        <CardTitle>
          <span className="inline-flex items-center gap-1.5">
            <Flame size={16} aria-hidden /> 連続学習
          </span>
        </CardTitle>
        <div className="mt-3 grid grid-cols-2 gap-4">
          <div>
            <div className="text-[13px] text-muted">いまの連続記録</div>
            <div
              className="text-[28px] leading-tight font-bold text-text"
              data-testid="streak-value"
            >
              {t.streakDays}
              <span className="ml-1 text-[14px] font-normal text-muted">日</span>
            </div>
          </div>
          <div>
            <div className="text-[13px] text-muted">最長記録</div>
            <div className="text-[28px] leading-tight font-bold text-text">
              {t.bestStreakDays}
              <span className="ml-1 text-[14px] font-normal text-muted">日</span>
            </div>
          </div>
        </div>
        <p className="mt-3 text-[12.5px] text-muted">
          1 日 1
          分以上の学習・レッスンの完了・問題の正解のどれかで「学習した日」になります。今日まだ学習していなくても、昨日まで続いていれば記録は残っています。
        </p>
      </Card>
      <ChartFrame
        title="学習カレンダー（直近 12 週）"
        subtitle={`学習した日 ${studiedDays} 日。色が濃いほど長く学習した日です（1 日の目標 ${goalMinutes} 分が基準）。`}
        table={
          <DataTable
            caption="直近 12 週の学習"
            columns={[
              { label: '日付' },
              { label: '学習時間', align: 'right' },
              { label: 'レッスン完了', align: 'right' },
              { label: '正解した問題', align: 'right' },
              { label: '段階' }
            ]}
            rows={[...cells].reverse().map((c) => {
              const d = report.daily.find((x) => x.date === c.date)
              return [
                formatMonthDay(c.date),
                formatDuration(d?.activeSeconds ?? 0),
                d?.lessonsCompleted ?? 0,
                d?.questionsSolved ?? 0,
                HEAT_LEVEL_LABELS[c.level]!
              ]
            })}
          />
        }
      >
        <Heatmap
          weeks={weeks}
          label="直近 12 週の学習カレンダー"
          legend={{ low: '少ない', high: '多い', levels: HEAT_LEVEL_LABELS }}
        />
      </ChartFrame>
    </div>
  )
}

// ---------- 実績 ----------

function BadgeGrid({ status }: { status: GamificationStatus }) {
  const unlocked = status.achievements.filter((a) => a.unlockedAt)
  return (
    <Card className="p-5" as="section">
      <CardTitle
        action={
          <span className="text-[12.5px] text-muted tabular-nums">
            {unlocked.length} / {status.achievements.length} 獲得
          </span>
        }
      >
        <span className="inline-flex items-center gap-1.5">
          <Trophy size={16} aria-hidden /> 実績
        </span>
      </CardTitle>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="achievements">
        {status.achievements.map((a) => (
          <Badge key={a.id} achievement={a} />
        ))}
      </ul>
    </Card>
  )
}

function Badge({ achievement: a }: { achievement: AchievementStatus }) {
  const got = !!a.unlockedAt
  const rest = Math.max(0, a.progress.target - a.progress.current)
  return (
    <li
      className={cx(
        'flex gap-3 rounded-xl border p-3.5',
        got ? 'border-accent/40 bg-accent-soft' : 'border-line'
      )}
      data-testid={`achievement-${a.id}`}
      data-unlocked={got}
    >
      <span
        className={cx(
          'grid size-11 shrink-0 place-items-center rounded-xl',
          got ? 'bg-accent text-accent-ink' : 'bg-raised text-faint'
        )}
      >
        <AchievementIcon name={a.icon} size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className={cx('truncate font-bold', got ? 'text-text' : 'text-body')}>
            {a.title}
          </span>
          {got ? (
            <>
              <Sparkles size={13} className="shrink-0 text-accent" aria-hidden />
              <span className="sr-only">獲得済み</span>
            </>
          ) : (
            <>
              <Lock size={12} className="shrink-0 text-faint" aria-hidden />
              <span className="sr-only">未獲得</span>
            </>
          )}
        </div>
        <p className="text-[12.5px] leading-snug text-muted">{a.description}</p>
        {got ? (
          <p className="mt-1 text-[12px] text-muted">
            {formatMonthDay(formatLocalDate(new Date(a.unlockedAt!)), false)}に獲得
          </p>
        ) : (
          <div className="mt-1.5">
            <ProgressBar
              value={a.progress.current}
              max={a.progress.target}
              label={`${a.title}の進み具合`}
            />
            <p className="mt-0.5 text-[12px] text-faint tabular-nums">
              {a.progress.current} / {a.progress.target}（あと {rest}）
            </p>
          </div>
        )}
      </div>
    </li>
  )
}
