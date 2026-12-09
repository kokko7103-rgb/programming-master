/** IPC のテストで使う、Phase 3 以降のサービス（ダイアログは取り消したことにする） */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FakeTutor } from '../../src/main/ai/fake-tutor'
import { AiKeyStore } from '../../src/main/ai/key-store'
import type { AiTutor } from '../../src/main/ai/tutor'
import type { ContentService } from '../../src/main/content/content-service'
import type { Db } from '../../src/main/db/database'
import type { FileDialogs } from '../../src/main/ipc/handlers'
import type { ActivityService } from '../../src/main/services/activity-service'
import { AiService } from '../../src/main/services/ai-service'
import { AiStudyService } from '../../src/main/services/ai-study-service'
import { ExerciseService } from '../../src/main/services/exercise-service'
import { AnalyticsService } from '../../src/main/services/analytics-service'
import { BackupService } from '../../src/main/services/backup-service'
import { GamificationService } from '../../src/main/services/gamification-service'
import { ProjectService } from '../../src/main/services/project-service'
import type { AiStreamEvent } from '../../src/shared/ai'
import { emptyResult } from '../../src/shared/runner-types'

export function phase3Deps(
  db: Db,
  content: ContentService,
  activity: ActivityService,
  dialogs: FileDialogs = {
    chooseSavePath: () => Promise.resolve(null),
    chooseOpenPath: () => Promise.resolve(null),
    chooseDirectory: () => Promise.resolve(null)
  }
) {
  const gamification = new GamificationService(db, content, activity)
  return {
    gamification,
    analytics: new AnalyticsService(db, content, activity),
    backup: new BackupService(db),
    projects: new ProjectService(db, content, () => new Date(), gamification),
    dialogs,
    ...aiDeps(db, content, activity)
  }
}

/** テスト用の safeStorage（暗号化の代わりに印を付けるだけ） */
export function fakeSafeStorage(available = true, backend = 'gnome_libsecret') {
  return {
    isAsyncEncryptionAvailable: () => Promise.resolve(available),
    encryptStringAsync: (s: string) => Promise.resolve(Buffer.from(`enc:${s}`, 'utf8')),
    decryptStringAsync: (b: Buffer) => {
      const s = b.toString('utf8')
      if (!s.startsWith('enc:')) return Promise.reject(new Error('decrypt failed'))
      return Promise.resolve({ result: s.slice(4), shouldReEncrypt: false })
    },
    getSelectedStorageBackend: () => backend
  }
}

/** IPC のテストで使う、AI 講師のサービス（通信しない仮の AI と、一時フォルダの API キー） */
export function aiDeps(
  db: Db,
  content: ContentService,
  activity: ActivityService,
  options: { tutor?: AiTutor; emit?: (e: AiStreamEvent) => void; keyFile?: string } = {}
) {
  const exercises = new ExerciseService(db, content, activity)
  const projects = new ProjectService(db, content)
  const keyStore = new AiKeyStore(
    options.keyFile ?? join(mkdtempSync(join(tmpdir(), 'cq-ai-')), 'ai-key.bin'),
    fakeSafeStorage()
  )
  const ai = new AiService({
    db,
    content,
    exercises,
    projects,
    keyStore,
    tutor: options.tutor ?? new FakeTutor(),
    emit: options.emit ?? (() => undefined)
  })
  const aiStudy = new AiStudyService({
    db,
    ai,
    content,
    exercises,
    analytics: new AnalyticsService(db, content, activity),
    runJava: () =>
      Promise.resolve(emptyResult('unavailable', { notice: 'テストでは Java を使わない' }))
  })
  return { ai, aiStudy }
}
