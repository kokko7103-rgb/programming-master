import type { Db } from '../db/database'
import { transaction } from '../db/database'
import { ActivityRepository, type DailyRow } from '../db/repositories/activity-repository'
import { addDays, computeBestStreak, computeStreak, learningDate } from '@shared/learning-date'
import type { ActivitySummary, Language, UserProfile } from '@shared/types'

/** 同じセッションとみなす、前回の記録からの最大間隔 */
const SESSION_GAP_MS = 5 * 60 * 1000
/** 1 分以上学習した日、またはレッスンを完了した日を「学習した日」とする */
const STUDY_DAY_MIN_SECONDS = 60

/**
 * 学習時間（アクティブ時間）の記録と集計。
 * 画面側は「操作があった時間」だけを数えて送ってくる（無操作 3 分で停止）。
 */
export class ActivityService {
  private readonly repo: ActivityRepository
  /** 二重送信で時間が水増しされないよう、前回の記録時刻を覚えておく */
  private readonly lastRecordAt = new Map<string, number>()

  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date()
  ) {
    this.repo = new ActivityRepository(db)
  }

  record(user: UserProfile, seconds: number, language: Language | null): ActivitySummary {
    const now = this.now()
    const nowMs = now.getTime()

    // 前回の記録からの実時間（＋誤差 2 秒）を超える分は数えない
    const last = this.lastRecordAt.get(user.id)
    const allowed =
      last === undefined ? seconds : Math.min(seconds, Math.ceil((nowMs - last) / 1000) + 2)
    this.lastRecordAt.set(user.id, nowMs)
    if (allowed <= 0) return this.summary(user)

    const localDate = learningDate(now, user.settings.dayStartHour)
    const nowIso = now.toISOString()

    transaction(this.db, () => {
      const latest = this.repo.latestSession(user.id)
      const continues =
        latest !== null &&
        latest.language === language &&
        latest.local_date === localDate &&
        nowMs - new Date(latest.ended_at).getTime() <= SESSION_GAP_MS
      if (continues) {
        this.repo.extendSession(latest.id, nowIso, allowed)
      } else {
        this.repo.insertSession({
          userId: user.id,
          language,
          startedAt: new Date(nowMs - allowed * 1000).toISOString(),
          endedAt: nowIso,
          activeSeconds: allowed,
          localDate
        })
      }
      this.repo.addDaily(user.id, localDate, { activeSeconds: allowed })
    })
    return this.summary(user)
  }

  /** レッスンの完了数を日別集計に反映する（完了の取り消しは -1） */
  addLessonCompletion(user: UserProfile, at: Date, delta: 1 | -1): void {
    this.repo.addDaily(user.id, learningDate(at, user.settings.dayStartHour), {
      lessonsCompleted: delta
    })
  }

  /** 問題を初めて解いた日を、日別集計に反映する */
  addQuestionSolved(user: UserProfile, at: Date): void {
    this.repo.addDaily(user.id, learningDate(at, user.settings.dayStartHour), {
      questionsSolved: 1
    })
  }

  /** 日別の集計（古い順） */
  daily(user: UserProfile): DailyRow[] {
    return this.repo.listDaily(user.id)
  }

  today(user: UserProfile): string {
    return learningDate(this.now(), user.settings.dayStartHour)
  }

  summary(user: UserProfile): ActivitySummary {
    const today = learningDate(this.now(), user.settings.dayStartHour)
    const daily = this.repo.listDaily(user.id)
    const byDate = new Map(daily.map((d) => [d.local_date, d]))
    const studied = daily
      .filter(
        (d) =>
          d.active_seconds >= STUDY_DAY_MIN_SECONDS ||
          d.lessons_completed > 0 ||
          d.questions_solved > 0
      )
      .map((d) => d.local_date)

    const lastSevenDays = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i - 6)
      return { date, activeSeconds: byDate.get(date)?.active_seconds ?? 0 }
    })

    return {
      totalActiveSeconds: this.repo.totalActiveSeconds(user.id),
      todayActiveSeconds: byDate.get(today)?.active_seconds ?? 0,
      streakDays: computeStreak(studied, today),
      bestStreakDays: computeBestStreak(studied),
      studiedDates: studied,
      today,
      lastSevenDays
    }
  }
}
