/**
 * AI 講師（Phase 5）の型。main と画面で共有する。
 * AI への問い合わせは main だけが行い、API キーは画面に渡さない（docs/design.md §7-8）。
 */
import type { CodeFile, Diagnostic, ExprTest, OutputTest, RunStatus } from './runner-types'
import type { Language } from './types'

/** AI に何について聞くか */
export type AiTarget =
  | { type: 'question'; questionId: string }
  | { type: 'project'; userProjectId: string; stepId: string | null }
  | { type: 'playground'; language: Language }

/**
 * 聞き方。
 *  - hint：段階的なヒント（1 考え方の方向 → 2 問題のある箇所 → 3 疑似コード）。段階は飛ばせない
 *  - error：エラーやテストの不合格の原因の説明（直したコードは出さない）
 *  - explain：今のコードの解説
 *  - ask：学習者が書いた質問への回答（答えのコードは出さない）
 *  - answer：解答例の解説（問題だけ。解答例を見られる状態のときだけ）
 */
export const AI_ASK_KINDS = ['hint', 'error', 'explain', 'ask', 'answer'] as const
export type AiAskKind = (typeof AI_ASK_KINDS)[number]

export const MAX_HINT_LEVEL = 3
/** 学習者が書く質問の長さの上限 */
export const MAX_AI_QUESTION_LENGTH = 400
/** AI に送るコードの合計の上限（文字数）。超えたら送らずに知らせる */
export const MAX_AI_CODE_CHARS = 30_000

/** 直前の実行・採点の結果（AI に渡す分だけ） */
export interface AiRunSnapshot {
  status: RunStatus
  stdout: string
  stderr: string
  diagnostics: Diagnostic[]
  tests: {
    name: string
    passed: boolean
    hidden: boolean
    expected?: string
    actual?: string
    message?: string
  }[]
}

export interface AiAskInput {
  target: AiTarget
  kind: AiAskKind
  /** hint のときの段階（1〜3） */
  level?: number
  files: CodeFile[]
  run: AiRunSnapshot | null
  /** ask のときの質問 */
  message?: string
}

/** API キーの保存方法。basic は OS の暗号化の仕組みが無く、簡易的な方法で保存する（Linux の一部） */
export type AiKeyStorage = 'os' | 'basic' | 'unavailable'

export interface AiStatus {
  /** 使うサービスの名前（画面の説明に出す） */
  provider: string
  model: string
  /** 送信する内容の説明に同意したか */
  consented: boolean
  hasKey: boolean
  keyStorage: AiKeyStorage
  /** 今月 AI に問い合わせた回数（このプロフィール） */
  usageThisMonth: number
  /** E2E テスト用の仮の AI のとき true（画面に表示する） */
  fake: boolean
}

/** 1 つの問題・手順で、どこまでヒントを見たか */
export interface AiTargetState {
  /** 見たヒントの最大の段階（0 は未使用） */
  hintLevel: number
  /** 使える聞き方 */
  kinds: AiAskKind[]
  /** answer を使えないときの理由 */
  answerLockedReason: string | null
}

export type AiErrorCode =
  | 'NOT_READY'
  | 'AUTH'
  | 'RATE_LIMIT'
  | 'OFFLINE'
  | 'UNAVAILABLE'
  | 'REFUSED'
  | 'REJECTED'
  | 'FAILED'

/** main から画面に送る、回答の途中経過（チャンネル ai:event） */
export type AiStreamEvent =
  | { requestId: string; type: 'delta'; text: string }
  /** 回答の途中で別のモデルに切り替わった。それまでに表示した文章を消す */
  | { requestId: string; type: 'reset' }
  | {
      requestId: string
      type: 'done'
      /** max_tokens：長すぎて途中で終わった */
      stopReason: 'end' | 'max_tokens' | 'canceled'
      state: AiTargetState
    }
  | { requestId: string; type: 'error'; code: AiErrorCode; message: string }

export const AI_EVENT_CHANNEL = 'ai:event'

// ---------- AI が作る練習問題（類似問題） ----------

/** 類似問題を作れる言語（CSS は見た目の採点を AI に作らせると確かめにくいため対象外） */
export const AI_PRACTICE_LANGUAGES = ['python', 'java'] as const
export type AiPracticeLanguage = (typeof AI_PRACTICE_LANGUAGES)[number]

/** Python は output と expr、Java は output だけ */
export type AiPracticeTest = OutputTest | ExprTest

/**
 * 作った直後の練習問題。学習者に見せる前に、完成例が全テストに合格し、
 * 初期コードが少なくとも 1 つのテストに落ちることを、実際に実行して確かめる。
 *  - Python：画面（Pyodide）で実行して、ai:confirmQuestion で結果を伝える（check に実行する内容が入る）
 *  - Java：main が作った直後に確かめる（check は null）
 */
export interface AiPracticeCandidate {
  id: string
  language: AiPracticeLanguage
  status: 'pending' | 'ready' | 'rejected'
  /** rejected のときの理由 */
  rejectedReason: string | null
  check: { entry: string; starter: string; solution: string; tests: AiPracticeTest[] } | null
}

export interface AiPracticeSummary {
  id: string
  sourceQuestionId: string
  sourceTitle: string | null
  language: AiPracticeLanguage
  title: string
  createdAt: string
  attempts: number
  solvedAt: string | null
}

export interface AiPracticeView extends AiPracticeSummary {
  promptMarkdown: string
  hints: string[]
  entry: string
  starter: string
  /** 最後に採点したコード（無ければ starter から始める） */
  lastCode: string | null
  /** Python は画面で採点するので隠しテストも含む（隠しテストの期待値は表示しない）。Java は公開テストだけ */
  tests: AiPracticeTest[]
  /** 2 回採点した後か、正解した後に表示できる */
  canViewSolution: boolean
}

export interface AiPracticeSolution {
  solution: string
  explanationMarkdown: string
}

// ---------- 学習アドバイス ----------

export interface AiAdvice {
  summaryMarkdown: string
  items: { kind: 'lesson' | 'question'; id: string; title: string; reason: string }[]
  createdAt: string
}
