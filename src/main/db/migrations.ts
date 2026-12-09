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
  },
  {
    version: 2,
    name: 'phase2_exercises',
    sql: `
      -- 採点の記録（1 回の提出ごとに 1 行）
      CREATE TABLE submissions (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question_id     TEXT NOT NULL,
        content_version TEXT NOT NULL,
        answer_json     TEXT NOT NULL,
        is_correct      INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
        score           REAL NOT NULL CHECK (score >= 0 AND score <= 1),
        result_json     TEXT NOT NULL,
        duration_ms     INTEGER NOT NULL DEFAULT 0,
        submitted_at    TEXT NOT NULL,
        local_date      TEXT NOT NULL
      );
      CREATE INDEX idx_submissions_question ON submissions (user_id, question_id, submitted_at DESC);

      -- 問題ごとの集計（正答率を毎回数え直さないためのキャッシュ）
      CREATE TABLE question_stats (
        user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question_id        TEXT NOT NULL,
        attempts           INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        correct_count      INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
        first_correct_at   TEXT,
        last_attempt_at    TEXT NOT NULL,
        solution_viewed_at TEXT,
        PRIMARY KEY (user_id, question_id)
      );

      -- 間違えた問題の復習（ライトナー方式：正解するたびに間隔を 1 → 3 → 7 → 14 日と延ばす）
      CREATE TABLE review_items (
        user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question_id    TEXT NOT NULL,
        box            INTEGER NOT NULL DEFAULT 1 CHECK (box BETWEEN 1 AND 5),
        wrong_count    INTEGER NOT NULL DEFAULT 0 CHECK (wrong_count >= 0),
        next_review_on TEXT NOT NULL,
        status         TEXT NOT NULL CHECK (status IN ('learning', 'mastered')),
        updated_at     TEXT NOT NULL,
        PRIMARY KEY (user_id, question_id)
      );
      CREATE INDEX idx_review_due ON review_items (user_id, status, next_review_on);

      -- エディタの自動保存（提出とは別）
      CREATE TABLE code_drafts (
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        target_id  TEXT NOT NULL,
        path       TEXT NOT NULL,
        content    TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, target_id, path)
      );

      ALTER TABLE daily_activity
        ADD COLUMN questions_solved INTEGER NOT NULL DEFAULT 0 CHECK (questions_solved >= 0);
    `
  },
  {
    version: 3,
    name: 'phase3_gamification',
    sql: `
      -- XP の台帳。合計は保存せず、ここから計算する。
      -- 同じ出どころ（source_type, source_id）には 1 回しか付与しない（二重付与の防止）
      CREATE TABLE xp_events (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        source_type TEXT NOT NULL CHECK (source_type IN ('lesson', 'question', 'review', 'mission', 'project')),
        source_id   TEXT NOT NULL,
        amount      INTEGER NOT NULL CHECK (amount > 0),
        created_at  TEXT NOT NULL,
        local_date  TEXT NOT NULL,
        UNIQUE (user_id, source_type, source_id)
      );
      CREATE INDEX idx_xp_events_date ON xp_events (user_id, local_date);

      -- 獲得した実績（定義は content/achievements.yaml）
      CREATE TABLE user_achievements (
        user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        achievement_id TEXT NOT NULL,
        unlocked_at    TEXT NOT NULL,
        PRIMARY KEY (user_id, achievement_id)
      );

      -- その日のデイリーミッション（テンプレートは content/missions.yaml）。
      -- 学習日の最初に選んで固定し、表示用の文と目標の数もここに残す
      CREATE TABLE daily_missions (
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        local_date   TEXT NOT NULL,
        mission_id   TEXT NOT NULL,
        position     INTEGER NOT NULL,
        title        TEXT NOT NULL,
        metric       TEXT NOT NULL,
        target       INTEGER NOT NULL CHECK (target > 0),
        progress     INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
        completed_at TEXT,
        PRIMARY KEY (user_id, local_date, mission_id)
      );

      CREATE INDEX idx_submissions_date ON submissions (user_id, local_date);
    `
  },
  {
    version: 4,
    name: 'projects',
    sql: `
      -- 学習者のプロジェクト（Phase 4）。教材のプロジェクトに取り組んだもの（project_id あり）と自由制作（NULL）。
      -- id はプロフィールごとに一意（バックアップを別のプロフィールとして読み込んでも、そのまま使える）
      CREATE TABLE user_projects (
        user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id                 TEXT NOT NULL,
        project_id         TEXT,
        title              TEXT NOT NULL,
        language           TEXT NOT NULL CHECK (language IN ('python', 'java', 'css')),
        status             TEXT NOT NULL CHECK (status IN ('in_progress', 'completed')),
        solution_viewed_at TEXT,
        created_at         TEXT NOT NULL,
        updated_at         TEXT NOT NULL,
        completed_at       TEXT,
        PRIMARY KEY (user_id, id)
      );
      -- 教材のプロジェクトは、プロフィールごとに 1 つだけ
      CREATE UNIQUE INDEX idx_user_projects_guided
        ON user_projects (user_id, project_id) WHERE project_id IS NOT NULL;

      CREATE TABLE project_files (
        user_id         TEXT NOT NULL,
        user_project_id TEXT NOT NULL,
        path            TEXT NOT NULL,
        content         TEXT NOT NULL,
        updated_at      TEXT NOT NULL,
        PRIMARY KEY (user_id, user_project_id, path),
        FOREIGN KEY (user_id, user_project_id)
          REFERENCES user_projects (user_id, id) ON DELETE CASCADE
      );

      -- 確かめた結果。check_id は「step:手順の ID」（テストの合否）か「self:番号」（自分で確かめる項目）
      CREATE TABLE project_checks (
        user_id         TEXT NOT NULL,
        user_project_id TEXT NOT NULL,
        check_id        TEXT NOT NULL,
        passed          INTEGER NOT NULL CHECK (passed IN (0, 1)),
        checked_at      TEXT NOT NULL,
        PRIMARY KEY (user_id, user_project_id, check_id),
        FOREIGN KEY (user_id, user_project_id)
          REFERENCES user_projects (user_id, id) ON DELETE CASCADE
      );
    `
  },
  {
    version: 5,
    name: 'ai_tutor',
    sql: `
      -- AI 講師への問い合わせ（Phase 5）。ヒントの段階と、今月の利用回数の表示に使う。
      -- 質問の文章・コード・回答は保存しない（何を送ったかの記録は、種類と対象だけ）。
      -- target_id は、問題は問題の ID、プロジェクトは「作品の ID:手順の ID」、コードを試す画面は言語
      CREATE TABLE ai_requests (
        user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id            TEXT NOT NULL,
        kind          TEXT NOT NULL
          CHECK (kind IN ('hint', 'error', 'explain', 'ask', 'answer', 'generate', 'advice')),
        target_type   TEXT NOT NULL
          CHECK (target_type IN ('question', 'project', 'playground', 'progress')),
        target_id     TEXT NOT NULL,
        level         INTEGER NOT NULL DEFAULT 0 CHECK (level >= 0),
        status        TEXT NOT NULL CHECK (status IN ('started', 'ok', 'error', 'canceled')),
        input_tokens  INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
        output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
        created_at    TEXT NOT NULL,
        local_date    TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      CREATE INDEX idx_ai_requests_target ON ai_requests (user_id, target_type, target_id);
      CREATE INDEX idx_ai_requests_date ON ai_requests (user_id, local_date);

      -- AI が作った練習問題（類似問題）。pending は画面で確かめる前、rejected は確かめて不合格だったもの
      CREATE TABLE ai_questions (
        user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id                 TEXT NOT NULL,
        source_question_id TEXT NOT NULL,
        language           TEXT NOT NULL CHECK (language IN ('python', 'java')),
        title              TEXT NOT NULL,
        prompt_md          TEXT NOT NULL,
        hints_json         TEXT NOT NULL,
        entry              TEXT NOT NULL,
        starter            TEXT NOT NULL,
        solution           TEXT NOT NULL,
        tests_json         TEXT NOT NULL,
        explanation        TEXT NOT NULL,
        status             TEXT NOT NULL CHECK (status IN ('pending', 'ready', 'rejected')),
        attempts           INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        last_code          TEXT,
        solved_at          TEXT,
        solution_viewed_at TEXT,
        created_at         TEXT NOT NULL,
        PRIMARY KEY (user_id, id)
      );
      CREATE INDEX idx_ai_questions_recent ON ai_questions (user_id, created_at DESC);

      -- 最後に作った学習アドバイス（プロフィールごとに 1 つ）
      CREATE TABLE ai_advice (
        user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        json       TEXT NOT NULL,
        created_at TEXT NOT NULL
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
