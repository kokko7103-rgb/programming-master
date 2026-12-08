import { readFile } from 'node:fs/promises'
import { AppError } from '../errors'
import type { TestCase } from '@shared/runner-types'
import type {
  AchievementDef,
  Catalog,
  ConceptContent,
  ContentBundle,
  CourseSummary,
  GlossaryEntry,
  Language,
  LessonDetail,
  LessonLocation,
  LessonSummary,
  MissionTemplate,
  ProjectContent,
  ProjectSummary,
  ProjectView,
  QuestionContent,
  QuestionLocation,
  QuestionSummary,
  QuestionView
} from '@shared/types'

type QuestionPlace = Omit<QuestionLocation, 'lesson' | 'prev' | 'next'>

/**
 * 同梱の教材（content.json）を読み取り専用で提供する。
 * 教材の順番（コース → レベル → ユニット → レッスン）はここで一度だけ索引にする。
 */
export class ContentService {
  private readonly locations = new Map<string, LessonLocation>()
  private readonly orderByCourse = new Map<Language, LessonSummary[]>()
  private readonly glossary = new Map<string, GlossaryEntry>()
  private readonly questionPlaces = new Map<string, QuestionPlace>()
  private readonly questionOrder = new Map<Language, QuestionSummary[]>()
  private readonly lessonQuestions = new Map<string, QuestionSummary[]>()
  private readonly units = new Map<
    string,
    { title: string; lessons: string[]; questions: string[] }
  >()
  private readonly conceptMap = new Map<string, ConceptContent>()
  private readonly projectMap = new Map<string, ProjectContent>()

