import type { IpcChannel, IpcInput, IpcOutputs } from './ipc-contract'
import type { IpcResult } from './types'

/** preload が window.codeQuest として公開する API */
export interface CodeQuestBridge {
  invoke<C extends IpcChannel>(
    channel: C,
    ...args: IpcInput<C> extends undefined ? [] : [IpcInput<C>]
  ): Promise<IpcResult<IpcOutputs[C]>>
  platform: string
}
