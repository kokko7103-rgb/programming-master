import type { Db } from '../database'
import { parseStoredSettings } from '@shared/schemas'
import type { Language, UserProfile, UserSettings } from '@shared/types'

interface UserRow {
  id: string
  username: string
  primary_language: Language
  settings_json: string
  created_at: string
}

function toProfile(row: UserRow): UserProfile {
  let raw: unknown = {}
  try {
    raw = JSON.parse(row.settings_json)
  } catch {
    // 壊れた設定は既定値に戻す（parseStoredSettings が補う）
  }
  return {
    id: row.id,
    username: row.username,
    primaryLanguage: row.primary_language,
    createdAt: row.created_at,
    settings: parseStoredSettings(raw)
  }
}

export class UsersRepository {
  constructor(private readonly db: Db) {}

  list(): UserProfile[] {
    const rows = this.db
      .prepare('SELECT * FROM users ORDER BY created_at')
      .all() as unknown as UserRow[]
    return rows.map(toProfile)
  }

  get(id: string): UserProfile | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as
      UserRow | undefined
    return row ? toProfile(row) : null
  }

  insert(p: UserProfile): void {
    this.db
      .prepare(
        'INSERT INTO users (id, username, primary_language, settings_json, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(p.id, p.username, p.primaryLanguage, JSON.stringify(p.settings), p.createdAt)
  }

  update(id: string, fields: { username: string; settings: UserSettings }): void {
    this.db
      .prepare('UPDATE users SET username = ?, settings_json = ? WHERE id = ?')
      .run(fields.username, JSON.stringify(fields.settings), id)
  }
}

export class AppStateRepository {
  constructor(private readonly db: Db) {}

  get(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM app_state WHERE key = ?').get(key)
    return row ? String(row.value) : null
  }

  set(key: string, value: string): void {
    this.db
      .prepare(
        'INSERT INTO app_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(key, value)
  }
}
