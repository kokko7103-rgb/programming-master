import type { Db } from '../database'

export type XpSource = 'lesson' | 'question' | 'review' | 'mission' | 'project'

export interface XpEventRow {
  id: number
  source_type: XpSource
  source_id: string
  amount: number
  created_at: string
  local_date: string
}

export interface MissionRow {
  local_date: string
  mission_id: string
  position: number
  title: string
  metric: string
  target: number
  progress: number
  completed_at: string | null
}

export interface AchievementRow {
  achievement_id: string
  unlocked_at: string
}

/** XP の台帳・実績・デイリーミッション（SQL だけを書き、規則の判断はサービスで行う） */
export class GamificationRepository {
  constructor(private readonly db: Db) {}

  // ---- XP ----

  /** XP を記録する。同じ出どころが既にあれば何もせず false を返す（二重付与しない） */
  addXp(e: {
    userId: string
    sourceType: XpSource
    sourceId: string
    amount: number
    createdAt: string
    localDate: string
  }): boolean {
    const r = this.db
      .prepare(
        `INSERT INTO xp_events (user_id, source_type, source_id, amount, created_at, local_date)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, source_type, source_id) DO NOTHING`
      )
      .run(e.userId, e.sourceType, e.sourceId, e.amount, e.createdAt, e.localDate)
    return Number(r.changes) > 0
  }

  totalXp(userId: string): number {
    const row = this.db
      .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM xp_events WHERE user_id = ?')
      .get(userId)
    return Number(row?.total ?? 0)
  }

  xpByDate(userId: string): Map<string, number> {
    const rows = this.db
      .prepare(
        'SELECT local_date, SUM(amount) AS total FROM xp_events WHERE user_id = ? GROUP BY local_date'
      )
      .all(userId)
    return new Map(rows.map((r) => [String(r.local_date), Number(r.total)]))
  }

  countXpEvents(userId: string, sourceType: XpSource, localDate: string): number {
    const row = this.db
      .prepare(
        'SELECT COUNT(*) AS n FROM xp_events WHERE user_id = ? AND source_type = ? AND local_date = ?'
      )
      .get(userId, sourceType, localDate)
    return Number(row?.n ?? 0)
  }

  // ---- 実績 ----

  listAchievements(userId: string): AchievementRow[] {
    return this.db
      .prepare(
        'SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = ? ORDER BY unlocked_at'
      )
      .all(userId) as unknown as AchievementRow[]
  }

  /** 実績を記録する。既に獲得していれば false */
  unlock(userId: string, achievementId: string, at: string): boolean {
    const r = this.db
      .prepare(
        `INSERT INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)
         ON CONFLICT (user_id, achievement_id) DO NOTHING`
      )
      .run(userId, achievementId, at)
    return Number(r.changes) > 0
  }

  // ---- デイリーミッション ----

  listMissions(userId: string, localDate: string): MissionRow[] {
    return this.db
      .prepare(
        'SELECT * FROM daily_missions WHERE user_id = ? AND local_date = ? ORDER BY position'
      )
      .all(userId, localDate) as unknown as MissionRow[]
  }

  listAllMissions(userId: string): MissionRow[] {
    return this.db
      .prepare('SELECT * FROM daily_missions WHERE user_id = ? ORDER BY local_date, position')
      .all(userId) as unknown as MissionRow[]
  }

  insertMission(userId: string, m: Omit<MissionRow, 'progress' | 'completed_at'>): void {
    this.db
      .prepare(
        `INSERT INTO daily_missions (user_id, local_date, mission_id, position, title, metric, target)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, local_date, mission_id) DO NOTHING`
      )
      .run(userId, m.local_date, m.mission_id, m.position, m.title, m.metric, m.target)
  }

  updateMission(
    userId: string,
    localDate: string,
    missionId: string,
    progress: number,
    completedAt: string | null
  ): void {
    this.db
      .prepare(
        `UPDATE daily_missions SET progress = ?, completed_at = COALESCE(completed_at, ?)
         WHERE user_id = ? AND local_date = ? AND mission_id = ?`
      )
      .run(progress, completedAt, userId, localDate, missionId)
  }

