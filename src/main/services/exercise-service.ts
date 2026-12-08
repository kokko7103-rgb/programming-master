/**
 * 問題演習（docs/design.md §7-5）：採点の記録、復習、解答例の表示条件、下書き。
 *
 * 規則
 *  - 選択式・穴埋め・並び替えは、ここ（main）で正解と比べて採点する
 *  - Python・CSS のコードは画面側のランナーでテストを実行し、その結果を受け取って記録する
 *    （ローカルの学習アプリなので、結果の改ざんは対策の対象外）。Java は main で実行して採点する
 *  - 正解・解説は、正解したとき・2 回以上採点したとき・確認して「答えを見る」を選んだときだけ返す
 *  - 間違えた問題は復習に入れる。復習の予定日以降に正解するたびに間隔を 1 → 3 → 7 → 14 日と延ばし、
 *    5 段目で正解したら習得済みにする。間違えたら 1 段目に戻す
 */
import type { ContentService } from '../content/content-service'
import { transaction, type Db } from '../db/database'
import {
  ExerciseRepository,
  type ReviewRow,
  type StatsRow
} from '../db/repositories/exercise-repository'
import { AppError } from '../errors'
import type { ActivityService } from './activity-service'
import type { GamificationService } from './gamification-service'
import { gradeChoice, gradeFill, gradeOrder, type GradeResult } from '@shared/grading'
import { addDays, learningDate } from '@shared/learning-date'
import type { CodeFile, RunResult, RunStatus } from '@shared/runner-types'
import type {
  CodeQuestionContent,
  ExerciseOverview,
  QuestionAnswer,
  QuestionContent,
  QuestionProgress,
  QuestionReveal,
  QuestionStatus,
  ReviewItem,
  ReviewState,
  SubmissionOutcome,
  UserProfile
} from '@shared/types'

/** 復習の段（1〜4）で正解したときに、次の復習までにあける日数 */
export const REVIEW_INTERVALS = [1, 3, 7, 14] as const
/** これだけ採点したら、確認なしで解答例を見られる */
export const SOLUTION_UNLOCK_ATTEMPTS = 2

export interface CodeResultInput {
  status: RunStatus
  tests: { id: string; passed: boolean }[]
  durationMs: number
}

export class ExerciseService {
  private readonly repo: ExerciseRepository

  constructor(
    private readonly db: Db,
    private readonly content: ContentService,
    private readonly activity: ActivityService,
    private readonly now: () => Date = () => new Date(),
    /** XP・ミッション・実績（Phase 3）。null なら付与しない */
    private readonly gamification: GamificationService | null = null
  ) {
    this.repo = new ExerciseRepository(db)
  }

  private today(user: UserProfile): string {
    return learningDate(this.now(), user.settings.dayStartHour)
  }

  // ---------- 状態 ----------

  private toProgress(
    questionId: string,
    stats: StatsRow | null,
    review: ReviewRow | null
  ): QuestionProgress {
    const attempts = stats?.attempts ?? 0
    const status: QuestionStatus =
      !stats || attempts === 0 ? 'not_attempted' : stats.first_correct_at ? 'solved' : 'attempted'
    return {
      questionId,
      status,
      attempts,
      correctCount: stats?.correct_count ?? 0,
      lastAttemptAt: attempts > 0 ? (stats?.last_attempt_at ?? null) : null,
      solutionViewed: !!stats?.solution_viewed_at,
      canViewSolution: attempts >= SOLUTION_UNLOCK_ATTEMPTS || status === 'solved',
      review: review ? toReviewState(review) : null
    }
  }

  progress(user: UserProfile, questionId: string): QuestionProgress {
    this.content.getQuestion(questionId)
    return this.toProgress(
      questionId,
      this.repo.getStats(user.id, questionId),
      this.repo.getReview(user.id, questionId)
    )
  }

  overview(user: UserProfile): ExerciseOverview {
    const all = this.content.allQuestions()
    const known = new Set(all.map((q) => q.id))
    const statuses: Record<string, QuestionStatus> = {}
    for (const q of all) statuses[q.id] = 'not_attempted'
    for (const s of this.repo.listStats(user.id)) {
      if (!known.has(s.question_id) || s.attempts === 0) continue
      statuses[s.question_id] = s.first_correct_at ? 'solved' : 'attempted'
    }
    const values = Object.values(statuses)
    return {
      statuses,
      totalQuestions: all.length,
      solved: values.filter((v) => v === 'solved').length,
      attempted: values.filter((v) => v === 'attempted').length,
      reviewDue: this.reviewQueue(user).filter((r) => r.due).length
    }
  }

