/**
 * コード実行の共通インターフェース（docs/design.md §2-3）。
 * 3 言語で実行方式は違うが（Python: Pyodide の Worker / Java: OS サンドボックス内の JVM /
 * CSS: スクリプト無効の iframe）、画面からは同じ形で呼び出して同じ形の結果を受け取る。
 */
import type { Language } from './types'

export interface CodeFile {
  /** 例: main.py / Main.java / index.html / style.css */
  path: string
  content: string
}

// ---------- テストケース（教材で定義する） ----------

/** 標準入力を与えて、標準出力を比べる（Python・Java） */
export interface OutputTest {
  kind: 'output'
  id: string
  name: string
  stdin: string
  expected: string
  hidden: boolean
  /** true なら行末の空白や最後の改行も含めて完全一致で比べる */
  strict: boolean
  /** true なら expected の各行が出力に順番どおりに含まれていればよい（output-compare.ts の outputContains） */
  contains?: boolean
}

/** 式を評価して、期待する値と比べる（Python のみ。例: add(2, 3) == 5） */
export interface ExprTest {
  kind: 'expr'
  id: string
  name: string
  /** 評価する式（ユーザーのコードを実行した後の名前空間で評価する） */
  expr: string
  /** 期待する値を表す Python の式 */
  expected: string
  hidden: boolean
}

export type CssAssertion =
  | { type: 'exists' }
  | { type: 'count'; equals: number }
  /** 計算済みスタイルの値。色は rgb() に、長さは px に正規化して比べる */
  | { type: 'style'; property: string; equals: string }
  /**
   * レイアウト（位置関係）。許容誤差 2px
   *  row: 該当する要素が横一列に並ぶ / column: 縦一列に並ぶ
   *  centered-x: 親要素の中で左右中央 / centered-y: 上下中央
   */
  | { type: 'layout'; relation: 'row' | 'column' | 'centered-x' | 'centered-y' }
  | { type: 'text'; equals: string }
  /** 画面に表示された全体の大きさ（px。padding・border を含み、margin は含まない）。許容誤差 2px */
  | { type: 'size'; width?: number; height?: number }

/** CSS の採点項目。プレビューと同じ HTML を、指定した画面幅で検査する */
export interface CssCheck {
  kind: 'css'
  id: string
  name: string
  selector: string
  assert: CssAssertion
  /** 検査するときの画面幅（px）。省略時は 1280 */
  viewport: number
  hidden: boolean
}

export type TestCase = OutputTest | ExprTest | CssCheck

// ---------- 実行の要求と結果 ----------

export interface RunLimits {
  /** 1 回の実行（採点ではテスト 1 件）の制限時間 */
  timeoutMs: number
  /** コンパイルの制限時間（Java） */
  compileTimeoutMs: number
  maxOutputBytes: number
  maxOutputLines: number
  /** JVM のヒープ上限（Python はブラウザの制限に従う） */
  memoryMb: number
}

export const DEFAULT_LIMITS: RunLimits = {
  timeoutMs: 5000,
  compileTimeoutMs: 15000,
  maxOutputBytes: 1_000_000,
  maxOutputLines: 10_000,
  memoryMb: 256
}

export interface RunRequest {
  language: Language
  files: CodeFile[]
  /** 実行するファイル（例: main.py, Main.java） */
  entry: string
  /** 事前に与える標準入力 */
  stdin: string
  /** 指定すると採点モード */
  tests?: TestCase[]
  limits?: Partial<RunLimits>
}

/**
 * blocked: 安全のため使えない機能（ファイル・ネットワークなど）を使おうとした
 * stopped: ユーザーが停止した
 * unavailable: 実行環境を用意できない（Java の実行環境が無い等）
 */
export const RUN_STATUSES = [
  'ok',
  'compile_error',
  'runtime_error',
  'timeout',
  'output_exceeded',
  'memory_exceeded',
  'blocked',
  'stopped',
  'unavailable',
  'internal_error'
] as const
export type RunStatus = (typeof RUN_STATUSES)[number]

export interface Diagnostic {
  file?: string
  line: number
  column?: number
  severity: 'error' | 'warning'
  message: string
}

export interface TestResult {
  id: string
  name: string
  passed: boolean
  hidden: boolean
  /** 隠しテストでは画面に出さない */
  expected?: string
  actual?: string
  /** 実行時エラーなど、失敗の理由 */
  message?: string
  timedOut?: boolean
  /** 出力に含まれていればよいテスト（期待する結果の見せ方を変える） */
  contains?: boolean
}

/** 初心者向けの日本語の補足（本物のエラーメッセージは stderr にそのまま残す） */
export interface ErrorHint {
  title: string
  body: string
}

export interface RunResult {
  status: RunStatus
  stdout: string
  stderr: string
  diagnostics: Diagnostic[]
  tests?: TestResult[]
  hint: ErrorHint | null
  durationMs: number
  /** 実行結果とは別に、利用者へ伝えること（例: 実行環境の準備に失敗した理由） */
  notice?: string
}

export function emptyResult(status: RunStatus, extra: Partial<RunResult> = {}): RunResult {
  return { status, stdout: '', stderr: '', diagnostics: [], hint: null, durationMs: 0, ...extra }
}

export const STATUS_LABEL: Record<RunStatus, string> = {
  ok: '正常に終了しました',
  compile_error: 'コンパイルエラー',
  runtime_error: '実行時エラー',
  timeout: '制限時間を超えました',
  output_exceeded: '出力が多すぎるため止めました',
  memory_exceeded: 'メモリが足りなくなりました',
  blocked: '安全のため実行できません',
  stopped: '停止しました',
  unavailable: '実行環境を準備できません',
  internal_error: '実行中に予期しないエラーが発生しました'
}

/** Java の実行環境の状態（設定画面・演習画面に表示する） */
export interface JavaStatus {
  available: boolean
  /** 使えない理由（available が false のとき） */
  reason: string | null
  sandbox: 'bubblewrap' | 'macos-sandbox' | 'none'
  sandboxLabel: string
}
