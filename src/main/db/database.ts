import { DatabaseSync } from 'node:sqlite'
import { runMigrations } from './migrations'

export type Db = DatabaseSync

/** DB を開き、設定とマイグレーションを適用する。path に ':memory:' を渡すとテスト用のメモリ DB */
export function openDatabase(path: string): Db {
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true })
  if (path !== ':memory:') {
    // WAL: 書き込み中に異常終了しても DB が壊れにくい
    db.exec('PRAGMA journal_mode = WAL')
    db.exec('PRAGMA synchronous = NORMAL')
  }
  db.exec('PRAGMA busy_timeout = 3000')
  runMigrations(db)
  return db
}

/** fn をトランザクション内で実行する。例外が出たらロールバックする */
export function transaction<T>(db: Db, fn: () => T): T {
  if (db.isTransaction) return fn()
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
