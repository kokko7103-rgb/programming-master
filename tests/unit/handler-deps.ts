/** IPC のテストで使う、Phase 3 以降のサービス（ダイアログは取り消したことにする） */
import type { ContentService } from '../../src/main/content/content-service'
import type { Db } from '../../src/main/db/database'
import type { FileDialogs } from '../../src/main/ipc/handlers'
import type { ActivityService } from '../../src/main/services/activity-service'
import { AnalyticsService } from '../../src/main/services/analytics-service'
import { BackupService } from '../../src/main/services/backup-service'
import { GamificationService } from '../../src/main/services/gamification-service'
import { ProjectService } from '../../src/main/services/project-service'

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
    dialogs
  }
}
