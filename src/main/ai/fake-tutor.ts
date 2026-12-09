/**
 * E2E テストと開発用の、仮の AI 講師（環境変数 CODE_QUEST_AI_FAKE=1 のときに使う）。
 * 通信をせず、決まった文章を少しずつ返す。画面には「テスト用の仮の AI」と表示する。
 *
 * 質問の文章に次の言葉を入れると、動きを確かめられる
 *  - FAKE_ERROR：混み合っているエラーを返す
 *  - FAKE_SLOW：ゆっくり返す（止めるボタンの確認用）
 */
import type { z } from 'zod'
import {
  TutorError,
  type AiTutor,
  type TutorPrompt,
  type TutorStreamHandlers,
  type TutorStreamResult,
  type TutorUsage
} from './tutor'

const USAGE: TutorUsage = { inputTokens: 0, outputTokens: 0 }

/** generate で返す候補（schema に合う最初のものを返す） */
const FAKE_GENERATED: unknown[] = [
  // 類似問題（Python）
  {
    title: '2 つの数の合計（仮の AI が作った問題）',
    prompt:
      '整数が 1 行に 1 つずつ、2 行入力されます。2 つの数の合計を出力してください。\n\n例：`3` と `4` が入力されたら `7` と出力します。',
    starter: 'a = int(input())\nb = int(input())\n# ここに続きを書く\n',
    solution: 'a = int(input())\nb = int(input())\nprint(a + b)\n',
    tests: [
      { name: '3 と 4', kind: 'output', stdin: '3\n4\n', expr: '', expected: '7' },
      { name: '10 と 20', kind: 'output', stdin: '10\n20\n', expr: '', expected: '30' },
      { name: '負の数', kind: 'output', stdin: '-5\n2\n', expr: '', expected: '-3' }
    ],
    hints: ['input() で読んだ文字を int() で数にしています。', '足し算は + です。'],
    explanation: '2 つの数を足して print で出力します。'
  },
  // 学習アドバイス
  {
    summary:
      '（仮の AI によるアドバイスです）よく解けています。次は、まだ終わっていないレッスンに進みましょう。',
    recommendations: []
  }
]

export class FakeTutor implements AiTutor {
  readonly provider = 'テスト用の仮の AI'
  readonly model = 'fake'
  readonly fake = true

  async stream(
    prompt: TutorPrompt,
    handlers: TutorStreamHandlers,
    signal: AbortSignal
  ): Promise<TutorStreamResult | null> {
    const request = lastRequest(prompt)
    if (request.includes('FAKE_ERROR')) {
      throw new TutorError('RATE_LIMIT', 'AI が混み合っています（テスト用のエラー）。')
    }
    const delay = request.includes('FAKE_SLOW') ? 400 : 15
    const text = [
      'これは**テスト用の仮の AI 講師**の回答です。',
      '',
      `依頼：${request.split('\n')[0] ?? ''}`,
      '',
      '- 問題文をもう一度読んで、何を出力するかを確かめましょう。',
      '- `print()` で途中の値を表示すると、原因を見つけやすくなります。',
      '',
      '```python',
      'print("確かめたい値", x)',
      '```'
    ].join('\n')
    const chunks = text.match(/[\s\S]{1,12}/g) ?? []
    for (const chunk of chunks) {
      if (signal.aborted) return null
      await sleep(delay, signal)
      if (signal.aborted) return null
      handlers.onText(chunk)
    }
    return { stopReason: 'end', usage: USAGE }
  }

  async generate<T>(
    _prompt: TutorPrompt,
    schema: z.ZodType<T>
  ): Promise<{ value: T; usage: TutorUsage }> {
    for (const candidate of FAKE_GENERATED) {
      const parsed = schema.safeParse(candidate)
      if (parsed.success) return { value: parsed.data, usage: USAGE }
    }
    throw new TutorError('FAILED', 'テスト用の仮の AI は、この依頼に答えられません。')
  }

  async verify(): Promise<void> {}
}

/** 最後のブロックの <依頼> の中身 */
function lastRequest(prompt: TutorPrompt): string {
  const last = prompt.blocks[prompt.blocks.length - 1]?.text ?? ''
  const m = /<依頼>\n([\s\S]*?)\n<\/依頼>/.exec(last)
  return m?.[1] ?? ''
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
    function done(): void {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
  })
}
