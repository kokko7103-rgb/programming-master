import { randomUUID } from 'node:crypto'
import type { ContentService } from '../content/content-service'
import type { Db } from '../db/database'
import type { AiQuestionRow } from '../db/repositories/ai-repository'
import { LessonProgressRepository } from '../db/repositories/lesson-progress-repository'
import { AppError } from '../errors'
import {
  buildAdvicePrompt,
  buildPracticePrompt,
  GeneratedAdviceSchema,
  GeneratedPracticeSchema,
  sanitizeAdvice,
  validatePractice,
  type AdviceCandidate
} from '../ai/study-prompts'
import { TutorError } from '../ai/tutor'
import type { AiService } from './ai-service'
import { toAppError } from './ai-service'
import type { AnalyticsService } from './analytics-service'
import type { ExerciseService } from './exercise-service'
import {
  AI_PRACTICE_LANGUAGES,
  type AiAdvice,
  type AiPracticeCandidate,
  type AiPracticeLanguage,
  type AiPracticeSolution,
  type AiPracticeSummary,
  type AiPracticeTest,
  type AiPracticeView
} from '@shared/ai'
import type { CodeFile, RunRequest, RunResult } from '@shared/runner-types'
import type { CodeQuestionContent, UserProfile } from '@shared/types'

/** 解答例を確認なしで見られるようになる採点回数（教材の問題と同じ） */
const SOLUTION_UNLOCK_ATTEMPTS = 2
/** 確かめる前のまま残った練習問題を消すまでの時間 */
const STALE_MS = 24 * 60 * 60 * 1000

export interface AiStudyServiceDeps {
  db: Db
  ai: AiService
  content: ContentService
  exercises: ExerciseService
  analytics: AnalyticsService
  /** Java の練習問題を確かめる・採点する（main/java/java-runner.ts） */
  runJava: (req: RunRequest) => Promise<RunResult>
  now?: () => Date
}

/**
 * AI が作る練習問題（類似問題）と学習アドバイス（docs/design.md §7-8）。
 * 練習問題は、実際に実行して確かめてから学習者に見せる。XP は付かない。
 */
export class AiStudyService {
  private readonly now: () => Date
  private readonly lessonProgress: LessonProgressRepository

  constructor(private readonly d: AiStudyServiceDeps) {
    this.now = d.now ?? (() => new Date())
    this.lessonProgress = new LessonProgressRepository(d.db)
  }

  private get repo() {
    return this.d.ai.repo
  }

  // ---------- 練習問題を作る ----------

  async generate(
    user: UserProfile,
    questionId: string,
    retry: boolean
  ): Promise<AiPracticeCandidate> {
    this.d.ai.requireReady()
    const question = this.practiceSource(questionId)
    const language = question.language as AiPracticeLanguage
    this.repo.deleteStale(user.id, new Date(this.now().getTime() - STALE_MS).toISOString())

    const prompt = buildPracticePrompt({
      language,
      scope: this.d.ai.scope.forQuestion(question.id),
      question,
      retry
    })
    const requestId = this.d.ai.begin(user, 'generate', {
      targetType: 'question',
      targetId: question.id
    })
    let generated
    try {
      const { value, usage } = await this.d.ai.tutor.generate(prompt, GeneratedPracticeSchema)
      this.d.ai.finish(user, requestId, 'ok', usage)
      generated = value
    } catch (e) {
      this.d.ai.finish(user, requestId, 'error')
      throw toAppError(e)
    }
    const checked = validatePractice(language, generated)
    if (!checked.ok) {
      throw new AppError(
        'AI_FAILED',
        `AI が作った問題の形が正しくなかったため、使えませんでした（${checked.reason}）。`
      )
    }
    const v = checked.value
    const row: AiQuestionRow = {
      id: randomUUID(),
      source_question_id: question.id,
      language,
      title: v.title,
      prompt_md: v.promptMarkdown,
      hints_json: JSON.stringify(v.hints),
      entry: v.entry,
      starter: v.starter,
      solution: v.solution,
      tests_json: JSON.stringify(v.tests),
      explanation: v.explanation,
      status: 'pending',
      attempts: 0,
      last_code: null,
      solved_at: null,
      solution_viewed_at: null,
      created_at: this.now().toISOString()
    }
    this.repo.insertQuestion(user.id, row)

    if (language === 'python') {
      // Python は画面（Pyodide）で実行して確かめ、confirm で結果を受け取る
      return {
        id: row.id,
        language,
        status: 'pending',
        rejectedReason: null,
        check: { entry: v.entry, starter: v.starter, solution: v.solution, tests: v.tests }
      }
    }
    const reason = await this.verifyJava(row, v.tests)
    this.repo.setQuestionStatus(user.id, row.id, reason ? 'rejected' : 'ready')
    return {
      id: row.id,
      language,
      status: reason ? 'rejected' : 'ready',
      rejectedReason: reason,
      check: null
    }
  }

