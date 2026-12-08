import type { Db } from '../database'
import type { Language } from '@shared/types'

export interface SessionRow {
  id: number
  language: Language | null
  started_at: string
  ended_at: string
  active_seconds: number
  local_date: string
}

export interface DailyRow {
  local_date: string
  active_seconds: number
  lessons_completed: number
  questions_solved: number
}

export class ActivityRepository {
  constructor(private readonly db: Db) {}

  latestSession(userId: string): SessionRow | null {
    const row = this.db
      .prepare(
        'SELECT * FROM learning_sessions WHERE user_id = ? ORDER BY ended_at DESC, id DESC LIMIT 1'
      )
      .get(userId) as unknown as SessionRow | undefined
    return row ?? null
  }

  extendSession(id: number, endedAt: string, addSeconds: number): void {
    this.db
      .prepare(
        'UPDATE learning_sessions SET ended_at = ?, active_seconds = active_seconds + ? WHERE id = ?'
      )
      .run(endedAt, addSeconds, id)
  }

  insertSession(s: {
    userId: string
    language: Language | null
    startedAt: string
    endedAt: string
    activeSeconds: number
    localDate: string
  }): void {
    this.db
      .prepare(
        `INSERT INTO learning_sessions (user_id, language, started_at, ended_at, active_seconds, local_date)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(s.userId, s.language, s.startedAt, s.endedAt, s.activeSeconds, s.localDate)
  }

  addDaily(
    userId: string,
    localDate: string,
    delta: { activeSeconds?: number; lessonsCompleted?: number; questionsSolved?: number }
  ): void {
    const sec = delta.activeSeconds ?? 0
    const les = delta.lessonsCompleted ?? 0
    const q = delta.questionsSolved ?? 0
    this.db
      .prepare(
        `INSERT INTO daily_activity (user_id, local_date, active_seconds, lessons_completed, questions_solved)
         VALUES (?, ?, MAX(?, 0), MAX(?, 0), MAX(?, 0))
         ON CONFLICT(user_id, local_date) DO UPDATE SET
           active_seconds = MAX(active_seconds + ?, 0),
           lessons_completed = MAX(lessons_completed + ?, 0),
           questions_solved = MAX(questions_solved + ?, 0)`
      )
      .run(userId, localDate, sec, les, q, sec, les, q)
  }

  listDaily(userId: string): DailyRow[] {
    return this.db
      .prepare(
        'SELECT local_date, active_seconds, lessons_completed, questions_solved FROM daily_activity WHERE user_id = ? ORDER BY local_date'
      )
      .all(userId) as unknown as DailyRow[]
  }

  totalActiveSeconds(userId: string): number {
    const row = this.db
      .prepare(
        'SELECT COALESCE(SUM(active_seconds), 0) AS total FROM daily_activity WHERE user_id = ?'
      )
      .get(userId)
    return Number(row?.total ?? 0)
  }
}
