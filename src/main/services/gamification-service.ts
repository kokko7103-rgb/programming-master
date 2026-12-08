/**
 * 経験値（XP）・レベル・デイリーミッション・実績（docs/design.md §7-7）。
 *
 * 規則
 *  - XP は台帳（xp_events）に記録し、同じ出どころには 1 回しか付与しない。数値は shared/gamification.ts
 *  - デイリーミッションは学習日の最初に 3 つを選んで固定する。選び方は content/missions.yaml
 *  - 実績は条件（content/achievements.yaml）を満たしたときに獲得し、一度獲得したら消えない
 *  - XP の獲得・レベルアップ・ミッション達成・実績の獲得は、画面に通知するため takeRewards で取り出せる
 *  - 以前の記録（完了したレッスン・正解した問題・完成させたプロジェクト）の XP は、起動時に backfill で付ける（通知はしない）
 */
import type { ContentService } from '../content/content-service'
import { transaction, type Db } from '../db/database'
import {
  GamificationRepository,
  type MissionRow,
  type XpSource
} from '../db/repositories/gamification-repository'
import type { ActivityService } from './activity-service'
import { isCodeQuestion, loadFacts, type LearningFacts } from './learning-facts'
import { levelInfo, missionTitle, projectXp, questionXp, XP_RULES } from '@shared/gamification'
import { learningDate } from '@shared/learning-date'
import { shuffleWithSeed } from '@shared/random'
import {
  CODE_QUESTION_TYPES,
  LANGUAGES,
  type AchievementCondition,
  type AchievementStatus,
  type DailyMission,
  type GamificationStatus,
  type MissionCondition,
  type MissionMetric,
  type MissionTemplate,
  type QuestionContent,
  type RewardEvent,
  type UserProfile
} from '@shared/types'

/** 1 日のミッションの数 */
export const MISSIONS_PER_DAY = 3
/** 通知をためておく上限（画面が取り出さなかったときに増え続けないように） */
const MAX_PENDING = 50

export interface SubmissionInfo {
  correct: boolean
  /** この提出で初めて正解した */
  firstSolve: boolean
  /** この提出より前に、答え（解答例・正解）が表示されていた */
  answerShownBefore: boolean
  /** 復習の段が上がった（予定日以降の正解） */
  reviewAdvanced: boolean
}

type Notify = 'all' | 'level' | 'none'

/** 実績の判定に使う値（1 回の判定で 1 度だけ集計する） */
interface AchievementContext {
  facts: LearningFacts
  bestStreak: number
  totalMinutes: number
  level: number
  missionDays: number
}

export class GamificationService {
  private readonly repo: GamificationRepository
  private readonly pending = new Map<string, RewardEvent[]>()

  constructor(
    private readonly db: Db,
    private readonly content: ContentService,
    private readonly activity: ActivityService,
    private readonly now: () => Date = () => new Date()
  ) {
    this.repo = new GamificationRepository(db)
  }

  private today(user: UserProfile): string {
    return learningDate(this.now(), user.settings.dayStartHour)
  }

  // ---------- 通知 ----------

  private push(userId: string, event: RewardEvent): void {
    const list = this.pending.get(userId) ?? []
    list.push(event)
    if (list.length > MAX_PENDING) list.splice(0, list.length - MAX_PENDING)
    this.pending.set(userId, list)
  }

  /** たまっている通知を取り出す（取り出したものは消える） */
  takeRewards(user: UserProfile): RewardEvent[] {
    const list = this.pending.get(user.id) ?? []
    this.pending.delete(user.id)
    return list
  }

  /** バックアップの読み込みなどで記録が入れ替わったプロフィールの、覚えている状態を捨てる */
  forget(userId: string): void {
    this.pending.delete(userId)
  }

  // ---------- XP ----------

  /** XP を付与する。既に付与済みの出どころなら何もしない */
  private grant(
    user: UserProfile,
    sourceType: XpSource,
    sourceId: string,
    amount: number,
    reason: string,
    notify: Notify
  ): boolean {
    const before = this.repo.totalXp(user.id)
    const now = this.now()
    const added = this.repo.addXp({
      userId: user.id,
      sourceType,
      sourceId,
      amount,
      createdAt: now.toISOString(),
      localDate: learningDate(now, user.settings.dayStartHour)
    })
    if (!added) return false
    if (notify === 'all') this.push(user.id, { kind: 'xp', amount, reason })
    if (notify !== 'none') {
      const from = levelInfo(before).level
      const to = levelInfo(before + amount).level
      if (to > from) this.push(user.id, { kind: 'level', level: to })
    }
    return true
  }

