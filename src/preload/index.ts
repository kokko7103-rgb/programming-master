import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AI_EVENT_CHANNEL, AiStreamEvent } from '@shared/ai'
import type { CodeQuestBridge } from '@shared/api'
import type { IpcChannel } from '@shared/ipc-contract'

/** main → 画面の通知で、受け取るのはこれだけ */
const AI_EVENT: typeof AI_EVENT_CHANNEL = 'ai:event'

/**
 * sandbox: true の preload。npm パッケージは使わず、型だけを共有する。
 * 許可するチャンネルを列挙し（型で ipc-contract と一致を保証）、それ以外は送らない。
 */
const ALLOWED: Record<IpcChannel, true> = {
  'app:getInfo': true,
  'content:getCatalog': true,
  'content:getLesson': true,
  'profiles:list': true,
  'profiles:getActive': true,
  'profiles:create': true,
  'profiles:switch': true,
  'profiles:update': true,
  'progress:getOverview': true,
  'progress:getLesson': true,
  'progress:markViewed': true,
  'progress:setCompleted': true,
  'activity:record': true,
  'activity:getSummary': true,
  'content:getQuestion': true,
  'exercises:getOverview': true,
  'exercises:getProgress': true,
  'exercises:getReviewQueue': true,
  'exercises:submitAnswer': true,
  'exercises:submitCode': true,
  'exercises:gradeJava': true,
  'exercises:getSolution': true,
  'drafts:get': true,
  'drafts:save': true,
  'drafts:clear': true,
  'java:getStatus': true,
  'java:run': true,
  'java:stop': true,
  'gamification:getStatus': true,
  'gamification:takeRewards': true,
  'analytics:getProgress': true,
  'analytics:getHistory': true,
  'backup:export': true,
  'backup:pickImport': true,
  'backup:applyImport': true,
  'projects:getOverview': true,
  'projects:getGuided': true,
  'projects:start': true,
  'projects:get': true,
  'projects:createFree': true,
  'projects:rename': true,
  'projects:delete': true,
  'projects:reset': true,
  'projects:saveFiles': true,
  'projects:recordCheck': true,
  'projects:checkJava': true,
  'projects:setSelfCheck': true,
  'projects:getSolution': true,
  'projects:export': true,
  'ai:getStatus': true,
  'ai:setConsent': true,
  'ai:saveKey': true,
  'ai:deleteKey': true,
  'ai:testKey': true,
  'ai:getTargetState': true,
  'ai:ask': true,
  'ai:cancel': true,
  'ai:generateQuestion': true,
  'ai:confirmQuestion': true,
  'ai:listQuestions': true,
  'ai:getQuestion': true,
  'ai:recordAttempt': true,
  'ai:gradeJava': true,
  'ai:getQuestionSolution': true,
  'ai:getAdvice': true,
  'ai:createAdvice': true
}

const bridge: CodeQuestBridge = {
  invoke: ((channel: IpcChannel, input?: unknown) => {
    if (!Object.hasOwn(ALLOWED, channel)) {
      return Promise.resolve({ ok: false, error: { code: 'UNKNOWN_CHANNEL', message: channel } })
    }
    return ipcRenderer.invoke(channel, input)
  }) as CodeQuestBridge['invoke'],
  onAiEvent: (listener) => {
    // IPC のイベントの中身（送り元など）は画面に渡さず、通知の内容だけを渡す
    const handler = (_event: IpcRendererEvent, payload: AiStreamEvent) => listener(payload)
    ipcRenderer.on(AI_EVENT, handler)
    return () => {
      ipcRenderer.removeListener(AI_EVENT, handler)
    }
  },
  platform: process.platform
}

contextBridge.exposeInMainWorld('codeQuest', bridge)
