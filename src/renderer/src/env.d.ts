import type { CodeQuestBridge } from '@shared/api'

declare global {
  interface Window {
    codeQuest: CodeQuestBridge
  }
}