  /**
   * Phase 2 までに完了したレッスン・正解した問題の XP を付ける（通知しない）。アプリの起動時に呼ぶ。
   * 一意制約があるので、何度実行しても二重には付かない。付与の規則は採点時と同じ。
   * （学習の出来事の通知より前に実行しておかないと、通知すべき XP をここで付けてしまうので、起動時に限る）
   */
  backfill(user: UserProfile): void {
    transaction(this.db, () => {
      const facts = loadFacts(this.db, this.content, user.id)
      for (const lessonId of facts.completedLessons) {
        this.grant(user, 'lesson', lessonId, XP_RULES.lessonCompleted, '', 'none')
      }
      const before = this.repo.attemptsBeforeFirstCorrect(user.id)
      for (const questionId of facts.solved) {
        const s = facts.stats.get(questionId)!
        const q = this.content.getQuestion(questionId)
        const shown =
          (before.get(questionId) ?? 0) >= 2 ||
          (!!s.solution_viewed_at && s.solution_viewed_at <= s.first_correct_at!)
        this.grant(user, 'question', questionId, questionXp(q.difficulty, shown), '', 'none')
      }
      for (const p of this.repo.completedProjects(user.id)) {
        if (!this.content.hasProject(p.project_id)) continue
        const shown = !!p.solution_viewed_at && p.solution_viewed_at <= p.completed_at
        this.grant(user, 'project', p.project_id, projectXp(shown), '', 'none')
      }
      // 過去の記録で条件を満たした実績も、ここで獲得する
      this.checkAchievements(user)
    })
  }

  // ---------- 学習の出来事 ----------

  /** レッスンを完了した（ProgressService から、同じトランザクションの中で呼ばれる） */
  onLessonCompleted(user: UserProfile, lessonId: string): void {
    transaction(this.db, () => {
      const title = this.content.summary(lessonId)?.title ?? lessonId
      this.grant(
        user,
        'lesson',
        lessonId,
        XP_RULES.lessonCompleted,
        `レッスン「${title}」を完了`,
        'all'
      )
      this.evaluateInTransaction(user)
    })
  }

  /** 問題を採点した（ExerciseService から、同じトランザクションの中で呼ばれる） */
  onSubmission(user: UserProfile, q: QuestionContent, info: SubmissionInfo): void {
    transaction(this.db, () => {
      if (info.correct && info.firstSolve) {
        this.grant(
          user,
          'question',
          q.id,
          questionXp(q.difficulty, info.answerShownBefore),
          info.answerShownBefore ? `「${q.title}」に正解（答えを見た後）` : `「${q.title}」に正解`,
          'all'
        )
      } else if (info.correct && info.reviewAdvanced) {
        // 復習の XP は、同じ問題につき 1 日 1 回まで
        this.grant(
          user,
          'review',
          `${q.id}@${this.today(user)}`,
          XP_RULES.reviewCorrect,
          `復習「${q.title}」に正解`,
          'all'
        )
      }
      this.evaluateInTransaction(user)
    })
  }

  /** 教材のプロジェクトを完成させた（ProjectService から、同じトランザクションの中で呼ばれる） */
  onProjectCompleted(user: UserProfile, projectId: string, solutionViewedBefore: boolean): void {
    transaction(this.db, () => {
      const title = this.content.hasProject(projectId)
        ? this.content.getProject(projectId).title
        : projectId
      this.grant(
        user,
        'project',
        projectId,
        projectXp(solutionViewedBefore),
        solutionViewedBefore
          ? `プロジェクト「${title}」を完成（完成例を見た後）`
          : `プロジェクト「${title}」を完成`,
        'all'
      )
      this.evaluateInTransaction(user)
    })
  }

  /** ミッションの進み具合と実績を確かめ直す（学習時間の記録のあとなど） */
  evaluate(user: UserProfile): void {
    transaction(this.db, () => this.evaluateInTransaction(user))
  }

  private evaluateInTransaction(user: UserProfile): void {
    this.updateMissions(user)
    this.checkAchievements(user)
  }

  // ---------- デイリーミッション ----------

  private missionContext(
    user: UserProfile,
    today: string
  ): Record<MissionCondition, number> & {
    totalQuestions: number
  } {
    const facts = loadFacts(this.db, this.content, user.id)
    const lessons = this.content.courses().flatMap((c) => this.content.lessonsOf(c.id))
    const questions = this.content.allQuestions()
    const reviewsDue = facts.reviews.filter(
      (r) => r.status === 'learning' && r.next_review_on <= today
    ).length
    return {
      lessons_remaining: lessons.filter((l) => !facts.completedLessons.has(l.id)).length,
      questions_remaining: questions.filter((q) => !facts.solved.has(q.id)).length,
      reviews_due: reviewsDue,
      code_questions_remaining: questions.filter(
        (q) => CODE_QUESTION_TYPES.includes(q.type) && !facts.solved.has(q.id)
      ).length,
      totalQuestions: questions.length
    }
  }

