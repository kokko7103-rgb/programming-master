/**
 * 学習データのバックアップ（書き出しと読み込み）。docs/design.md §5-3。
 *
 *  - 書き出し：選択中のプロフィールと、その学習データ（全テーブル）を 1 つの JSON ファイルにする
 *  - 読み込み：ファイルを検証してから内容を見せ（prepareImport）、確認されたら 1 つのトランザクションで入れる（applyImport）
 *    同じプロフィールがあれば「上書き」か「別のプロフィールとして読み込む」を選ぶ
 *  - 新しいバージョンのアプリで作ったファイルは読み込まない
 */
import { randomUUID } from 'node:crypto'
import { readFile, rename, stat, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { transaction, type Db } from '../db/database'
import { MIGRATIONS } from '../db/migrations'
import { UsersRepository } from '../db/repositories/users-repository'
import { AppError } from '../errors'
import { LanguageSchema, parseStoredSettings, UsernameSchema } from '@shared/schemas'
import type { BackupPreview, UserProfile } from '@shared/types'

export const BACKUP_FORMAT = 'code-quest-backup'
export const BACKUP_FORMAT_VERSION = 1
const MAX_FILE_BYTES = 100 * 1024 * 1024

type ColumnType = 'text' | 'text?' | 'int' | 'int?' | 'real'

/**
 * 書き出すテーブルと列（user_id と自動採番の id は除く。読み込むときに付け直す）。
 * 古いバージョンのファイルに無いテーブルは空として読み込む。入れる順番はここに並べた順
 */
const TABLES = {
  lesson_progress: {
    lesson_id: 'text',
    status: 'text',
    started_at: 'text',
    completed_at: 'text?',
    last_viewed_at: 'text'
  },
  learning_sessions: {
    language: 'text?',
    started_at: 'text',
    ended_at: 'text',
    active_seconds: 'int',
    local_date: 'text'
  },
  daily_activity: {
    local_date: 'text',
    active_seconds: 'int',
    lessons_completed: 'int',
    questions_solved: 'int'
  },
  submissions: {
    question_id: 'text',
    content_version: 'text',
    answer_json: 'text',
    is_correct: 'int',
    score: 'real',
    result_json: 'text',
    duration_ms: 'int',
    submitted_at: 'text',
    local_date: 'text'
  },
  question_stats: {
    question_id: 'text',
    attempts: 'int',
    correct_count: 'int',
    first_correct_at: 'text?',
    last_attempt_at: 'text',
    solution_viewed_at: 'text?'
  },
  review_items: {
    question_id: 'text',
    box: 'int',
    wrong_count: 'int',
    next_review_on: 'text',
    status: 'text',
    updated_at: 'text'
  },
  code_drafts: { target_id: 'text', path: 'text', content: 'text', updated_at: 'text' },
  xp_events: {
    source_type: 'text',
    source_id: 'text',
    amount: 'int',
    created_at: 'text',
    local_date: 'text'
  },
  user_achievements: { achievement_id: 'text', unlocked_at: 'text' },
  daily_missions: {
    local_date: 'text',
    mission_id: 'text',
    position: 'int',
    title: 'text',
    metric: 'text',
    target: 'int',
    progress: 'int',
    completed_at: 'text?'
  },
  // Phase 4。user_projects を先に入れる（project_files・project_checks が参照する）
  user_projects: {
    id: 'text',
    project_id: 'text?',
    title: 'text',
    language: 'text',
    status: 'text',
    solution_viewed_at: 'text?',
    created_at: 'text',
    updated_at: 'text',
    completed_at: 'text?'
  },
  project_files: { user_project_id: 'text', path: 'text', content: 'text', updated_at: 'text' },
  project_checks: {
    user_project_id: 'text',
    check_id: 'text',
    passed: 'int',
    checked_at: 'text'
  },
  // Phase 5。API キーは DB に無いので、バックアップにも入らない
  ai_requests: {
    id: 'text',
    kind: 'text',
    target_type: 'text',
    target_id: 'text',
    level: 'int',
    status: 'text',
    input_tokens: 'int',
    output_tokens: 'int',
    created_at: 'text',
    local_date: 'text'
  },
  ai_questions: {
    id: 'text',
    source_question_id: 'text',
    language: 'text',
    title: 'text',
    prompt_md: 'text',
    hints_json: 'text',
    entry: 'text',
    starter: 'text',
    solution: 'text',
    tests_json: 'text',
    explanation: 'text',
    status: 'text',
    attempts: 'int',
    last_code: 'text?',
    solved_at: 'text?',
    solution_viewed_at: 'text?',
    created_at: 'text'
  },
  ai_advice: { json: 'text', created_at: 'text' }
} as const satisfies Record<string, Record<string, ColumnType>>

type TableName = keyof typeof TABLES
type Row = Record<string, string | number | null>

const COLUMN_SCHEMA: Record<ColumnType, z.ZodType> = {
  text: z.string().max(1_000_000),
  'text?': z.string().max(1_000_000).nullable(),
  int: z.number().int(),
  'int?': z.number().int().nullable(),
  real: z.number()
}

const DataSchema = z.object(
  Object.fromEntries(
    Object.entries(TABLES).map(([table, cols]) => [
      table,
      z
        .array(
          z
            .object(
              Object.fromEntries(
                Object.entries(cols).map(([c, t]) => [c, COLUMN_SCHEMA[t as ColumnType]])
              )
            )
            .strict()
        )
        .default([])
    ])
  ) as Record<TableName, z.ZodDefault<z.ZodArray<z.ZodObject<Record<string, z.ZodType>>>>>
)

const BackupFileSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.number().int().min(1),
  schemaVersion: z.number().int().min(1),
  appVersion: z.string().max(40),
  exportedAt: z.string().max(40),
  contentVersion: z.string().max(40),
  profile: z.object({
    id: z.string().uuid(),
    username: UsernameSchema,
    primaryLanguage: LanguageSchema,
    createdAt: z.string().max(40),
    settings: z.unknown()
  }),
  data: DataSchema
})
export type BackupFile = z.infer<typeof BackupFileSchema>

