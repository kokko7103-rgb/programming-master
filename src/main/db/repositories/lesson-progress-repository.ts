import type { Db } from '../database'
import type { LessonProgressRecord, LessonStatus } from '@shared/types'

interface ProgressRow {
  lesson_id: string
  status: 'in_progress' | 'completed'
  started_at: string
  completed_at: string | null
  last_viewed_at: string
}

function toRecord(row: ProgressRow): LessonProgressRecord {
  return {
    lessonId: row.lesson_id,
    status: row.status,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    lastViewedAt: row.last_viewed_at
  }
}

export function emptyProgress(lessonId: string): LessonProgressRecord {
  return { lessonId, status: 'not_started', startedAt: null, completedAt: null, lastViewedAt: null }
}

export class LessonProgressRepository {
  constructor(private readonly db: Db) {}

  get(userId: string, lessonId: string): LessonProgressRecord | null {
    const row = this.db
      .prepare('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?')
      .get(userId, lessonId) as unknown as ProgressRow | undefined
    return row ? toRecord(row) : null
  }

  listAll(userId: string): LessonProgressRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM lesson_progress WHERE user_id = ? ORDER BY last_viewed_at DESC')
      .all(userId) as unknown as ProgressRow[]
    return rows.map(toRecord)
  }

  /** 閲覧を記録する。初めてなら「学習中」として作る */
  touch(userId: string, lessonId: string, nowIso: string): void {
    this.db
      .prepare(
        `INSERT INTO lesson_progress (user_id, lesson_id, status, started_at, last_viewed_at)
         VALUES (?, ?, 'in_progress', ?, ?)
         ON CONFLICT(user_id, lesson_id) DO UPDATE SET last_viewed_at = excluded.last_viewed_at`
      )
      .run(userId, lessonId, nowIso, nowIso)
  }

  setStatus(
    userId: string,
    lessonId: string,
    status: Exclude<LessonStatus, 'not_started'>,
    completedAt: string | null,
    nowIso: string
  ): void {
    this.db
      .prepare(
        `INSERT INTO lesson_progress (user_id, lesson_id, status, started_at, completed_at, last_viewed_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, lesson_id) DO UPDATE SET
           status = excluded.status,
           completed_at = excluded.completed_at,
           last_viewed_at = excluded.last_viewed_at`
      )
      .run(userId, lessonId, status, nowIso, completedAt, nowIso)
  }
}
