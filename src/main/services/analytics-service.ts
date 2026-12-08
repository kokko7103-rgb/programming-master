/**
 * 学習進捗の分析（docs/design.md §7-7）：集計、日別の推移、言語別の進捗、概念別の正答率と苦手分野、学習履歴。
 * 読み取りだけで、記録は変えない。
 *
 * 苦手分野の規則
 *  - 概念ごとに、その概念を含む問題の「採点した回数」と「正解した回数」から正答率を出す
 *  - 2 回以上採点していて、正答率が 60% 未満、または直近 14 日に 3 回以上間違えた概念を「苦手」とする
 *  - 2 回以上採点していて、正答率が 80% 以上なら「得意」
 *  - 苦手な順：正答率が低い順、同じなら直近の誤答が多い順
 */
import type { ContentService } from '../content/content-service'
import type { Db } from '../db/database'
import { GamificationRepository } from '../db/repositories/gamification-repository'
import { LessonProgressRepository } from '../db/repositories/lesson-progress-repository'
import type { ActivityService } from './activity-service'
import { loadFacts } from './learning-facts'
import { WEAK_RULES } from '@shared/gamification'
import { addDays, learningDate } from '@shared/learning-date'
import type {
  ConceptStat,
  DailyReport,
  HistoryDay,
  LanguageReport,
  ProgressReport,
  UserProfile
} from '@shared/types'

/** グラフに出す日数（12 週） */
const DAILY_RANGE = 84
/** 学習履歴に出す日数 */
const HISTORY_DAYS = 30

function percent(correct: number, attempts: number): number | null {
  return attempts === 0 ? null : Math.round((correct / attempts) * 100)
}

export class AnalyticsService {
  private readonly repo: GamificationRepository
  private readonly lessons: LessonProgressRepository

  constructor(
    private readonly db: Db,
    private readonly content: ContentService,
    private readonly activity: ActivityService
  ) {
    this.repo = new GamificationRepository(db)
    this.lessons = new LessonProgressRepository(db)
  }

  progress(user: UserProfile): ProgressReport {
    const summary = this.activity.summary(user)
    const today = summary.today
    const facts = loadFacts(this.db, this.content, user.id)
    const daily = this.activity.daily(user)
    const dailyByDate = new Map(daily.map((d) => [d.local_date, d]))
    const xpByDate = this.repo.xpByDate(user.id)

    // ---- 日別の推移 ----
    const series: DailyReport[] = Array.from({ length: DAILY_RANGE }, (_, i) => {
      const date = addDays(today, i - (DAILY_RANGE - 1))
      const d = dailyByDate.get(date)
      return {
        date,
        activeSeconds: d?.active_seconds ?? 0,
        lessonsCompleted: d?.lessons_completed ?? 0,
        questionsSolved: d?.questions_solved ?? 0,
        xp: xpByDate.get(date) ?? 0
      }
    })

    // ---- 言語別 ----
    const secondsByLanguage = this.repo.activeSecondsByLanguage(user.id)
    const allQuestions = this.content.allQuestions()
    const languages: LanguageReport[] = this.content.courses().map((c) => {
      const lessons = this.content.lessonsOf(c.id)
      const questions = allQuestions.filter((q) => q.language === c.id)
      let attempts = 0
      let correct = 0
      for (const q of questions) {
        const s = facts.stats.get(q.id)
        attempts += s?.attempts ?? 0
        correct += s?.correct_count ?? 0
      }
      return {
        language: c.id,
        title: c.title,
        lessonsCompleted: lessons.filter((l) => facts.completedLessons.has(l.id)).length,
        lessonsAvailable: lessons.length,
        questionsSolved: questions.filter((q) => facts.solved.has(q.id)).length,
        questionsTotal: questions.length,
        attempts,
        correct,
        activeSeconds: secondsByLanguage.get(c.id) ?? 0
      }
    })

    // ---- 概念別 ----
    const recentWrong = this.repo.wrongSince(user.id, addDays(today, -(WEAK_RULES.recentDays - 1)))
    const concepts: ConceptStat[] = this.content
      .concepts()
      .map((c) => {
        const questions = allQuestions.filter((q) =>
          this.content.getQuestion(q.id).concepts.includes(c.id)
        )
        let attempts = 0
        let correct = 0
        let wrong = 0
        for (const q of questions) {
          const s = facts.stats.get(q.id)
          attempts += s?.attempts ?? 0
          correct += s?.correct_count ?? 0
          wrong += recentWrong.get(q.id) ?? 0
        }
        const accuracy = percent(correct, attempts)
        let status: ConceptStat['status'] = 'learning'
        if (attempts === 0) status = 'untried'
        else if (
          attempts >= WEAK_RULES.minAttempts &&
          (accuracy! < WEAK_RULES.weakBelowPercent || wrong >= WEAK_RULES.recentWrongAtLeast)
        )
          status = 'weak'
        else if (attempts >= WEAK_RULES.minAttempts && accuracy! >= WEAK_RULES.goodFromPercent)
          status = 'good'
        const lesson = c.lessonId ? this.content.summary(c.lessonId) : null
        return {
          id: c.id,
          label: c.label,
          language: c.language,
          description: c.description,
          questionsTotal: questions.length,
          questionsSolved: questions.filter((q) => facts.solved.has(q.id)).length,
          attempts,
          correct,
          accuracyPercent: accuracy,
          recentWrong: wrong,
          status,
          lesson: lesson ? { ...lesson, courseId: c.language } : null
        }
      })
      .filter((c) => c.questionsTotal > 0)
    const weak = concepts
      .filter((c) => c.status === 'weak')
      .sort(
        (a, b) =>
          (a.accuracyPercent ?? 0) - (b.accuracyPercent ?? 0) || b.recentWrong - a.recentWrong
      )
      .slice(0, WEAK_RULES.maxWeak)

    // ---- 合計 ----
    const attempts = [...facts.stats.values()].reduce((s, x) => s + x.attempts, 0)
    const correct = [...facts.stats.values()].reduce((s, x) => s + x.correct_count, 0)
    const unlocked = this.repo
      .listAchievements(user.id)
      .filter((a) => this.content.achievements().some((d) => d.id === a.achievement_id)).length

    return {
      today,
      totals: {
        lessonsCompleted: facts.completedLessons.size,
        lessonsAvailable: languages.reduce((s, l) => s + l.lessonsAvailable, 0),
        questionsSolved: facts.solved.size,
        questionsTotal: allQuestions.length,
        attempts,
        correct,
        accuracyPercent: percent(correct, attempts),
        firstTry: facts.firstTry.size,
        activeSeconds: summary.totalActiveSeconds,
        studyDays: summary.studiedDates.length,
        streakDays: summary.streakDays,
        bestStreakDays: summary.bestStreakDays,
        achievementsUnlocked: unlocked,
        achievementsTotal: this.content.achievements().length
      },
      daily: series,
      languages,
      concepts,
      weak
    }
  }

