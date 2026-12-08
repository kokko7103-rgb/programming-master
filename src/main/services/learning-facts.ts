/**
 * 学習の記録のうち、XP・実績・分析で共通に使う事実をまとめて読み込む。
 * 教材から削除されたレッスン・問題の記録は含めない。
 */
import type { ContentService } from '../content/content-service'
import type { Db } from '../db/database'
import {
  ExerciseRepository,
  type ReviewRow,
  type StatsRow
} from '../db/repositories/exercise-repository'
import { GamificationRepository } from '../db/repositories/gamification-repository'
import { LessonProgressRepository } from '../db/repositories/lesson-progress-repository'
import { CODE_QUESTION_TYPES } from '@shared/types'

export interface LearningFacts {
  completedLessons: Set<string>
  /** 1 回以上採点した問題の集計 */
  stats: Map<string, StatsRow>
  solved: Set<string>
  /** 1 回目の採点で正解した問題（その前に解答例を見たものは除く） */
  firstTry: Set<string>
  reviews: ReviewRow[]
  /** 完成させた教材のプロジェクト（Phase 4） */
  completedProjects: Set<string>
}

export function loadFacts(db: Db, content: ContentService, userId: string): LearningFacts {
  const lessons = new LessonProgressRepository(db)
  const exercises = new ExerciseRepository(db)
  const repo = new GamificationRepository(db)

  const completedLessons = new Set(
    lessons
      .listAll(userId)
      .filter((r) => r.status === 'completed' && content.hasLesson(r.lessonId))
      .map((r) => r.lessonId)
  )
  const stats = new Map<string, StatsRow>()
  for (const s of exercises.listStats(userId)) {
    if (s.attempts > 0 && content.hasQuestion(s.question_id)) stats.set(s.question_id, s)
  }
  const solved = new Set(
    [...stats.values()].filter((s) => s.first_correct_at).map((s) => s.question_id)
  )
  const firstTry = new Set<string>()
  for (const f of repo.firstSubmissions(userId)) {
    const s = stats.get(f.question_id)
    if (!s || f.is_correct !== 1) continue
    if (s.solution_viewed_at && s.solution_viewed_at <= f.submitted_at) continue
    firstTry.add(f.question_id)
  }
  const reviews = exercises.listReviews(userId).filter((r) => content.hasQuestion(r.question_id))
  const completedProjects = new Set(
    repo.completedProjectIds(userId).filter((id) => content.hasProject(id))
  )
  return { completedLessons, stats, solved, firstTry, reviews, completedProjects }
}

export function isCodeQuestion(content: ContentService, questionId: string): boolean {
  return (
    content.hasQuestion(questionId) &&
    CODE_QUESTION_TYPES.includes(content.getQuestion(questionId).type)
  )
}