  /** その日のミッションを選ぶ（まだ選んでいなければ） */
  private ensureMissions(user: UserProfile, today: string): MissionRow[] {
    const existing = this.repo.listMissions(user.id, today)
    if (existing.length > 0) return existing

    const ctx = this.missionContext(user, today)
    const resolveTarget = (t: MissionTemplate): number => {
      const base = t.target === 'goal' ? user.settings.dailyGoalMinutes : t.target
      switch (t.metric) {
        case 'lessons_completed':
          return Math.min(base, ctx.lessons_remaining)
        case 'new_questions_solved':
          return Math.min(base, ctx.questions_remaining)
        case 'reviews_correct':
          return Math.min(base, ctx.reviews_due)
        case 'questions_correct':
          return Math.min(base, ctx.totalQuestions)
        default:
          return base
      }
    }
    const eligible = this.content
      .missionTemplates()
      .filter((t) => (t.when === null || ctx[t.when] > 0) && resolveTarget(t) >= 1)
    const always = eligible.filter((t) => t.pick === 'always')
    const priority = eligible.filter((t) => t.pick === 'priority')
    const random = shuffleWithSeed(
      eligible.filter((t) => t.pick === 'random'),
      `${user.id}:${today}`
    )
    const chosen = [...always, ...priority, ...random].slice(
      0,
      Math.max(MISSIONS_PER_DAY, always.length)
    )
    chosen.forEach((t, i) => {
      const target = resolveTarget(t)
      this.repo.insertMission(user.id, {
        local_date: today,
        mission_id: t.id,
        position: i,
        title: missionTitle(t, target),
        metric: t.metric,
        target
      })
    })
    return this.repo.listMissions(user.id, today)
  }

  /** ミッションの指標の、その日の値 */
  private metricValue(user: UserProfile, metric: MissionMetric, today: string): number {
    const day = this.activity.daily(user).find((d) => d.local_date === today)
    switch (metric) {
      case 'study_minutes':
        return Math.floor((day?.active_seconds ?? 0) / 60)
      case 'lessons_completed':
        return day?.lessons_completed ?? 0
      case 'new_questions_solved':
        return day?.questions_solved ?? 0
      case 'questions_correct':
        return this.repo
          .correctQuestionsOn(user.id, today)
          .filter((id) => this.content.hasQuestion(id)).length
      case 'reviews_correct':
        return this.repo.countXpEvents(user.id, 'review', today)
      case 'code_submissions':
        return this.repo
          .submissionsOn(user.id, today)
          .filter((id) => isCodeQuestion(this.content, id)).length
    }
  }

  private updateMissions(user: UserProfile): MissionRow[] {
    const today = this.today(user)
    const rows = this.ensureMissions(user, today)
    const nowIso = this.now().toISOString()
    for (const row of rows) {
      const value = this.metricValue(user, row.metric as MissionMetric, today)
      const progress = Math.min(value, row.target)
      const done = progress >= row.target
      if (done && !row.completed_at) {
        this.repo.updateMission(user.id, today, row.mission_id, progress, nowIso)
        const granted = this.grant(
          user,
          'mission',
          `${today}:${row.mission_id}`,
          XP_RULES.missionCompleted,
          `ミッション達成：${row.title}`,
          'level'
        )
        if (granted)
          this.push(user.id, { kind: 'mission', title: row.title, xp: XP_RULES.missionCompleted })
      } else if (progress !== row.progress) {
        this.repo.updateMission(user.id, today, row.mission_id, progress, null)
      }
    }
    return this.repo.listMissions(user.id, today)
  }

  // ---------- 実績 ----------

  private achievementContext(user: UserProfile): AchievementContext {
    const summary = this.activity.summary(user)
    return {
      facts: loadFacts(this.db, this.content, user.id),
      bestStreak: summary.bestStreakDays,
      totalMinutes: Math.floor(summary.totalActiveSeconds / 60),
      level: levelInfo(this.repo.totalXp(user.id)).level,
      missionDays: this.repo.countCompletedMissionDays(user.id)
    }
  }

