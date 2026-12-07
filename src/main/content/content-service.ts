import { readFile } from 'node:fs/promises'
import { AppError } from '../errors'
import type {
  Catalog,
  ContentBundle,
  CourseSummary,
  GlossaryEntry,
  Language,
  LessonDetail,
  LessonLocation,
  LessonSummary
} from '@shared/types'

/**
 * 同梱の教材（content.json）を読み取り専用で提供する。
 * 教材の順番（コース → レベル → ユニット → レッスン）はここで一度だけ索引にする。
 */
export class ContentService {
  private readonly locations = new Map<string, LessonLocation>()
  private readonly orderByCourse = new Map<Language, LessonSummary[]>()
  private readonly glossary = new Map<string, GlossaryEntry>()

  constructor(private readonly bundle: ContentBundle) {
    for (const g of bundle.glossary) this.glossary.set(g.term, g)
    for (const course of bundle.courses) {
      const ordered: LessonSummary[] = []
      for (const level of course.levels) {
        for (const unit of level.units) {
          unit.lessons.forEach((lesson, i) => {
            ordered.push(lesson)
            this.locations.set(lesson.id, {
              courseId: course.id,
              courseTitle: course.title,
              levelId: level.id,
              levelNumber: level.number,
              levelTitle: level.title,
              unitId: unit.id,
              unitTitle: unit.title,
              position: i + 1,
              unitLessonCount: unit.lessons.length
            })
          })
        }
      }
      this.orderByCourse.set(course.id, ordered)
    }
  }

  static async load(path: string): Promise<ContentService> {
    let text: string
    try {
      text = await readFile(path, 'utf8')
    } catch {
      throw new AppError(
        'CONTENT_UNAVAILABLE',
        `教材ファイルが見つかりません（${path}）。開発環境では npm run content を実行してください。`
      )
    }
    const bundle = JSON.parse(text) as ContentBundle
    if (!bundle || typeof bundle.version !== 'string' || !Array.isArray(bundle.courses)) {
      throw new AppError('CONTENT_UNAVAILABLE', '教材ファイルの形式が正しくありません。')
    }
    return new ContentService(bundle)
  }

  get version(): string {
    return this.bundle.version
  }

  getCatalog(): Catalog {
    return { contentVersion: this.bundle.version, courses: this.bundle.courses }
  }

  courses(): CourseSummary[] {
    return this.bundle.courses
  }

  hasLesson(id: string): boolean {
    return this.locations.has(id)
  }

  location(id: string): LessonLocation | null {
    return this.locations.get(id) ?? null
  }

  /** コース内の全レッスン（学習順） */
  lessonsOf(courseId: Language): LessonSummary[] {
    return this.orderByCourse.get(courseId) ?? []
  }

  summary(id: string): LessonSummary | null {
    const lesson = this.bundle.lessons[id]
    if (!lesson) return null
    const { title, theme, estimatedMinutes } = lesson
    return { id, title, theme, estimatedMinutes }
  }

  getLesson(id: string): LessonDetail {
    const lesson = this.bundle.lessons[id]
    const location = this.locations.get(id)
    if (!lesson || !location) throw new AppError('NOT_FOUND', 'レッスンが見つかりません。')
    const ordered = this.lessonsOf(location.courseId)
    const index = ordered.findIndex((l) => l.id === id)
    return {
      ...lesson,
      location,
      prev: index > 0 ? ordered[index - 1]! : null,
      next: index >= 0 && index < ordered.length - 1 ? ordered[index + 1]! : null,
      glossary: lesson.terms.map((t) => this.glossary.get(t)).filter((g): g is GlossaryEntry => !!g)
    }
  }
}