export class BackupService {
  private readonly users: UsersRepository
  /** 確認待ちの読み込み（1 件だけ持つ） */
  private pendingImport: { token: string; file: BackupFile } | null = null

  constructor(
    private readonly db: Db,
    private readonly now: () => Date = () => new Date()
  ) {
    this.users = new UsersRepository(db)
  }

  // ---------- 書き出し ----------

  exportData(user: UserProfile, meta: { appVersion: string; contentVersion: string }): BackupFile {
    const data = {} as Record<TableName, Row[]>
    for (const [table, cols] of Object.entries(TABLES) as [
      TableName,
      Record<string, ColumnType>
    ][]) {
      const names = Object.keys(cols)
      data[table] = this.db
        .prepare(`SELECT ${names.join(', ')} FROM ${table} WHERE user_id = ? ORDER BY rowid`)
        .all(user.id)
        .map((r) => Object.fromEntries(names.map((n) => [n, r[n] as string | number | null])))
    }
    return {
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: Math.max(...MIGRATIONS.map((m) => m.version)),
      appVersion: meta.appVersion,
      exportedAt: this.now().toISOString(),
      contentVersion: meta.contentVersion,
      profile: {
        id: user.id,
        username: user.username,
        primaryLanguage: user.primaryLanguage,
        createdAt: user.createdAt,
        settings: user.settings
      },
      data
    }
  }

  /** ファイルに書き出す（途中で失敗しても、元のファイルを壊さないよう一時ファイルから置き換える） */
  async writeExport(
    user: UserProfile,
    path: string,
    meta: { appVersion: string; contentVersion: string }
  ): Promise<void> {
    const json = JSON.stringify(this.exportData(user, meta), null, 1)
    const tmp = `${path}.${randomUUID().slice(0, 8)}.tmp`
    try {
      await writeFile(tmp, json + '\n', 'utf8')
      await rename(tmp, path)
    } catch (e) {
      throw new AppError(
        'BACKUP_FAILED',
        `ファイルに書き出せませんでした（${e instanceof Error ? e.message : String(e)}）`
      )
    }
  }