  /** すべてのミッションを達成した日の数 */
  countCompletedMissionDays(userId: string): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM (
           SELECT local_date FROM daily_missions WHERE user_id = ?
           GROUP BY local_date HAVING COUNT(*) > 0 AND COUNT(*) = COUNT(completed_at)
         )`
      )
      .get(userId)
    return Number(row?.n ?? 0)
  }

  // ---- 集計に使う、提出の記録 ----

  /** その日に正解した問題（重複なし） */
  correctQuestionsOn(userId: string, localDate: string): string[] {
    return this.db
      .prepare(
        'SELECT DISTINCT question_id FROM submissions WHERE user_id = ? AND local_date = ? AND is_correct = 1'
      )
      .all(userId, localDate)
      .map((r) => String(r.question_id))
  }

  /** その日に採点した問題（提出 1 回ごとに 1 件） */
  submissionsOn(userId: string, localDate: string): string[] {
    return this.db
      .prepare('SELECT question_id FROM submissions WHERE user_id = ? AND local_date = ?')
      .all(userId, localDate)
      .map((r) => String(r.question_id))
  }

  /** 問題ごとの最初の提出が正解だったか（id は記録順に増える） */
  firstSubmissions(
    userId: string
  ): { question_id: string; is_correct: number; submitted_at: string }[] {
    return this.db
      .prepare(
        `SELECT question_id, is_correct, submitted_at FROM submissions
         WHERE id IN (SELECT MIN(id) FROM submissions WHERE user_id = ? GROUP BY question_id)`
      )
      .all(userId) as unknown as { question_id: string; is_correct: number; submitted_at: string }[]
  }

  /** 完成させた教材のプロジェクト（Phase 4） */
  completedProjects(
    userId: string
  ): { project_id: string; solution_viewed_at: string | null; completed_at: string }[] {
    return this.db
      .prepare(
        `SELECT project_id, solution_viewed_at, completed_at FROM user_projects
         WHERE user_id = ? AND project_id IS NOT NULL AND status = 'completed'`
      )
      .all(userId) as unknown as {
      project_id: string
      solution_viewed_at: string | null
      completed_at: string
    }[]
  }

  completedProjectIds(userId: string): string[] {
    return this.completedProjects(userId).map((r) => r.project_id)
  }

  /** 初めて正解するより前に採点した回数（問題ごと） */
  attemptsBeforeFirstCorrect(userId: string): Map<string, number> {
    const rows = this.db
      .prepare(
        `SELECT s.question_id AS question_id, COUNT(*) AS n FROM submissions s
         JOIN question_stats q ON q.user_id = s.user_id AND q.question_id = s.question_id
         WHERE s.user_id = ? AND q.first_correct_at IS NOT NULL AND s.submitted_at < q.first_correct_at
         GROUP BY s.question_id`
      )
      .all(userId)
    return new Map(rows.map((r) => [String(r.question_id), Number(r.n)]))
  }

  /** 直近の誤答の回数（問題ごと） */
  wrongSince(userId: string, sinceDate: string): Map<string, number> {
    const rows = this.db
      .prepare(
        `SELECT question_id, COUNT(*) AS n FROM submissions
         WHERE user_id = ? AND is_correct = 0 AND local_date >= ? GROUP BY question_id`
      )
      .all(userId, sinceDate)
    return new Map(rows.map((r) => [String(r.question_id), Number(r.n)]))
  }

  /** 学習履歴用：期間内の提出を、日付と問題ごとにまとめたもの */
  submissionsByDay(
    userId: string,
    sinceDate: string
  ): {
    local_date: string
    question_id: string
    attempts: number
    correct: number
    last_at: string
  }[] {
    return this.db
      .prepare(
        `SELECT local_date, question_id, COUNT(*) AS attempts, SUM(is_correct) AS correct,
                MAX(submitted_at) AS last_at
         FROM submissions WHERE user_id = ? AND local_date >= ?
         GROUP BY local_date, question_id`
      )
      .all(userId, sinceDate)
      .map((r) => ({
        local_date: String(r.local_date),
        question_id: String(r.question_id),
        attempts: Number(r.attempts),
        correct: Number(r.correct),
        last_at: String(r.last_at)
      }))
  }

  /** 言語ごとの学習時間（learning_sessions の language） */
  activeSecondsByLanguage(userId: string): Map<string, number> {
    const rows = this.db
      .prepare(
        `SELECT language, SUM(active_seconds) AS total FROM learning_sessions
         WHERE user_id = ? AND language IS NOT NULL GROUP BY language`
      )
      .all(userId)
    return new Map(rows.map((r) => [String(r.language), Number(r.total)]))
  }
}