  /** Python の練習問題を画面で確かめた結果 */
  confirm(
    user: UserProfile,
    input: { id: string; solutionPassed: boolean; starterFailed: boolean }
  ): AiPracticeCandidate {
    const row = this.require(user, input.id)
    if (row.language !== 'python' || row.status !== 'pending') {
      throw new AppError('INVALID_STATE', 'この練習問題は、確かめる必要がありません。')
    }
    const reason = !input.solutionPassed
      ? '完成例がテストに合格しませんでした'
      : !input.starterFailed
        ? '初期コードのままでテストに合格してしまいました'
        : null
    this.repo.setQuestionStatus(user.id, row.id, reason ? 'rejected' : 'ready')
    return {
      id: row.id,
      language: 'python',
      status: reason ? 'rejected' : 'ready',
      rejectedReason: reason,
      check: null
    }
  }

  /** 完成例が全テストに合格し、初期コードが少なくとも 1 つ落ちることを確かめる。だめなら理由を返す */
  private async verifyJava(row: AiQuestionRow, tests: AiPracticeTest[]): Promise<string | null> {
    const run = (content: string) =>
      this.d.runJava({
        language: 'java',
        files: [{ path: row.entry, content }],
        entry: row.entry,
        stdin: '',
        tests
      })
    const solution = await run(row.solution)
    if (solution.status === 'unavailable' || solution.status === 'internal_error') {
      return solution.notice ?? 'Java の実行環境を準備できないため、確かめられませんでした'
    }
    if (!allPassed(solution, tests.length)) return '完成例がテストに合格しませんでした'
    const starter = await run(row.starter)
    if (starter.status === 'unavailable' || starter.status === 'internal_error') {
      return starter.notice ?? 'Java の実行環境を準備できないため、確かめられませんでした'
    }
    if (allPassed(starter, tests.length)) return '初期コードのままでテストに合格してしまいました'
    return null
  }

  private practiceSource(questionId: string): CodeQuestionContent {
    const q = this.d.content.getQuestion(questionId)
    if (q.type === 'choice' || q.type === 'fill' || q.type === 'order') {
      throw new AppError('INVALID_STATE', 'コードを書く問題だけ、類似問題を作れます。')
    }
    if (!(AI_PRACTICE_LANGUAGES as readonly string[]).includes(q.language)) {
      throw new AppError('INVALID_STATE', 'CSS の問題では、類似問題はまだ作れません。')
    }
    return q
  }

  // ---------- 練習問題を解く ----------

  list(user: UserProfile): AiPracticeSummary[] {
    return this.repo.listReady(user.id).map((r) => this.summary(r))
  }

  get(user: UserProfile, id: string): AiPracticeView {
    const row = this.require(user, id)
    if (row.status !== 'ready') throw new AppError('NOT_FOUND', '練習問題が見つかりません。')
    const tests = parseTests(row.tests_json)
    return {
      ...this.summary(row),
      promptMarkdown: row.prompt_md,
      hints: parseStrings(row.hints_json),
      entry: row.entry,
      starter: row.starter,
      lastCode: row.last_code,
      // Java は main で採点するので、隠しテストは渡さない
      tests: row.language === 'java' ? tests.filter((t) => !t.hidden) : tests,
      canViewSolution: row.attempts >= SOLUTION_UNLOCK_ATTEMPTS || row.solved_at !== null
    }
  }

  /** Python の練習問題を画面で採点した結果を記録する */
  recordAttempt(
    user: UserProfile,
    input: { id: string; files: CodeFile[]; passed: boolean }
  ): AiPracticeView {
    const row = this.requireReady(user, input.id)
    if (row.language !== 'python') {
      throw new AppError('INVALID_STATE', 'Java の練習問題は ai:gradeJava で採点します。')
    }
    this.record(user, row, input.files, input.passed)
    return this.get(user, row.id)
  }

