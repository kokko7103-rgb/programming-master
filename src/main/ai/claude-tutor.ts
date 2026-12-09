import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type { z } from 'zod'
import {
  TutorError,
  type AiTutor,
  type TutorPrompt,
  type TutorStreamHandlers,
  type TutorStreamResult,
  type TutorUsage
} from './tutor'

/** AI 講師に使うモデル */
export const CLAUDE_MODEL = 'claude-opus-5-5'
/** モデルが安全上の理由で答えられなかったとき、サービス側で別のモデルに答え直してもらう */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01'
const API_BASE_URL = 'https://api.anthropic.com'
/** キャッシュの目印は 1 回の問い合わせで 4 か所まで（system で 1 か所使う） */
const MAX_CACHED_BLOCKS = 3

export interface ClaudeTutorOptions {
  /** テストで通信を差し替える */
  fetch?: typeof fetch
  baseURL?: string
  maxRetries?: number
}

/** Claude（Anthropic）を使う AI 講師 */
export class ClaudeTutor implements AiTutor {
  readonly provider = 'Claude（Anthropic）'
  readonly model = CLAUDE_MODEL
  readonly fake = false

  constructor(
    private readonly getApiKey: () => Promise<string | null>,
    private readonly options: ClaudeTutorOptions = {}
  ) {}

  private async client(timeoutMs: number): Promise<Anthropic> {
    const apiKey = await this.getApiKey()
    if (!apiKey) throw new TutorError('NOT_READY', 'API キーが設定されていません。')
    return new Anthropic({
      apiKey,
      // 環境変数（ANTHROPIC_AUTH_TOKEN・ANTHROPIC_BASE_URL）で送り先や認証が変わらないよう、明示する
      authToken: null,
      baseURL: this.options.baseURL ?? API_BASE_URL,
      maxRetries: this.options.maxRetries ?? 2,
      timeout: timeoutMs,
      ...(this.options.fetch ? { fetch: this.options.fetch } : {})
    })
  }

  private params(prompt: TutorPrompt) {
    const cache = { type: 'ephemeral' as const }
    let cached = 0
    return {
      model: CLAUDE_MODEL,
      max_tokens: 16_000,
      betas: [FALLBACK_BETA],
      fallbacks: 'default' as const,
      output_config: { effort: prompt.effort },
      system: [{ type: 'text' as const, text: prompt.system, cache_control: cache }],
      messages: [
        {
          role: 'user' as const,
          content: prompt.blocks.map((b) => {
            const useCache = b.cache === true && cached < MAX_CACHED_BLOCKS
            if (useCache) cached++
            return {
              type: 'text' as const,
              text: b.text,
              ...(useCache ? { cache_control: cache } : {})
            }
          })
        }
      ]
    }
  }

  async stream(
    prompt: TutorPrompt,
    handlers: TutorStreamHandlers,
    signal: AbortSignal
  ): Promise<TutorStreamResult | null> {
    try {
      const client = await this.client(120_000)
      const stream = client.beta.messages.stream(this.params(prompt), { signal })
      stream.on('text', (delta) => handlers.onText(delta))
      stream.on('streamEvent', (event) => {
        if (event.type === 'content_block_start' && event.content_block.type === 'fallback') {
          handlers.onRestart()
        }
      })
      const message = await stream.finalMessage()
      if (message.stop_reason === 'refusal') {
        throw new TutorError(
          'REFUSED',
          'この内容には AI が回答できませんでした。聞き方を変えてみてください。'
        )
      }
      return {
        stopReason: message.stop_reason === 'max_tokens' ? 'max_tokens' : 'end',
        usage: usageOf(message.usage)
      }
    } catch (e) {
      if (signal.aborted || e instanceof Anthropic.APIUserAbortError) return null
      throw toTutorError(e)
    }
  }

  async generate<T>(
    prompt: TutorPrompt,
    schema: z.ZodType<T>
  ): Promise<{ value: T; usage: TutorUsage }> {
    try {
      const client = await this.client(180_000)
      const message = await client.beta.messages.parse({
        ...this.params(prompt),
        output_config: { effort: prompt.effort, format: zodOutputFormat(schema) }
      })
      if (message.stop_reason === 'refusal') {
        throw new TutorError('REFUSED', 'この内容には AI が回答できませんでした。')
      }
      if (message.stop_reason === 'max_tokens' || message.parsed_output == null) {
        throw new TutorError('FAILED', 'AI の回答を読み取れませんでした。もう一度試してください。')
      }
      return { value: message.parsed_output as T, usage: usageOf(message.usage) }
    } catch (e) {
      throw toTutorError(e)
    }
  }

  async verify(): Promise<void> {
    try {
      // モデルの情報を取るだけなので、料金はかからない
      const client = await this.client(30_000)
      await client.models.retrieve(CLAUDE_MODEL)
    } catch (e) {
      throw toTutorError(e)
    }
  }
}

function usageOf(
  u: { input_tokens: number; output_tokens: number } | null | undefined
): TutorUsage {
  return { inputTokens: u?.input_tokens ?? 0, outputTokens: u?.output_tokens ?? 0 }
}

/** SDK のエラーを、画面に出せるエラーにする（細かいものから順に調べる） */
export function toTutorError(e: unknown): TutorError {
  if (e instanceof TutorError) return e
  if (e instanceof Anthropic.AuthenticationError) {
    return new TutorError(
      'AUTH',
      'API キーが正しくないか、無効になっています。設定で確かめてください。'
    )
  }
  if (e instanceof Anthropic.PermissionDeniedError) {
    return new TutorError('AUTH', 'この API キーでは AI 講師を使えません。設定で確かめてください。')
  }
  if (e instanceof Anthropic.RateLimitError) {
    return new TutorError(
      'RATE_LIMIT',
      'AI の利用の上限に達しました。少し時間をおいてから試してください。'
    )
  }
  if (e instanceof Anthropic.BadRequestError) {
    return new TutorError(
      'REJECTED',
      `AI のサービスが依頼を受け付けませんでした（${e.message}）。料金の残高などを確かめてください。`
    )
  }
  if (e instanceof Anthropic.InternalServerError) {
    return new TutorError(
      'UNAVAILABLE',
      'AI のサービスが混み合っているか、一時的に使えません。少し時間をおいてから試してください。'
    )
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return new TutorError(
      'OFFLINE',
      'AI のサービスに接続できませんでした。インターネットの接続を確かめてください。'
    )
  }
  if (e instanceof Anthropic.APIError) {
    return new TutorError('FAILED', `AI のサービスでエラーが起きました（${e.message}）。`)
  }
  return new TutorError('FAILED', 'AI への問い合わせに失敗しました。')
}
