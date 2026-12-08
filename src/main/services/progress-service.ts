import type { ContentService } from '../content/content-service'
import type { Db } from '../db/database'
import { transaction } from '../db/database'
import {
  emptyProgress,
  LessonProgressRepository
} from '../db/repositories/lesson-progress-repository'
import { AppError } from '../errors'
import type { ActivityService } from './activity-service'
import type { GamificationService } from './gamification-service'
import type {
  LanguageProgress,
  LessonProgressRecord,
  LessonStatus,
  ProgressOverview,
  RecentLesson,
  UserProfile
} from '@shared/types'

const RECENT_LIMIT = 5

/** レッスンの進捗（閲覧・完了）と、ホーム画面向けの集計 */
export class ProgressService {
  private readonly repo: LessonProgressRepository

  constructor(
    private readonly db: Db,
    private readonly content: ContentService,
    private readonly activity: ActivityService,
    private readonly now: () => Date = () => new Date(),
    /** XP・ミッション・実績（Phase 3）。null なら付与しない */
    private readonly gamification: GamificationService | null = null
  ) {
    this.repo = new LessonProgressRepository(db)
  }

  private assertLesson(lessonId: string): void {
    if (!this.content.hasLesson(lessonId))
      throw new AppError('NOT_FOUND', 'レッスンが見つかりません。')
  }

  get(user: UserProfile, lessonId: string): LessonProgressRecord {
    this.assertLesson(lessonId)
    return this.repo.get(user.id, lessonId) ?? emptyProgress(lessonId)
  }

  markViewed(user: UserProfile, lessonId: string): LessonProgressRecord {
    this.assertLesson(lessonId)
    this.repo.touch(user.id, lessonId, this.now().toISOString())
    return this.repo.get(user.id, lessonId)!
  }

  setCompleted(user: UserProfile, lessonId: string, completed: boolean): LessonProgressRecord {
    this.assertLesson(lessonId)
    const now = this.now()
    const nowIso = now.toISOString()
    return transaction(this.db, () => {
      const current = this.repo.get(user.id, lessonId)
      const wasCompleted = current?.status === 'completed'
      if (completed && !wasCompleted) {
        this.repo.setStatus(user.id, lessonId, 'completed', nowIso, nowIso)
        this.activity.addLessonCompletion(user, now, 1)
        this.gamification?.onLessonCompleted(user, lessonId)
      } else if (!completed && wasCompleted) {
        this.repo.setStatus(user.id, lessonId, 'in_progress', null, nowIso)
        // 完了した日の集計から取り消す（XP は取り消さないが、付け直しても二重には付与しない）
        this.activity.addLessonCompletion(user, new Date(current!.completedAt ?? nowIso), -1)
        this.gamification?.evaluate(user)
      } else if (!current) {
        this.repo.touch(user.id, lessonId, nowIso)
      }
      return this.repo.get(user.id, lessonId)!
    })
  }

  overview(user: UserProfile): ProgressOverview {
    const records = this.repo.listAll(user.id) // 最近見た順
    const statuses: Record<string, LessonStatus> = {}
    for (const r of records) {
      // 教材から削除されたレッスンの記録は集計に含めない
      if (this.content.hasLesson(r.lessonId)) statuses[r.lessonId] = r.status
    }

    const languages: LanguageProgress[] = this.content.courses().map((c) => {
      const lessons = this.content.lessonsOf(c.id)
      return {
        language: c.id,
        title: c.title,
        available: lessons.length,
        completed: lessons.filter((l) => statuses[l.id] === 'completed').length
      }
    })
    const totalAvailable = languages.reduce((s, l) => s + l.available, 0)
    const totalCompleted = languages.reduce((s, l) => s + l.completed, 0)

    const recent: RecentLesson[] = []
    for (const r of records) {
      if (recent.length >= RECENT_LIMIT) break
      const loc = this.content.location(r.lessonId)
      const summary = this.content.summary(r.lessonId)
      if (!loc || !summary || !r.lastViewedAt) continue
      recent.push({
        lessonId: r.lessonId,
        title: summary.title,
        courseId: loc.courseId,
        courseTitle: loc.courseTitle,
        unitTitle: loc.unitTitle,
        status: r.status,
        lastViewedAt: r.lastViewedAt
      })
    }
    const resume = recent[0] ?? null

    return {
      languages,
      totalCompleted,
      totalAvailable,
      overallPercent:
        totalAvailable === 0 ? 0 : Math.floor((totalCompleted / totalAvailable) * 100),
      recent,
      resume,
      recommended: this.recommend(user, statuses, resume),
      statuses
    }
  }

  /**
   * 次に学ぶレッスン（規則ベース）:
   * 最後に学んだコース（無ければ最初に選んだ言語）の、まだ完了していない最初のレッスン。
   * 「続きから」と同じレッスンは避ける。そのコースを全部終えていたら、他のコースから選ぶ。
   */
  private recommend(
    user: UserProfile,
    statuses: Record<string, LessonStatus>,
    resume: RecentLesson | null
  ): ProgressOverview['recommended'] {
    const first = resume?.courseId ?? user.primaryLanguage
    const order = [
      first,
      ...this.content
        .courses()
        .map((c) => c.id)
        .filter((id) => id !== first)
    ]
    for (const courseId of order) {
      const lessons = this.content.lessonsOf(courseId)
      const next = lessons.find(
        (l) =>
          statuses[l.id] !== 'completed' &&
          !(resume && resume.status !== 'completed' && l.id === resume.lessonId)
      )
      if (!next) continue
      const courseTitle = this.content.courses().find((c) => c.id === courseId)!.title
      const started = lessons.some((l) => statuses[l.id])
      let reason: string
      if (courseId !== first) reason = `${courseTitle} の公開中のレッスンに進めます`
      else if (started) reason = `${courseTitle} の次のレッスン`
      else reason = `${courseTitle} の最初のレッスン`
      return { ...next, courseId, courseTitle, reason }
    }
    return null
  }
}
