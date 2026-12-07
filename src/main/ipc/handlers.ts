import type { z } from 'zod'
import type { ContentService } from '../content/content-service'
import type { ActivityService } from '../services/activity-service'
import type { ProfileService } from '../services/profile-service'
import type { ProgressService } from '../services/progress-service'
import type { IpcChannel, IpcOutputs, ipcInputSchemas } from '@shared/ipc-contract'
import type { AppInfo, UserProfile } from '@shared/types'

type ParsedInput<C extends IpcChannel> = (typeof ipcInputSchemas)[C] extends z.ZodType
  ? z.output<(typeof ipcInputSchemas)[C]>
  : undefined

export type IpcHandlers = {
  [C in IpcChannel]: (input: ParsedInput<C>) => IpcOutputs[C] | Promise<IpcOutputs[C]>
}

export interface HandlerDeps {
  content: ContentService
  profiles: ProfileService
  progress: ProgressService
  activity: ActivityService
  appInfo: () => AppInfo
  /** テーマなど、main 側に反映が必要な設定が変わったとき */
  onProfileChanged?: (profile: UserProfile) => void
}

/** IPC チャンネル → サービス呼び出し。入力は登録側（register.ts）で検証済み */
export function createHandlers(d: HandlerDeps): IpcHandlers {
  const active = () => d.profiles.requireActive()
  const changed = (p: UserProfile) => {
    d.onProfileChanged?.(p)
    return p
  }
  return {
    'app:getInfo': () => d.appInfo(),
    'content:getCatalog': () => d.content.getCatalog(),
    'content:getLesson': ({ lessonId }) => d.content.getLesson(lessonId),
    'profiles:list': () => d.profiles.list(),
    'profiles:getActive': () => d.profiles.getActive(),
    'profiles:create': (input) => changed(d.profiles.create(input)),
    'profiles:switch': ({ profileId }) => changed(d.profiles.switchTo(profileId)),
    'profiles:update': (input) => changed(d.profiles.updateActive(input)),
    'progress:getOverview': () => d.progress.overview(active()),
    'progress:getLesson': ({ lessonId }) => d.progress.get(active(), lessonId),
    'progress:markViewed': ({ lessonId }) => d.progress.markViewed(active(), lessonId),
    'progress:setCompleted': ({ lessonId, completed }) =>
      d.progress.setCompleted(active(), lessonId, completed),
    'activity:record': ({ seconds, language }) => d.activity.record(active(), seconds, language),
    'activity:getSummary': () => d.activity.summary(active())
  }
}
