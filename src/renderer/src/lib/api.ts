import type { AiAskInput, AiStreamEvent, AiTarget } from '@shared/ai'
import type { IpcChannel, IpcInput, IpcOutputs } from '@shared/ipc-contract'
import type { CodeFile, RunRequest, RunResult } from '@shared/runner-types'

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
  getActivitySummary: () => call('activity:getSummary'),
  getQuestion: (questionId: string) => call('content:getQuestion', { questionId }),
  getExerciseOverview: () => call('exercises:getOverview'),
  getQuestionProgress: (questionId: string) => call('exercises:getProgress', { questionId }),
  getReviewQueue: () => call('exercises:getReviewQueue'),
  submitAnswer: (input: IpcInput<'exercises:submitAnswer'>) =>
    call('exercises:submitAnswer', input),
  submitCode: (input: IpcInput<'exercises:submitCode'>) => call('exercises:submitCode', input),
  gradeJava: (questionId: string, files: CodeFile[]) =>
    call('exercises:gradeJava', { questionId, files }),
  getSolution: (questionId: string, confirm: boolean) =>
    call('exercises:getSolution', { questionId, confirm }),
  getDraft: (targetId: string) => call('drafts:get', { targetId }),
  saveDraft: (targetId: string, files: CodeFile[]) => call('drafts:save', { targetId, files }),
  clearDraft: (targetId: string) => call('drafts:clear', { targetId }),
  getJavaStatus: () => call('java:getStatus'),
  /** 自由に試す実行（採点しない）。テストは送らない */
  runJava: (req: RunRequest): Promise<RunResult> =>
    call('java:run', { files: req.files, entry: req.entry, stdin: req.stdin }),
  stopJava: () => call('java:stop'),
  // ---- 学習管理（Phase 3） ----
  getGamificationStatus: () => call('gamification:getStatus'),
  /** まだ画面に出していない報酬（XP・レベルアップ・実績・ミッション達成）を受け取る */
  takeRewards: () => call('gamification:takeRewards'),
  getProgressReport: () => call('analytics:getProgress'),
  getHistory: () => call('analytics:getHistory'),
  /** 保存先を選んで書き出す。キャンセルしたら null */
  exportBackup: () => call('backup:export'),
  /** 読み込むファイルを選び、内容を確認する。キャンセルしたら null */
  pickImport: () => call('backup:pickImport'),
  applyImport: (input: IpcInput<'backup:applyImport'>) => call('backup:applyImport', input),
  // ---- プロジェクト制作（Phase 4） ----
  getProjectsOverview: () => call('projects:getOverview'),
  getGuidedProject: (projectId: string) => call('projects:getGuided', { projectId }),
  startProject: (projectId: string) => call('projects:start', { projectId }),
  getUserProject: (userProjectId: string) => call('projects:get', { userProjectId }),
  createFreeProject: (input: IpcInput<'projects:createFree'>) => call('projects:createFree', input),
  renameProject: (userProjectId: string, title: string) =>
    call('projects:rename', { userProjectId, title }),
  deleteProject: (userProjectId: string) => call('projects:delete', { userProjectId }),
  resetProject: (userProjectId: string) => call('projects:reset', { userProjectId }),
  saveProjectFiles: (userProjectId: string, files: CodeFile[]) =>
    call('projects:saveFiles', { userProjectId, files }),
  recordProjectCheck: (input: IpcInput<'projects:recordCheck'>) =>
    call('projects:recordCheck', input),
  checkJavaProject: (userProjectId: string, stepId: string, files: CodeFile[]) =>
    call('projects:checkJava', { userProjectId, stepId, files }),
  setProjectSelfCheck: (userProjectId: string, index: number, checked: boolean) =>
    call('projects:setSelfCheck', { userProjectId, index, checked }),
  /** 完成例を見る（確認してから呼ぶ。完成前に見ると完成時の XP が減る） */
  getProjectSolution: (userProjectId: string) =>
    call('projects:getSolution', { userProjectId, confirm: true }),
  /** フォルダを選んで書き出す。キャンセルしたら null */
  exportProject: (userProjectId: string) => call('projects:export', { userProjectId }),
  // ---- AI 講師（Phase 5） ----
  getAiStatus: () => call('ai:getStatus'),
  setAiConsent: (consented: boolean) => call('ai:setConsent', { consented }),
  saveAiKey: (apiKey: string) => call('ai:saveKey', { apiKey }),
  deleteAiKey: () => call('ai:deleteKey'),
  testAiKey: () => call('ai:testKey'),
  getAiTargetState: (target: AiTarget) => call('ai:getTargetState', { target }),
  /** 回答は onAiEvent で少しずつ届く */
  askAi: (input: AiAskInput) => call('ai:ask', input),
  cancelAi: (requestId: string) => call('ai:cancel', { requestId }),
  onAiEvent: (listener: (event: AiStreamEvent) => void) => window.codeQuest.onAiEvent(listener),
  generateAiQuestion: (questionId: string, retry: boolean) =>
    call('ai:generateQuestion', { questionId, retry }),
  confirmAiQuestion: (input: IpcInput<'ai:confirmQuestion'>) => call('ai:confirmQuestion', input),
  listAiQuestions: () => call('ai:listQuestions'),
  getAiQuestion: (id: string) => call('ai:getQuestion', { id }),
  recordAiAttempt: (input: IpcInput<'ai:recordAttempt'>) => call('ai:recordAttempt', input),
  gradeAiJava: (id: string, files: CodeFile[]) => call('ai:gradeJava', { id, files }),
  getAiQuestionSolution: (id: string, confirm: boolean) =>
    call('ai:getQuestionSolution', { id, confirm }),
  getAiAdvice: () => call('ai:getAdvice'),
  createAiAdvice: () => call('ai:createAdvice')
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  return '予期しないエラーが発生しました。'
}