  /** 書き出すファイルの名前の候補 */
  static defaultFileName(user: UserProfile, now: Date): string {
    const safe = user.username.replace(/[\\/:*?"<>|\s]/g, '_')
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    return `code-quest-${safe}-${ymd}.json`
  }

  // ---------- 読み込み ----------

  /** 内容を検証して、読み込む前の確認に使う情報を返す */
  parse(raw: unknown): BackupFile {
    const head = z
      .object({ format: z.string(), formatVersion: z.number(), schemaVersion: z.number() })
      .safeParse(raw)
    if (!head.success || head.data.format !== BACKUP_FORMAT) {
      throw new AppError('INVALID_BACKUP', 'CODE QUEST のバックアップファイルではありません。')
    }
    const latest = Math.max(...MIGRATIONS.map((m) => m.version))
    if (head.data.formatVersion > BACKUP_FORMAT_VERSION || head.data.schemaVersion > latest) {
      throw new AppError(
        'INVALID_BACKUP',
        'このファイルは新しいバージョンの CODE QUEST で作られています。アプリを更新してから読み込んでください。'
      )
    }
    const parsed = BackupFileSchema.safeParse(raw)
    if (!parsed.success) {
      const first = parsed.error.issues[0]
      throw new AppError(
        'INVALID_BACKUP',
        `バックアップファイルの内容が正しくありません（${first ? first.path.join('.') : ''}）。`
      )
    }
    return parsed.data
  }

  async prepareImport(path: string): Promise<BackupPreview> {
    let text: string
    try {
      const info = await stat(path)
      if (info.size > MAX_FILE_BYTES) {
        throw new AppError('INVALID_BACKUP', 'ファイルが大きすぎます（100 MB まで）。')
      }
      text = await readFile(path, 'utf8')
    } catch (e) {
      if (e instanceof AppError) throw e
      throw new AppError('INVALID_BACKUP', 'ファイルを読み込めませんでした。')
    }
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      throw new AppError('INVALID_BACKUP', 'CODE QUEST のバックアップファイルではありません。')
    }
    return this.preview(this.parse(raw))
  }

  preview(file: BackupFile): BackupPreview {
    const token = randomUUID()
    this.pendingImport = { token, file }
    const d = file.data
    return {
      token,
      username: file.profile.username,
      exportedAt: file.exportedAt,
      appVersion: file.appVersion,
      counts: {
        lessons: d.lesson_progress.filter((r) => r.status === 'completed').length,
        submissions: d.submissions.length,
        studyDays: d.daily_activity.length,
        achievements: d.user_achievements.length
      },
      sameProfileExists: this.users.get(file.profile.id) !== null
    }
  }

  /**
   * 確認済みの読み込みを実行し、読み込んだプロフィールの ID を返す。
   *  - overwrite：ファイルと同じ ID のプロフィールとして入れる（同じ ID があれば、その学習データを置き換える）
   *  - copy：新しい ID の別のプロフィールとして入れる
   */
  applyImport(token: string, mode: 'overwrite' | 'copy'): string {
    const pending = this.pendingImport
    if (!pending || pending.token !== token) {
      throw new AppError('INVALID_STATE', '読み込むファイルをもう一度選んでください。')
    }
    const { file } = pending
    const id = mode === 'copy' ? randomUUID() : file.profile.id
    try {
      transaction(this.db, () => {
        if (mode === 'overwrite') {
          // 学習データはすべて ON DELETE CASCADE で一緒に消える
          this.db.prepare('DELETE FROM users WHERE id = ?').run(id)
        }
        this.users.insert({
          id,
          username: file.profile.username,
          primaryLanguage: file.profile.primaryLanguage,
          createdAt: file.profile.createdAt,
          settings: parseStoredSettings(file.profile.settings)
        })
        for (const [table, cols] of Object.entries(TABLES) as [
          TableName,
          Record<string, ColumnType>
        ][]) {
          const names = Object.keys(cols)
          const stmt = this.db.prepare(
            `INSERT INTO ${table} (user_id, ${names.join(', ')}) VALUES (?, ${names.map(() => '?').join(', ')})`
          )
          for (const row of file.data[table] as Row[]) {
            stmt.run(id, ...names.map((n) => row[n] ?? null))
          }
        }
      })
    } catch (e) {
      if (e instanceof AppError) throw e
      throw new AppError(
        'INVALID_BACKUP',
        `バックアップファイルの内容が正しくないため、読み込めませんでした（${e instanceof Error ? e.message : String(e)}）。データは変更していません。`
      )
    }
    this.pendingImport = null
    return id
  }
}