  /** 復習の一覧（予定日を過ぎたものが先） */
  reviewQueue(user: UserProfile): ReviewItem[] {
    const today = this.today(user)
    const items: ReviewItem[] = []
    for (const r of this.repo.listReviews(user.id)) {
      if (r.status !== 'learning' || !this.content.hasQuestion(r.question_id)) continue
      const q = this.content.getQuestion(r.question_id)
      const place = this.content.questionPlace(r.question_id)!
      items.push({
        question: {
          id: q.id,
          title: q.title,
          type: q.type,
          language: q.language,
          difficulty: q.difficulty,
          estimatedMinutes: q.estimatedMinutes,
          lessonId: q.lessonId,
          courseTitle: place.courseTitle,
          unitTitle: place.unitTitle
        },
        review: toReviewState(r),
        wrongCount: r.wrong_count,
        due: r.next_review_on <= today
      })
    }
    return items.sort(
      (a, b) =>
        Number(b.due) - Number(a.due) || a.review.nextReviewOn.localeCompare(b.review.nextReviewOn)
    )
  }

  // ---------- 採点 ----------

  /** 選択式・穴埋め・並び替え */
  submitAnswer(user: UserProfile, questionId: string, answer: QuestionAnswer): SubmissionOutcome {
    const q = this.content.getQuestion(questionId)
    if (q.type !== answer.type)
      throw new AppError('INVALID_STATE', '問題の形式と解答の形式が違います。')
    let g: GradeResult
    switch (answer.type) {
      case 'choice':
        g = gradeChoice(q as Extract<QuestionContent, { type: 'choice' }>, answer)
        break
      case 'fill':
        g = gradeFill(q as Extract<QuestionContent, { type: 'fill' }>, answer)
        break
      case 'order':
        g = gradeOrder(q as Extract<QuestionContent, { type: 'order' }>, answer)
        break
    }
    return this.record(user, q, {
      correct: g.correct,
      score: g.score,
      answerJson: JSON.stringify(answer),
      resultJson: JSON.stringify(g),
      durationMs: 0,
      feedback: g.feedback,
      ...(g.blankResults ? { blankResults: g.blankResults } : {})
    })
  }

  /** Python・CSS：画面側で実行したテストの結果を記録する */
  submitCodeResult(
    user: UserProfile,
    questionId: string,
    files: CodeFile[],
    result: CodeResultInput
  ): SubmissionOutcome {
    const q = this.codeQuestion(questionId)
    if (q.language === 'java') {
      throw new AppError('INVALID_STATE', 'Java の問題は exercises:gradeJava で採点してください。')
    }
    return this.recordCode(user, q, files, result.status, result.tests, result.durationMs)
  }

  /** Java：main で実行した結果を記録する */
  recordJavaResult(
    user: UserProfile,
    questionId: string,
    files: CodeFile[],
    result: RunResult
  ): SubmissionOutcome {
    const q = this.codeQuestion(questionId)
    return this.recordCode(
      user,
      q,
      files,
      result.status,
      (result.tests ?? []).map((t) => ({ id: t.id, passed: t.passed })),
      result.durationMs
    )
  }

  codeQuestion(questionId: string): CodeQuestionContent {
    const q = this.content.getQuestion(questionId)
    if (q.type !== 'code' && q.type !== 'fix' && q.type !== 'practical') {
      throw new AppError('INVALID_STATE', 'コードを書く問題ではありません。')
    }
    return q
  }

  private recordCode(
    user: UserProfile,
    q: CodeQuestionContent,
    files: CodeFile[],
    status: RunStatus,
    tests: { id: string; passed: boolean }[],
    durationMs: number
  ): SubmissionOutcome {
    // 読み取り専用のファイル（教材が用意した HTML など）は、送られてきた内容ではなく教材のものを正とする
    const allowed = new Set(q.files.filter((f) => !f.readonly).map((f) => f.path))
    const saved = files.filter((f) => allowed.has(f.path))
    const passed = new Map(tests.map((t) => [t.id, t.passed]))
    const passedCount = q.tests.filter((t) => passed.get(t.id) === true).length
    const correct = status === 'ok' && passedCount === q.tests.length
    return this.record(user, q, {
      correct,
      score: q.tests.length ? passedCount / q.tests.length : 0,
      answerJson: JSON.stringify(saved),
      resultJson: JSON.stringify({ status, tests }),
      durationMs,
      feedback: []
    })
  }

