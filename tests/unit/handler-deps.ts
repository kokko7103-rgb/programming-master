/** IPC のテストで使う、Phase 3 のサービス（ダイアログは取り消したことにする） */
import type { ContentService } from '../../src/main/content/content-service'
import type { Db } from '../../src/main/db/database'
import type { FileDialogs } from '../../src/main/ipc/handlers'
import type { ActivityService } from '../../src/main/services/activity-service'
import { AnalyticsService } from '../../src/main/services/analytics-service'
import { BackupService } from '../../src/main/services/backup-service'
import { GamificationService } from '../../src/main/services/gamification-service'

export function phase3Deps(
  db: Db,
  content: ContentService,
  activity: ActivityService,
  dialogs: FileDialogs = {
    chooseSavePath: () => Promise.resolve(null),
    chooseOpenPath: () => Promise.resolve(null)
  }
) {
  return {
    gamification: new GamificationService(db, content, activity),
    analytics: new AnalyticsService(db, content, activity),
    backup: new BackupService(db),
    dialogs
  }
}
