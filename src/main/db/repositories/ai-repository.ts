import type { Db } from '../database'

export type AiRequestKind = 'hint' | 'error' | 'explain' | 'ask' | 'answer' | 'generate' | 'advice'
export type AiRequestTargetType = 'question' | 'project' | 'playground' | 'progress'
export type AiRequestStatus = 'started' | 'ok' | 'error' | 'canceled'

export interface AiRequestRow {
  id: string
  kind: AiRequestKind
  target_type: AiRequestTargetType
  target_id: string
  level: number
  status: AiRequestStatus
  input_tokens: number
  output_tokens: number
  created_at: string
  local_date: string
}

export interface AiQuestionRow {
  id: string
  source_question_id: string
  language: 'python' | 'java'
  title: string
  prompt_md: string
  hints_json: string
  entry: string
  starter: string
  solution: string
  tests_json: string
  explanation: string
  status: 'pending' | 'ready' | 'rejected'
  attempts: number
  last_code: string | null
  solved_at: string | null
  solution_viewed_at: string | null
  created_at: string
}

const QUESTION_COLUMNS =
  'id, source_question_id, language, title, prompt_md, hints_json, entry, starter, solution, tests_json, explanation, status, attempts, last_code, solved_at, solution_viewed_at, created_at'

/** AI 講師（Phase 5）。SQL だけを書き、規則の判断はサービスで行う */
export class AiRepository {
  constructor(private readonly db: Db) {}

  // ---------- 問い合わせの記録 ----------

  insertRequest(userId: string, row: AiRequestRow): void {
    this.db
      .prepare(
        `INSERT INTO ai_requests (user_id, id, kind, target_type, target_id, level, status,
           input_tokens, output_tokens, created_at, local_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        row.id,
        row.kind,
        row.target_type,
        row.target_id,
        row.level,
        row.status,
        row.input_tokens,
        row.output_tokens,
        row.created_at,
        row.local_date
      )
  }

  finishRequest(
    userId: string,
    id: string,
    status: Exclude<AiRequestStatus, 'started'>,
    usage: { inputTokens: number; outputTokens: number } = { inputTokens: 0, outputTokens: 0 }
  ): void {
    this.db
      .prepare(
        `UPDATE ai_requests SET status = ?, input_tokens = ?, output_tokens = ?
         WHERE user_id = ? AND id = ?`
      )
      .run(status, usage.inputTokens, usage.outputTokens, userId, id)
  }

  /** 最後まで答えを受け取ったヒントの、最大の段階（0 は未使用） */
  maxHintLevel(userId: string, targetType: AiRequestTargetType, targetId: string): number {
    const row = this.db
      .prepare(
        `SELECT MAX(level) AS level FROM ai_requests
         WHERE user_id = ? AND target_type = ? AND target_id = ? AND kind = 'hint' AND status = 'ok'`
      )
      .get(userId, targetType, targetId) as { level: number | null }
    return row.level ?? 0
  }

  /** 期間内（学習日 from 〜 to）に答えを受け取った回数 */
  countOk(userId: string, fromDate: string, toDate: string): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM ai_requests
         WHERE user_id = ? AND status = 'ok' AND local_date >= ? AND local_date <= ?`
      )
      .get(userId, fromDate, toDate) as { n: number }
    return row.n
  }

  // ---------- 練習問題 ----------

  insertQuestion(userId: string, row: AiQuestionRow): void {
    this.db
      .prepare(
        `INSERT INTO ai_questions (user_id, ${QUESTION_COLUMNS})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        row.id,
        row.source_question_id,
        row.language,
        row.title,
        row.prompt_md,
        row.hints_json,
        row.entry,
        row.starter,
        row.solution,
        row.tests_json,
        row.explanation,
        row.status,
        row.attempts,
        row.last_code,
        row.solved_at,
        row.solution_viewed_at,
        row.created_at
      )
  }

  getQuestion(userId: string, id: string): AiQuestionRow | null {
    const row = this.db
      .prepare(`SELECT ${QUESTION_COLUMNS} FROM ai_questions WHERE user_id = ? AND id = ?`)
      .get(userId, id)
    return (row as unknown as AiQuestionRow | undefined) ?? null
  }

  /** 確かめ終わった練習問題（新しい順） */
  listReady(userId: string): AiQuestionRow[] {
    return this.db
      .prepare(
        `SELECT ${QUESTION_COLUMNS} FROM ai_questions WHERE user_id = ? AND status = 'ready'
         ORDER BY created_at DESC, rowid DESC`
      )
      .all(userId) as unknown as AiQuestionRow[]
  }

  setQuestionStatus(userId: string, id: string, status: AiQuestionRow['status']): void {
    this.db
      .prepare('UPDATE ai_questions SET status = ? WHERE user_id = ? AND id = ?')
      .run(status, userId, id)
  }

  recordAttempt(
    userId: string,
    id: string,
    fields: { lastCode: string; solvedAt: string | null }
  ): void {
    this.db
      .prepare(
        `UPDATE ai_questions SET attempts = attempts + 1, last_code = ?,
           solved_at = COALESCE(solved_at, ?)
         WHERE user_id = ? AND id = ?`
      )
      .run(fields.lastCode, fields.solvedAt, userId, id)
  }

  markSolutionViewed(userId: string, id: string, at: string): void {
    this.db
      .prepare(
        `UPDATE ai_questions SET solution_viewed_at = COALESCE(solution_viewed_at, ?)
         WHERE user_id = ? AND id = ?`
      )
      .run(at, userId, id)
  }

  /** 確かめる前に作り直した・確かめられなかった練習問題を消す */
  deleteStale(userId: string, before: string): void {
    this.db
      .prepare(
        `DELETE FROM ai_questions WHERE user_id = ? AND status IN ('pending', 'rejected') AND created_at < ?`
      )
      .run(userId, before)
  }

  // ---------- 学習アドバイス ----------

  getAdvice(userId: string): { json: string; created_at: string } | null {
    const row = this.db
      .prepare('SELECT json, created_at FROM ai_advice WHERE user_id = ?')
      .get(userId)
    return (row as unknown as { json: string; created_at: string } | undefined) ?? null
  }

  saveAdvice(userId: string, json: string, createdAt: string): void {
    this.db
      .prepare(
        `INSERT INTO ai_advice (user_id, json, created_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET json = excluded.json, created_at = excluded.created_at`
      )
      .run(userId, json, createdAt)
  }
}