  private record(
    user: UserProfile,
    q: QuestionContent,
    r: {
      correct: boolean
      score: number
      answerJson: string
      resultJson: string
      durationMs: number
      feedback: string[]
      blankResults?: boolean[]
    }
  ): SubmissionOutcome {
    const now = this.now()
    const at = now.toISOString()
    const today = learningDate(now, user.settings.dayStartHour)
    const firstSolve = transaction(this.db, () => {
      const before = this.repo.getStats(user.id, q.id)
      this.repo.insertSubmission({
        userId: user.id,
        questionId: q.id,
        contentVersion: this.content.version,
        answerJson: r.answerJson,
        isCorrect: r.correct,
        score: r.score,
        resultJson: r.resultJson,
        durationMs: r.durationMs,
        submittedAt: at,
        localDate: today
      })
      this.repo.recordAttempt(user.id, q.id, r.correct, at)
      const first = r.correct && !before?.first_correct_at
      if (first) this.activity.addQuestionSolved(user, now)
      const reviewAdvanced = this.updateReview(user.id, q.id, r.correct, today, at)
      this.gamification?.onSubmission(user, q, {
        correct: r.correct,
        firstSolve: first,
        // 2 回採点すると正解・解説が表示される。解答例を開いた場合も「答えを見た」とする
        answerShownBefore:
          !!before && (before.attempts >= SOLUTION_UNLOCK_ATTEMPTS || !!before.solution_viewed_at),
        reviewAdvanced
      })
      return first
    })
    const progress = this.progress(user, q.id)
    const revealNow = r.correct || progress.attempts >= SOLUTION_UNLOCK_ATTEMPTS
    return {
      correct: r.correct,
      progress,
      firstSolve,
      feedback: r.feedback,
      ...(r.blankResults ? { blankResults: r.blankResults } : {}),
      reveal: revealNow ? reveal(q) : null
    }
  }

  /** 復習の段を更新する。正解で段が上がった（習得済みを含む）ときは true */
  private updateReview(
    userId: string,
    questionId: string,
    correct: boolean,
    today: string,
    at: string
  ): boolean {
    const current = this.repo.getReview(userId, questionId)
    if (!correct) {
      this.repo.upsertReview(
        userId,
        {
          question_id: questionId,
          box: 1,
          wrong_count: (current?.wrong_count ?? 0) + 1,
          next_review_on: today,
          status: 'learning'
        },
        at
      )
      return false
    }
    // 復習に入っていない問題、習得済み、予定日より前の正解（同じ日に何度も解き直す）は段を上げない
    if (!current || current.status === 'mastered' || current.next_review_on > today) return false
    if (current.box >= 5) {
      this.repo.upsertReview(userId, { ...current, status: 'mastered', next_review_on: today }, at)
      return true
    }
    this.repo.upsertReview(
      userId,
      {
        ...current,
        box: current.box + 1,
        next_review_on: addDays(today, REVIEW_INTERVALS[current.box - 1]!)
      },
      at
    )
    return true
  }

  // ---------- 解答例 ----------

  /** 解答例と解説。2 回以上採点した後か、確認したとき（confirm）だけ見られる */
  solution(user: UserProfile, questionId: string, confirm: boolean): QuestionReveal {
    const q = this.content.getQuestion(questionId)
    const p = this.progress(user, questionId)
    if (!p.canViewSolution && !confirm) {
      throw new AppError(
        'INVALID_STATE',
        `解答例は ${SOLUTION_UNLOCK_ATTEMPTS} 回以上採点してから見られます。今すぐ見るには確認が必要です。`
      )
    }
    this.repo.markSolutionViewed(user.id, questionId, this.now().toISOString())
    return reveal(q)
  }

  // ---------- 下書き ----------

  getDraft(user: UserProfile, targetId: string): CodeFile[] | null {
    const rows = this.repo.getDraft(user.id, targetId)
    return rows.length ? rows.map((r) => ({ path: r.path, content: r.content })) : null
  }

  saveDraft(user: UserProfile, targetId: string, files: CodeFile[]): null {
    transaction(this.db, () =>
      this.repo.saveDraft(user.id, targetId, files, this.now().toISOString())
    )
    return null
  }

  clearDraft(user: UserProfile, targetId: string): null {
    this.repo.clearDraft(user.id, targetId)
    return null
  }
}

function toReviewState(r: ReviewRow): ReviewState {
  return { box: r.box, nextReviewOn: r.next_review_on, status: r.status }
}

export function reveal(q: QuestionContent): QuestionReveal {
  const base = { explanationHtml: q.explanationHtml }
  switch (q.type) {
    case 'choice':
      return {
        ...base,
        choice: {
          correct: q.choices.flatMap((c, i) => (c.correct ? [i] : [])),
          feedbackHtml: q.choices.map((c) => c.feedbackHtml)
        }
      }
    case 'fill':
      return { ...base, fill: { answers: q.blanks.map((b) => b.answers) } }
    case 'order':
      return { ...base, order: { lines: q.lines } }
    default:
      return {
        ...base,
        code: { files: q.files.map((f) => ({ path: f.path, content: f.solution })) }
      }
  }
}
