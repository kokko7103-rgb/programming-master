/**
 * AI のサービスに依存しない、AI 講師の窓口（docs/design.md §7-8「AI プロバイダの抽象化」）。
 * 何を聞くか（プロンプト）は ai-service.ts と prompts.ts が決め、ここではサービスとのやり取りだけを扱う。
 */
import type { z } from 'zod'
import type { AiErrorCode } from '@shared/ai'

export interface TutorPrompt {
  /** すべての問い合わせで同じ、AI 講師の方針 */
  system: string
  /**
   * 学習者からの依頼を区切ったもの。cache: true のブロックまでは、続けて問い合わせたときに
   * 再利用される（料金と待ち時間が減る）。変わりやすい内容（学習者のコードなど）は後ろに置く
   */
  blocks: { text: string; cache?: boolean }[]
  /** どのくらい考えてから答えるか */
  effort: 'low' | 'medium' | 'high'
}

export interface TutorUsage {
  inputTokens: number
  outputTokens: number
}

export interface TutorStreamResult {
  stopReason: 'end' | 'max_tokens'
  usage: TutorUsage
}

export interface TutorStreamHandlers {
  onText: (text: string) => void
  /** 回答の途中で別のモデルに切り替わったとき。それまでの文章は捨てる */
  onRestart: () => void
}

/** AI とのやり取りで起きた、想定内のエラー（画面に出せるメッセージを持つ） */
export class TutorError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'TutorError'
  }
}

export interface AiTutor {
  /** 画面の説明に出す、送信先のサービスの名前 */
  readonly provider: string
  readonly model: string
  /** E2E テスト用の仮の AI */
  readonly fake: boolean
  /** 回答を少しずつ受け取る。signal で止めたら、何も返さずに終わる（TutorError は投げない） */
  stream(
    prompt: TutorPrompt,
    handlers: TutorStreamHandlers,
    signal: AbortSignal
  ): Promise<TutorStreamResult | null>
  /** 決まった形（schema）の JSON で答えてもらう */
  generate<T>(prompt: TutorPrompt, schema: z.ZodType<T>): Promise<{ value: T; usage: TutorUsage }>
  /** API キーが使えるか確かめる（料金のかからない問い合わせ） */
  verify(): Promise<void>
}
