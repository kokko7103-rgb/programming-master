import type { Db } from '../database'

export interface ProjectRow {
  id: string
  project_id: string | null
  title: string
  language: 'python' | 'java' | 'css'
  status: 'in_progress' | 'completed'
  solution_viewed_at: string | null
  created_at: string
  updated_at: string
  completed_at: string | null
}

export interface ProjectFileRow {
  path: string
  content: string
  updated_at: string
}

export interface ProjectCheckRow {
  check_id: string
  passed: number
  checked_at: string
}

const PROJECT_COLUMNS =
  'id, project_id, title, language, status, solution_viewed_at, created_at, updated_at, completed_at'

/** プロジェクト制作（Phase 4）。SQL だけを書き、規則の判断はサービスで行う */
export class ProjectRepository {
  constructor(private readonly db: Db) {}

  insert(userId: string, row: ProjectRow): void {
    this.db
      .prepare(
        `INSERT INTO user_projects (user_id, ${PROJECT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        row.id,
        row.project_id,
        row.title,
        row.language,
        row.status,
        row.solution_viewed_at,
        row.created_at,
        row.updated_at,
        row.completed_at
      )
  }

  get(userId: string, id: string): ProjectRow | null {
    const row = this.db
      .prepare(`SELECT ${PROJECT_COLUMNS} FROM user_projects WHERE user_id = ? AND id = ?`)
      .get(userId, id)
    return (row as unknown as ProjectRow | undefined) ?? null
  }

  findGuided(userId: string, projectId: string): ProjectRow | null {
    const row = this.db
      .prepare(`SELECT ${PROJECT_COLUMNS} FROM user_projects WHERE user_id = ? AND project_id = ?`)
      .get(userId, projectId)
    return (row as unknown as ProjectRow | undefined) ?? null
  }

  /** 新しく更新した順 */
  list(userId: string): ProjectRow[] {
    return this.db
      .prepare(
        `SELECT ${PROJECT_COLUMNS} FROM user_projects WHERE user_id = ? ORDER BY updated_at DESC, rowid DESC`
      )
      .all(userId) as unknown as ProjectRow[]
  }

  countFree(userId: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM user_projects WHERE user_id = ? AND project_id IS NULL')
      .get(userId) as { n: number }
    return row.n
  }

  fileCounts(userId: string): Map<string, number> {
    const rows = this.db
      .prepare(
        'SELECT user_project_id AS id, COUNT(*) AS n FROM project_files WHERE user_id = ? GROUP BY user_project_id'
      )
      .all(userId) as { id: string; n: number }[]
    return new Map(rows.map((r) => [r.id, r.n]))
  }

  setTitle(userId: string, id: string, title: string, at: string): void {
    this.db
      .prepare('UPDATE user_projects SET title = ?, updated_at = ? WHERE user_id = ? AND id = ?')
      .run(title, at, userId, id)
  }

  touch(userId: string, id: string, at: string): void {
    this.db
      .prepare('UPDATE user_projects SET updated_at = ? WHERE user_id = ? AND id = ?')
      .run(at, userId, id)
  }

  markCompleted(userId: string, id: string, at: string): void {
    this.db
      .prepare(
        `UPDATE user_projects SET status = 'completed', completed_at = ?, updated_at = ?
         WHERE user_id = ? AND id = ?`
      )
      .run(at, at, userId, id)
  }

  markSolutionViewed(userId: string, id: string, at: string): void {
    this.db
      .prepare(
        `UPDATE user_projects SET solution_viewed_at = COALESCE(solution_viewed_at, ?)
         WHERE user_id = ? AND id = ?`
      )
      .run(at, userId, id)
  }

  delete(userId: string, id: string): void {
    this.db.prepare('DELETE FROM user_projects WHERE user_id = ? AND id = ?').run(userId, id)
  }

  // ---------- ファイル ----------

  listFiles(userId: string, id: string): ProjectFileRow[] {
    return this.db
      .prepare(
        'SELECT path, content, updated_at FROM project_files WHERE user_id = ? AND user_project_id = ? ORDER BY rowid'
      )
      .all(userId, id) as unknown as ProjectFileRow[]
  }

  /** ファイルをまとめて置き換える（無くなったファイルは消す。並び順は渡した順） */
  replaceFiles(
    userId: string,
    id: string,
    files: { path: string; content: string }[],
    at: string
  ): void {
    const current = this.listFiles(userId, id)
    const same =
      current.length === files.length &&
      files.every((f, i) => current[i]!.path === f.path && current[i]!.content === f.content)
    if (same) return
    this.db
      .prepare('DELETE FROM project_files WHERE user_id = ? AND user_project_id = ?')
      .run(userId, id)
    const insert = this.db.prepare(
      'INSERT INTO project_files (user_id, user_project_id, path, content, updated_at) VALUES (?, ?, ?, ?, ?)'
    )
    for (const f of files) insert.run(userId, id, f.path, f.content, at)
    this.touch(userId, id, at)
  }

  // ---------- 確かめた結果 ----------

  listChecks(userId: string, id: string): ProjectCheckRow[] {
    return this.db
      .prepare(
        'SELECT check_id, passed, checked_at FROM project_checks WHERE user_id = ? AND user_project_id = ?'
      )
      .all(userId, id) as unknown as ProjectCheckRow[]
  }

  setCheck(userId: string, id: string, checkId: string, passed: boolean, at: string): void {
    this.db
      .prepare(
        `INSERT INTO project_checks (user_id, user_project_id, check_id, passed, checked_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (user_id, user_project_id, check_id)
         DO UPDATE SET passed = excluded.passed, checked_at = excluded.checked_at`
      )
      .run(userId, id, checkId, passed ? 1 : 0, at)
  }

  clearChecks(userId: string, id: string): void {
    this.db
      .prepare('DELETE FROM project_checks WHERE user_id = ? AND user_project_id = ?')
      .run(userId, id)
  }
}
