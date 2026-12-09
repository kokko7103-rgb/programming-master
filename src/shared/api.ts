import type { AiStreamEvent } from './ai'
import type { IpcChannel, IpcInput, IpcOutputs } from './ipc-contract'
import type { IpcResult } from './types'

/** preload が window.codeQuest として公開する API */
export interface CodeQuestBridge {
  invoke<C extends IpcChannel>(
    channel: C,
    ...args: IpcInput<C> extends undefined ? [] : [IpcInput<C>]
  ): Promise<IpcResult<IpcOutputs[C]>>
  /** AI 講師の回答の途中経過を受け取る。戻り値の関数で受け取りをやめる */
  onAiEvent(listener: (event: AiStreamEvent) => void): () => void
  platform: string
}