  /** Java の練習問題を採点する（テストは DB から取り出す） */
  async gradeJava(
    user: UserProfile,
    input: { id: string; files: CodeFile[] }
  ): Promise<{ result: RunResult; view: AiPracticeView }> {
    const row = this.requireReady(user, input.id)
    if (row.language !== 'java') {
      throw new AppError('INVALID_STATE', 'Java の練習問題ではありません。')
    }
    const tests = parseTests(row.tests_json)
    const content = input.files.find((f) => f.path === row.entry)?.content ?? row.starter
    const result = await this.d.runJava({
      language: 'java',
      files: [{ path: row.entry, content }],
      entry: row.entry,
      stdin: '',
      tests
    })
    if (result.status === 'unavailable' || result.status === 'internal_error') {
      throw new AppError(
        'JAVA_UNAVAILABLE',
        result.notice ?? 'Java の実行環境を準備できませんでした。'
      )
    }
    this.record(user, row, [{ path: row.entry, content }], allPassed(result, tests.length))
    return {
      result: {
        ...result,
        tests: result.tests?.map((t) =>
          t.hidden ? { ...t, expected: undefined, actual: undefined } : t
        )
      },
      view: this.get(user, row.id)
    }
  }

  solution(user: UserProfile, id: string, confirm: boolean): AiPracticeSolution {
    const row = this.requireReady(user, id)
    const unlocked = row.attempts >= SOLUTION_UNLOCK_ATTEMPTS || row.solved_at !== null
    if (!unlocked && !confirm) {
      throw new AppError(
        'INVALID_STATE',
        `解答例は ${SOLUTION_UNLOCK_ATTEMPTS} 回以上採点してから見られます。今すぐ見るには確認が必要です。`
      )
    }
    this.repo.markSolutionViewed(user.id, row.id, this.now().toISOString())
    return { solution: row.solution, explanationMarkdown: row.explanation }
  }

  private record(user: UserProfile, row: AiQuestionRow, files: CodeFile[], passed: boolean): void {
    const content = files.find((f) => f.path === row.entry)?.content ?? files[0]?.content ?? ''
    this.repo.recordAttempt(user.id, row.id, {
      lastCode: content,
      solvedAt: passed ? this.now().toISOString() : null
    })
  }

  private summary(row: AiQuestionRow): AiPracticeSummary {
    const source = this.d.content.hasQuestion(row.source_question_id)
      ? this.d.content.getQuestion(row.source_question_id).title
      : null
    return {
      id: row.id,
      sourceQuestionId: row.source_question_id,
      sourceTitle: source,
      language: row.language,
      title: row.title,
      createdAt: row.created_at,
      attempts: row.attempts,
      solvedAt: row.solved_at
    }
  }

  private require(user: UserProfile, id: string): AiQuestionRow {
    const row = this.repo.getQuestion(user.id, id)
    if (!row) throw new AppError('NOT_FOUND', '練習問題が見つかりません。')
    return row
  }

  private requireReady(user: UserProfile, id: string): AiQuestionRow {
    const row = this.require(user, id)
    if (row.status !== 'ready') throw new AppError('NOT_FOUND', '練習問題が見つかりません。')
    return row
  }

  // ---------- 学習アドバイス ----------

  getAdvice(user: UserProfile): AiAdvice | null {
    const row = this.repo.getAdvice(user.id)
    if (!row) return null
    try {
      return JSON.parse(row.json) as AiAdvice
    } catch {
      return null
    }
  }

  async createAdvice(user: UserProfile): Promise<AiAdvice> {
    this.d.ai.requireReady()
    const { facts, candidates } = this.adviceMaterial(user)
    const requestId = this.d.ai.begin(user, 'advice', {
      targetType: 'progress',
      targetId: 'progress'
    })
    let generated
    try {
      const { value, usage } = await this.d.ai.tutor.generate(
        buildAdvicePrompt({ facts, candidates }),
        GeneratedAdviceSchema
      )
      this.d.ai.finish(user, requestId, 'ok', usage)
      generated = value
    } catch (e) {
      this.d.ai.finish(user, requestId, 'error')
      throw toAppError(e)
    }
    const clean = sanitizeAdvice(generated, candidates)
    if (!clean.summary) {
      throw toAppError(new TutorError('FAILED', 'AI からアドバイスを受け取れませんでした。'))
    }
    const advice: AiAdvice = {
      summaryMarkdown: clean.summary,
      items: clean.items.map(({ candidate, reason }) => ({
        kind: candidate.kind,
        id: candidate.id,
        title: candidate.title,
        reason
      })),
      createdAt: this.now().toISOString()
    }
    this.repo.saveAdvice(user.id, JSON.stringify(advice), advice.createdAt)
    return advice
  }