  constructor(private readonly bundle: ContentBundle) {
    for (const g of bundle.glossary) this.glossary.set(g.term, g)
    for (const c of bundle.concepts ?? []) this.conceptMap.set(c.id, c)
    for (const p of bundle.projects ?? []) this.projectMap.set(p.id, p)
    for (const course of bundle.courses) {
      const ordered: LessonSummary[] = []
      const orderedQuestions: QuestionSummary[] = []
      for (const level of course.levels) {
        for (const unit of level.units) {
          this.units.set(unit.id, {
            title: unit.title,
            lessons: unit.lessons.map((l) => l.id),
            questions: (unit.questions ?? []).map((q) => q.id)
          })
          for (const q of unit.questions ?? []) {
            orderedQuestions.push(q)
            this.questionPlaces.set(q.id, {
              courseId: course.id,
              courseTitle: course.title,
              levelNumber: level.number,
              levelTitle: level.title,
              unitId: unit.id,
              unitTitle: unit.title
            })
            if (q.lessonId) {
              this.lessonQuestions.set(q.lessonId, [
                ...(this.lessonQuestions.get(q.lessonId) ?? []),
                q
              ])
            }
          }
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
      this.questionOrder.set(course.id, orderedQuestions)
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
    if (
      !bundle ||
      typeof bundle.version !== 'string' ||
      !Array.isArray(bundle.courses) ||
      typeof bundle.questions !== 'object'
    ) {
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
      glossary: lesson.terms
        .map((t) => this.glossary.get(t))
        .filter((g): g is GlossaryEntry => !!g),
      questions: this.lessonQuestions.get(id) ?? []
    }
  }

  // ---------- 概念・実績・ミッション ----------

  concepts(): ConceptContent[] {
    return [...this.conceptMap.values()]
  }

  concept(id: string): ConceptContent | null {
    return this.conceptMap.get(id) ?? null
  }

  achievements(): AchievementDef[] {
    return this.bundle.achievements ?? []
  }

  missionTemplates(): MissionTemplate[] {
    return this.bundle.missions ?? []
  }

  /** ユニットのレッスン ID と問題 ID */
  unit(id: string): { title: string; lessons: string[]; questions: string[] } | null {
    return this.units.get(id) ?? null
  }

  // ---------- 問題 ----------

  hasQuestion(id: string): boolean {
    return this.questionPlaces.has(id)
  }

  /** 正解を含む問題の全体（main プロセスの中だけで使う） */
  getQuestion(id: string): QuestionContent {
    const q = this.bundle.questions[id]
    if (!q || !this.questionPlaces.has(id))
      throw new AppError('NOT_FOUND', '問題が見つかりません。')
    return q
  }

  questionPlace(id: string): QuestionPlace | null {
    return this.questionPlaces.get(id) ?? null
  }

  /** すべての問題（コース → レベル → ユニットの順） */
  allQuestions(): QuestionSummary[] {
    return [...this.questionOrder.values()].flat()
  }

  /** 画面に渡す問題（正解・模範解答・誤答例を取り除く） */
  getQuestionView(id: string): QuestionView {
    const q = this.getQuestion(id)
    const place = this.questionPlaces.get(id)!
    const ordered = this.questionOrder.get(place.courseId) ?? []
    const index = ordered.findIndex((x) => x.id === id)
    const location: QuestionLocation = {
      ...place,
      lesson: q.lessonId ? this.summary(q.lessonId) : null,
      prev: index > 0 ? ordered[index - 1]! : null,
      next: index >= 0 && index < ordered.length - 1 ? ordered[index + 1]! : null
    }
    const base = {
      id: q.id,
      title: q.title,
      language: q.language,
      difficulty: q.difficulty,
      estimatedMinutes: q.estimatedMinutes,
      lessonId: q.lessonId,
      promptHtml: q.promptHtml,
      hintsHtml: q.hintsHtml,
      location
    }
    switch (q.type) {
      case 'choice':
        return {
          ...base,
          type: 'choice',
          choices: q.choices.map((c) => ({ html: c.html })),
          multiple: q.multiple
        }
      case 'fill':
        return {
          ...base,
          type: 'fill',
          codeLanguage: q.codeLanguage,
          segments: q.segments,
          blankWidths: q.blanks.map((b) => b.width)
        }
      case 'order':
        return { ...base, type: 'order', codeLanguage: q.codeLanguage, lines: q.shuffled }
      default: {
        // Java は main で採点するので、隠しテストの中身は渡さない
        const tests: TestCase[] =
          q.language === 'java'
            ? q.tests.map((t) =>
                t.hidden && t.kind === 'output' ? { ...t, stdin: '', expected: '' } : t
              )
            : q.tests
        return {
          ...base,
          type: q.type,
          files: q.files.map((f) => ({ path: f.path, starter: f.starter, readonly: f.readonly })),
          entry: q.entry,
          tests,
          checklist: q.checklist
        }
      }
    }
  }

  // ---------- プロジェクト（Phase 4） ----------

  hasProject(id: string): boolean {
    return this.projectMap.has(id)
  }

  /** 完成例を含むプロジェクトの全体（main プロセスの中だけで使う） */
  getProject(id: string): ProjectContent {
    const p = this.projectMap.get(id)
    if (!p) throw new AppError('NOT_FOUND', 'プロジェクトが見つかりません。')
    return p
  }

  /** 教材のプロジェクトの一覧（言語 → 番号の順） */
  projectSummaries(): ProjectSummary[] {
    return [...this.projectMap.values()].map((p) => ({
      id: p.id,
      title: p.title,
      language: p.language,
      difficulty: p.difficulty,
      estimatedMinutes: p.estimatedMinutes,
      summary: p.summary,
      stepCount: p.steps.length
    }))
  }

  /** 画面に渡すプロジェクト（完成例を取り除き、Java の隠しテストは名前だけにする） */
  getProjectView(id: string): ProjectView {
    const p = this.getProject(id)
    return {
      id: p.id,
      title: p.title,
      language: p.language,
      difficulty: p.difficulty,
      estimatedMinutes: p.estimatedMinutes,
      summary: p.summary,
      stepCount: p.steps.length,
      overviewHtml: p.overviewHtml,
      requires: p.requires.flatMap((lessonId) => {
        const lesson = this.summary(lessonId)
        const location = this.locations.get(lessonId)
        return lesson && location ? [{ ...lesson, courseId: location.courseId }] : []
      }),
      files: p.files.map((f) => ({ path: f.path, starter: f.starter, readonly: f.readonly })),
      entry: p.entry,
      stdin: p.stdin,
      steps: p.steps.map((s) => ({
        ...s,
        tests:
          p.language === 'java'
            ? s.tests.map((t) =>
                t.hidden && t.kind === 'output' ? { ...t, stdin: '', expected: '' } : t
              )
            : s.tests
      })),
      checklist: p.checklist
    }
  }
}