  /** 学習履歴（直近 30 日のうち、学習した日。新しい順） */
  history(user: UserProfile): HistoryDay[] {
    const today = this.activity.today(user)
    const since = addDays(today, -(HISTORY_DAYS - 1))
    const toDate = (iso: string) => learningDate(new Date(iso), user.settings.dayStartHour)
    const days = new Map<string, HistoryDay>()
    const day = (date: string): HistoryDay => {
      let d = days.get(date)
      if (!d) {
        d = { date, activeSeconds: 0, xp: 0, missionsCompleted: 0, missionsTotal: 0, items: [] }
        days.set(date, d)
      }
      return d
    }

    for (const r of this.lessons.listAll(user.id)) {
      if (r.status !== 'completed' || !r.completedAt) continue
      const date = toDate(r.completedAt)
      const loc = this.content.location(r.lessonId)
      const summary = this.content.summary(r.lessonId)
      if (date < since || !loc || !summary) continue
      day(date).items.push({
        kind: 'lesson',
        at: r.completedAt,
        lessonId: r.lessonId,
        title: summary.title,
        courseId: loc.courseId
      })
    }

    const firstCorrect = new Map<string, string>()
    for (const s of loadFacts(this.db, this.content, user.id).stats.values()) {
      if (s.first_correct_at) firstCorrect.set(s.question_id, toDate(s.first_correct_at))
    }
    for (const s of this.repo.submissionsByDay(user.id, since)) {
      if (!this.content.hasQuestion(s.question_id)) continue
      const q = this.content.getQuestion(s.question_id)
      day(s.local_date).items.push({
        kind: 'question',
        at: s.last_at,
        questionId: q.id,
        title: q.title,
        courseId: q.language,
        attempts: s.attempts,
        solved: s.correct > 0,
        firstSolve: firstCorrect.get(q.id) === s.local_date
      })
    }

    const defs = new Map(this.content.achievements().map((a) => [a.id, a]))
    for (const a of this.repo.listAchievements(user.id)) {
      const def = defs.get(a.achievement_id)
      const date = toDate(a.unlocked_at)
      if (!def || date < since) continue
      day(date).items.push({
        kind: 'achievement',
        at: a.unlocked_at,
        id: def.id,
        title: def.title,
        icon: def.icon
      })
    }

    for (const d of this.activity.daily(user)) {
      if (d.local_date >= since && d.active_seconds > 0)
        day(d.local_date).activeSeconds = d.active_seconds
    }
    const xpByDate = this.repo.xpByDate(user.id)
    for (const m of this.repo.listAllMissions(user.id)) {
      if (m.local_date < since || !days.has(m.local_date)) continue
      const d = days.get(m.local_date)!
      d.missionsTotal++
      if (m.completed_at) d.missionsCompleted++
    }
    for (const d of days.values()) d.xp = xpByDate.get(d.date) ?? 0

    return [...days.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((d) => ({ ...d, items: d.items.sort((a, b) => b.at.localeCompare(a.at)) }))
  }
}