  /** AI に渡す学習の記録（集計だけ。コードや名前は渡さない）と、おすすめの候補 */
  adviceMaterial(user: UserProfile): { facts: string[]; candidates: AdviceCandidate[] } {
    const report = this.d.analytics.progress(user)
    const t = report.totals
    const facts = [
      `レッスン：${t.lessonsAvailable} 個中 ${t.lessonsCompleted} 個を完了`,
      `問題：${t.questionsTotal} 問中 ${t.questionsSolved} 問を正解（採点 ${t.attempts} 回、正答率 ${t.accuracyPercent ?? '-'}%、1 回目で正解 ${t.firstTry} 問）`,
      `学習した日：${t.studyDays} 日（連続 ${t.streakDays} 日、最長 ${t.bestStreakDays} 日）`,
      `学習時間：合計 ${Math.round(t.activeSeconds / 60)} 分`,
      ...report.languages
        .filter((l) => l.lessonsCompleted > 0 || l.attempts > 0)
        .map(
          (l) =>
            `${l.title}：レッスン ${l.lessonsAvailable} 個中 ${l.lessonsCompleted} 個、問題 ${l.questionsTotal} 問中 ${l.questionsSolved} 問正解`
        ),
      ...report.concepts
        .filter((c) => c.status !== 'untried')
        .slice(0, 20)
        .map(
          (c) =>
            `分野「${c.label}」（${c.language}）：${statusLabel(c.status)}、正答率 ${c.accuracyPercent ?? '-'}%、直近 14 日の間違い ${c.recentWrong} 回`
        )
    ]

    const candidates: AdviceCandidate[] = []
    const add = (c: Omit<AdviceCandidate, 'key'>) => {
      const key = `${c.kind}:${c.id}`
      if (candidates.length < 15 && !candidates.some((x) => x.key === key)) {
        candidates.push({ ...c, key })
      }
    }
    const statuses = this.d.exercises.overview(user).statuses

    for (const r of this.d.exercises
      .reviewQueue(user)
      .filter((r) => r.due)
      .slice(0, 3)) {
      add({
        kind: 'question',
        id: r.question.id,
        title: r.question.title,
        note: '復習の予定日を過ぎた問題'
      })
    }
    for (const w of report.weak) {
      if (w.lesson) {
        add({
          kind: 'lesson',
          id: w.lesson.id,
          title: w.lesson.title,
          note: `苦手な分野「${w.label}」のレッスン`
        })
      }
      const unsolved = this.d.content
        .allQuestions()
        .filter(
          (q) =>
            statuses[q.id] !== 'solved' && this.d.content.getQuestion(q.id).concepts.includes(w.id)
        )
        .slice(0, 2)
      for (const q of unsolved) {
        add({
          kind: 'question',
          id: q.id,
          title: q.title,
          note: `苦手な分野「${w.label}」の、まだ解いていない問題`
        })
      }
    }
    const completed = new Set(
      this.lessonProgress
        .listAll(user.id)
        .filter((r) => r.status === 'completed')
        .map((r) => r.lessonId)
    )
    const languages = report.languages
      .filter((l) => l.lessonsCompleted > 0 || l.language === user.primaryLanguage)
      .map((l) => l.language)
    for (const language of languages) {
      const next = this.d.content.lessonsOf(language).find((l) => !completed.has(l.id))
      if (next)
        add({ kind: 'lesson', id: next.id, title: next.title, note: `${language} の次のレッスン` })
    }
    return { facts, candidates }
  }
}

/** 採点の結果がすべて合格か（テストの数も確かめる） */
function allPassed(result: RunResult, count: number): boolean {
  const tests = result.tests ?? []
  return tests.length === count && tests.every((t) => t.passed)
}

function parseTests(json: string): AiPracticeTest[] {
  try {
    return JSON.parse(json) as AiPracticeTest[]
  } catch {
    return []
  }
}

function parseStrings(json: string): string[] {
  try {
    const v = JSON.parse(json) as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function statusLabel(s: 'untried' | 'learning' | 'weak' | 'good'): string {
  return { untried: '未挑戦', learning: '学習中', weak: '苦手', good: '得意' }[s]
}
