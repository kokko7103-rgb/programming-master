import type { IpcChannel, IpcInput, IpcOutputs } from '@shared/ipc-contract'

/** main から返った想定内のエラー（画面にそのまま表示してよい） */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

async function call<C extends IpcChannel>(
  channel: C,
  ...args: IpcInput<C> extends undefined ? [] : [IpcInput<C>]
): Promise<IpcOutputs[C]> {
  const result = await window.codeQuest.invoke(channel, ...args)
  if (!result.ok) throw new ApiError(result.error.code, result.error.message)
  return result.data
}

/** 画面から使う API。DB やファイルには直接触れず、必ずここを通す */
export const api = {
  getAppInfo: () => call('app:getInfo'),
  getCatalog: () => call('content:getCatalog'),
  getLesson: (lessonId: string) => call('content:getLesson', { lessonId }),
  listProfiles: () => call('profiles:list'),
  getActiveProfile: () => call('profiles:getActive'),
  createProfile: (input: IpcInput<'profiles:create'>) => call('profiles:create', input),
  switchProfile: (profileId: string) => call('profiles:switch', { profileId }),
  updateProfile: (input: IpcInput<'profiles:update'>) => call('profiles:update', input),
  getOverview: () => call('progress:getOverview'),
  getLessonProgress: (lessonId: string) => call('progress:getLesson', { lessonId }),
  markLessonViewed: (lessonId: string) => call('progress:markViewed', { lessonId }),
  setLessonCompleted: (lessonId: string, completed: boolean) =>
    call('progress:setCompleted', { lessonId, completed }),
  recordActivity: (input: IpcInput<'activity:record'>) => call('activity:record', input),
  getActivitySummary: () => call('activity:getSummary')
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  return '予期しないエラーが発生しました。'
}