  /** 実績の進み具合（current / target） */
  private progressOf(
    c: AchievementCondition,
    ctx: AchievementContext
  ): { current: number; target: number } {
    const { facts } = ctx
    const languageOf = (id: string) => id.split('.')[0]
    switch (c.type) {
      case 'lessons_completed':
        return {
          current: [...facts.completedLessons].filter(
            (id) => !c.language || languageOf(id) === c.language
          ).length,
          target: c.count
        }
      case 'questions_solved':
        return {
          current: [...facts.solved].filter((id) => {
            const q = this.content.getQuestion(id)
            return (
              (!c.language || q.language === c.language) &&
              (!c.questionTypes || c.questionTypes.includes(q.type))
            )
          }).length,
          target: c.count
        }
      case 'first_try':
        return { current: facts.firstTry.size, target: c.count }
      case 'streak':
        return { current: ctx.bestStreak, target: c.days }
      case 'study_minutes':
        return { current: ctx.totalMinutes, target: c.minutes }
      case 'level':
        return { current: ctx.level, target: c.level }
      case 'review_mastered':
        return {
          current: facts.reviews.filter((r) => r.status === 'mastered').length,
          target: c.count
        }
      case 'mission_days':
        return { current: ctx.missionDays, target: c.count }
      case 'unit_completed': {
        const unit = this.content.unit(c.unit)
        if (!unit) return { current: 0, target: 1 }
        const total = unit.lessons.length + unit.questions.length
        if (total === 0) return { current: 0, target: 1 } // 教材がまだないユニットは獲得できない
        const done =
          unit.lessons.filter((id) => facts.completedLessons.has(id)).length +
          unit.questions.filter((id) => facts.solved.has(id)).length
        return { current: done, target: total }
      }
      case 'level_completed': {
        const level = this.content
          .courses()
          .find((course) => course.id === c.language)
          ?.levels.find((l) => l.number === c.level)
        const lessons = level?.units.flatMap((u) => u.lessons.map((l) => l.id)) ?? []
        const questions = level?.units.flatMap((u) => u.questions.map((q) => q.id)) ?? []
        const total = lessons.length + questions.length
        if (total === 0) return { current: 0, target: 1 }
        const done =
          lessons.filter((id) => facts.completedLessons.has(id)).length +
          questions.filter((id) => facts.solved.has(id)).length
        return { current: done, target: total }
      }
      case 'languages':
        return {
          current: LANGUAGES.filter((lang) =>
            [...facts.completedLessons].some((id) => languageOf(id) === lang)
          ).length,
          target: c.count
        }
      case 'projects_completed':
        return {
          current: [...facts.completedProjects].filter(
            (id) => !c.language || languageOf(id) === c.language
          ).length,
          target: c.count
        }
    }
  }

  private checkAchievements(user: UserProfile): void {
    const unlocked = new Set(this.repo.listAchievements(user.id).map((a) => a.achievement_id))
    const defs = this.content.achievements().filter((a) => !unlocked.has(a.id))
    if (defs.length === 0) return
    const ctx = this.achievementContext(user)
    const at = this.now().toISOString()
    for (const def of defs) {
      const p = this.progressOf(def.condition, ctx)
      if (p.current < p.target) continue
      if (this.repo.unlock(user.id, def.id, at)) {
        this.push(user.id, {
          kind: 'achievement',
          id: def.id,
          title: def.title,
          description: def.description,
          icon: def.icon
        })
      }
    }
  }

  // ---------- 画面向けの状態 ----------

  status(user: UserProfile): GamificationStatus {
    this.evaluate(user)
    const today = this.today(user)
    const info = levelInfo(this.repo.totalXp(user.id))
    const missions: DailyMission[] = this.repo.listMissions(user.id, today).map((r) => ({
      id: r.mission_id,
      title: r.title,
      metric: r.metric as MissionMetric,
      target: r.target,
      progress: Math.min(r.progress, r.target),
      completed: r.completed_at !== null,
      xp: XP_RULES.missionCompleted
    }))
    const unlockedAt = new Map(
      this.repo.listAchievements(user.id).map((a) => [a.achievement_id, a.unlocked_at])
    )
    const ctx = this.achievementContext(user)
    const achievements: AchievementStatus[] = this.content.achievements().map((def) => {
      const p = this.progressOf(def.condition, ctx)
      const at = unlockedAt.get(def.id) ?? null
      return {
        id: def.id,
        title: def.title,
        description: def.description,
        icon: def.icon,
        unlockedAt: at,
        progress: at
          ? { current: p.target, target: p.target }
          : { ...p, current: Math.min(p.current, p.target) }
      }
    })
    return {
      today,
      level: { ...info, todayXp: this.repo.xpByDate(user.id).get(today) ?? 0 },
      missions,
      achievements
    }
  }
}
