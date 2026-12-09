import type { ContentService } from '../content/content-service'
import type { LessonProgressRepository } from '../db/repositories/lesson-progress-repository'
import type { Language } from '@shared/types'
import type { ScopeLesson } from './prompts'

/**
 * AI に伝える「学習済みの範囲」を決める（まだ習っていない書き方で説明しないため）。
 * どれも、コースの最初のレッスンから、ある位置までのレッスンを学習順に返す。
 */
export class LearningScope {
  constructor(
    private readonly content: ContentService,
    private readonly lessonProgress: LessonProgressRepository
  ) {}

  /** 問題：その問題があるユニットの最後のレッスンまで（問題はそこまでの内容で解けるように作ってある） */
  forQuestion(questionId: string): ScopeLesson[] {
    const place = this.content.questionPlace(questionId)
    if (!place) return []
    const unitLessons = this.content.unit(place.unitId)?.lessons ?? []
    return this.upTo(place.courseId, unitLessons)
  }

  /** 教材のプロジェクト：必要な知識（requires）のうち、いちばん先のレッスンまで */
  forLessons(language: Language, lessonIds: string[]): ScopeLesson[] {
    return this.upTo(language, lessonIds)
  }

  /** コードを試す画面・自由制作：学習者が始めたレッスンのうち、いちばん先のレッスンまで */
  forLearner(userId: string, language: Language): ScopeLesson[] {
    const started = this.lessonProgress.listAll(userId).map((r) => r.lessonId)
    return this.upTo(language, started)
  }

  private upTo(language: Language, lessonIds: string[]): ScopeLesson[] {
    const ordered = this.content.lessonsOf(language)
    const wanted = new Set(lessonIds)
    let last = -1
    ordered.forEach((l, i) => {
      if (wanted.has(l.id)) last = i
    })
    return ordered.slice(0, last + 1).map((l) => ({
      title: l.title,
      objectives: this.content.getLesson(l.id).objectives
    }))
  }
}
