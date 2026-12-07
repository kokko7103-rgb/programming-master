import { AppError } from '../errors'
import { ipcInputSchemas, type IpcChannel } from '@shared/ipc-contract'
import type { IpcResult } from '@shared/types'
import type { IpcHandlers } from './handlers'

/**
 * 1 回の IPC 呼び出しを処理する（Electron に依存しないのでテストできる）。
 * 未知のチャンネル・不正な入力・想定外の例外は、すべて IpcResult のエラーとして返す。
 */
export async function dispatchIpc(
  handlers: IpcHandlers,
  channel: string,
  payload: unknown,
  logError: (e: unknown) => void = console.error
): Promise<IpcResult<unknown>> {
  if (!Object.hasOwn(ipcInputSchemas, channel)) {
    return { ok: false, error: { code: 'UNKNOWN_CHANNEL', message: `未知の操作です: ${channel}` } }
  }
  const c = channel as IpcChannel
  const schema = ipcInputSchemas[c]
  let input: unknown = undefined
  if (schema) {
    const parsed = schema.safeParse(payload)
    if (!parsed.success) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: parsed.error.issues.map((i) => i.message).join(' / ')
        }
      }
    }
    input = parsed.data
  }
  try {
    const handler = handlers[c] as (input: unknown) => unknown
    return { ok: true, data: await handler(input) }
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: { code: e.code, message: e.message } }
    logError(e)
    return { ok: false, error: { code: 'INTERNAL', message: '予期しないエラーが発生しました。' } }
  }
}
