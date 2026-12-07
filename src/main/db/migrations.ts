import type { DatabaseSync } from 'node:sqlite'

/**
 * マイグレーション。一度リリースした項目は書き換えず、変更は新しい version を追加して行う。
 * 教材（コース・レッスン・問題）はこの DB に入れない（docs/design.md §5-1）。
 */
export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  {
    version: 1,
    name: 'phase1_initial',
    sql: `
      CREATE TABLE users (
        id               TEXT PRIMARY KEY,
        username         TEXT NOT NULL,
        primary_language TEXT NOT NULL CHECK (primary_language IN ('python', 'java', 'css')),
        settings_json    TEXT NOT NULL DEFAULT '{}',
        created_at       TEXT NOT NULL
      );

      CREATE TABLE app_state (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      -- 行が無いレッスンは「未着手」
      CREATE TABLE lesson_progress (
        user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        lesson_id      TEXT NOT NULL,
        status         TEXT NOT NULL CHECK (status IN ('in_progress', 'completed')),
        started_at     TEXT NOT NULL,
        completed_at   TEXT,
        last_viewed_at TEXT NOT NULL,
        PRIMARY KEY (user_id, lesson_id)
      );
      CREATE INDEX idx_lesson_progress_recent ON lesson_progress (user_id, last_viewed_at DESC);

      CREATE TABLE learning_sessions (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        language       TEXT CHECK (language IN ('python', 'java', 'css')),
        started_at     TEXT NOT NULL,
        ended_at       TEXT NOT NULL,
        active_seconds INTEGER NOT NULL DEFAULT 0 CHECK (active_seconds >= 0),
        local_date     TEXT NOT NULL
      );
      CREATE INDEX idx_learning_sessions_recent ON learning_sessions (user_id, ended_at DESC);

      CREATE TABLE daily_activity (
        user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        local_date        TEXT NOT NULL,
        active_seconds    INTEGER NOT NULL DEFAULT 0 CHECK (active_seconds >= 0),
        lessons_completed INTEGER NOT NULL DEFAULT 0 CHECK (lessons_completed >= 0),
        PRIMARY KEY (user_id, local_date)
      );
    `
  }
]

export function runMigrations(db: DatabaseSync): void {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`)
  const applied = new Set(
    db
      .prepare('SELECT version FROM schema_migrations')
      .all()
      .map((r) => Number(r.version))
  )
  const latestKnown = Math.max(...MIGRATIONS.map((m) => m.version))
  const newestApplied = Math.max(0, ...applied)
  if (newestApplied > latestKnown) {
    // 新しいバージョンのアプリで作られた DB を古いアプリで開いた
    throw new Error(
      `データベースのバージョン（${newestApplied}）がこのアプリ（${latestKnown}）より新しいため開けません。アプリを更新してください。`
    )
  }
  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(m.sql)
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        m.version,
        m.name,
        new Date().toISOString()
      )
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
}
