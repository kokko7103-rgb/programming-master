import type { Db } from '../database'

export interface StatsRow {
  question_id: string
  attempts: number
  correct_count: number
  first_correct_at: string | null
  last_attempt_at: string
  solution_viewed_at: string | null
}

export interface ReviewRow {
  question_id: string
  box: number
  wrong_count: number
  next_review_on: string
  status: 'learning' | 'mastered'
  updated_at: string
}

export interface DraftRow {
  path: string
  content: string
  updated_at: string
}

/** 問題の提出・集計・復習・下書き（SQL だけを書き、規則の判断はサービスで行う） */
export class ExerciseRepository {
  constructor(private readonly db: Db) {}

  insertSubmission(s: {
    userId: string
    questionId: string
    contentVersion: string
    answerJson: string
    isCorrect: boolean
    score: number
    resultJson: string
    durationMs: number
    submittedAt: string
    localDate: string
  }): void {
    this.db
      .prepare(
        `INSERT INTO submissions (user_id, question_id, content_version, answer_json, is_correct, score,
           result_json, duration_ms, submitted_at, local_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        s.userId,
        s.questionId,
        s.contentVersion,
        s.answerJson,
        s.isCorrect ? 1 : 0,
        Math.min(1, Math.max(0, s.score)),
        s.resultJson,
        Math.max(0, Math.round(s.durationMs)),
        s.submittedAt,
        s.localDate
      )
  }

  getStats(userId: string, questionId: string): StatsRow | null {
    const row = this.db
      .prepare('SELECT * FROM question_stats WHERE user_id = ? AND question_id = ?')
      .get(userId, questionId) as unknown as StatsRow | undefined
    return row ?? null
  }

  listStats(userId: string): StatsRow[] {
    return this.db
      .prepare('SELECT * FROM question_stats WHERE user_id = ?')
      .all(userId) as unknown as StatsRow[]
  }

  recordAttempt(userId: string, questionId: string, correct: boolean, at: string): void {
    this.db
      .prepare(
        `INSERT INTO question_stats (user_id, question_id, attempts, correct_count, first_correct_at, last_attempt_at)
         VALUES (?, ?, 1, ?, ?, ?)
         ON CONFLICT(user_id, question_id) DO UPDATE SET
           attempts = attempts + 1,
           correct_count = correct_count + excluded.correct_count,
           first_correct_at = COALESCE(first_correct_at, excluded.first_correct_at),
           last_attempt_at = excluded.last_attempt_at`
      )
      .run(userId, questionId, correct ? 1 : 0, correct ? at : null, at)
  }

  markSolutionViewed(userId: string, questionId: string, at: string): void {
    this.db
      .prepare(
        `INSERT INTO question_stats (user_id, question_id, attempts, correct_count, last_attempt_at, solution_viewed_at)
         VALUES (?, ?, 0, 0, ?, ?)
         ON CONFLICT(user_id, question_id) DO UPDATE SET
           solution_viewed_at = COALESCE(solution_viewed_at, excluded.solution_viewed_at)`
      )
      .run(userId, questionId, at, at)
  }

  getReview(userId: string, questionId: string): ReviewRow | null {
    const row = this.db
      .prepare('SELECT * FROM review_items WHERE user_id = ? AND question_id = ?')
      .get(userId, questionId) as unknown as ReviewRow | undefined
    return row ?? null
  }

  listReviews(userId: string): ReviewRow[] {
    return this.db
      .prepare('SELECT * FROM review_items WHERE user_id = ? ORDER BY next_review_on, updated_at')
      .all(userId) as unknown as ReviewRow[]
  }

  upsertReview(userId: string, r: Omit<ReviewRow, 'updated_at'>, at: string): void {
    this.db
      .prepare(
        `INSERT INTO review_items (user_id, question_id, box, wrong_count, next_review_on, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, question_id) DO UPDATE SET
           box = excluded.box,
           wrong_count = excluded.wrong_count,
           next_review_on = excluded.next_review_on,
           status = excluded.status,
           updated_at = excluded.updated_at`
      )
      .run(userId, r.question_id, r.box, r.wrong_count, r.next_review_on, r.status, at)
  }

  getDraft(userId: string, targetId: string): DraftRow[] {
    return this.db
      .prepare(
        'SELECT path, content, updated_at FROM code_drafts WHERE user_id = ? AND target_id = ? ORDER BY path'
      )
      .all(userId, targetId) as unknown as DraftRow[]
  }

  saveDraft(
    userId: string,
    targetId: string,
    files: { path: string; content: string }[],
    at: string
  ): void {
    this.db
      .prepare('DELETE FROM code_drafts WHERE user_id = ? AND target_id = ?')
      .run(userId, targetId)
    const insert = this.db.prepare(
      'INSERT INTO code_drafts (user_id, target_id, path, content, updated_at) VALUES (?, ?, ?, ?, ?)'
    )
    for (const f of files) insert.run(userId, targetId, f.path, f.content, at)
  }

  clearDraft(userId: string, targetId: string): void {
    this.db
      .prepare('DELETE FROM code_drafts WHERE user_id = ? AND target_id = ?')
      .run(userId, targetId)
  }
}
