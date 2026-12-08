/**
 * main / preload / renderer で共有するドメイン型。
 * 実行時の検証が必要なもの（設定・IPC 入力・教材ファイル）は zod スキーマを別ファイルに置く。
 */

import type { TestCase } from './runner-types'

export const LANGUAGES = ['python', 'java', 'css'] as const
export type Language = (typeof LANGUAGES)[number]

// ---------- 教材（読み取り専用コンテンツ） ----------

export interface GlossaryEntry {
  term: string
  reading?: string
  description: string
}

export type LessonSectionKey = 'basics' | 'example' | 'explanation' | 'summary'

export interface LessonSection {
  key: LessonSectionKey
  title: string
  /** ビルド時に Markdown から生成した HTML（教材は同梱の信頼済みデータ） */
  html: string
}

export interface LessonSummary {
  id: string
  title: string
  theme: string
  estimatedMinutes: number
}

export interface UnitSummary {
  id: string
  title: string
  summary: string
  lessons: LessonSummary[]
  questions: QuestionSummary[]
}

export interface LevelSummary {
  id: string
  number: number
  title: string
  summary: string
  units: UnitSummary[]
}

export interface CourseSummary {
  id: Language
  title: string
  tagline: string
  description: string
  levels: LevelSummary[]
}

export interface LessonContent extends LessonSummary {
  objectives: string[]
  sections: LessonSection[]
  /** このレッスンで使われている用語 */
  terms: string[]
}

/** content.json の形 */
export interface ContentBundle {
  version: string
  generatedAt: string
  courses: CourseSummary[]
  lessons: Record<string, LessonContent>
  questions: Record<string, QuestionContent>
  glossary: GlossaryEntry[]
}

export interface Catalog {
  contentVersion: string
  courses: CourseSummary[]
}

export interface LessonLocation {
  courseId: Language
  courseTitle: string
  levelId: string
  levelNumber: number
  levelTitle: string
  unitId: string
  unitTitle: string
  /** ユニット内での順番（1 始まり）とユニットのレッスン数 */
  position: number
  unitLessonCount: number
}

export interface LessonDetail extends LessonContent {
  location: LessonLocation
  prev: LessonSummary | null
  next: LessonSummary | null
  glossary: GlossaryEntry[]
  /** このレッスンの練習問題 */
  questions: QuestionSummary[]
}

// ---------- ユーザーデータ ----------

export type ThemePreference = 'dark' | 'light' | 'system'

export interface UserSettings {
  theme: ThemePreference
  dailyGoalMinutes: number
  /** 学習日の切り替え時刻（0〜23 時）。例: 4 なら午前 4 時までは前日扱い */
  dayStartHour: number
  editorFontSize: number
}

export interface UserProfile {
  id: string
  username: string
  createdAt: string
  settings: UserSettings
  /** プロフィール作成時に選んだ最初の言語 */
  primaryLanguage: Language
}

export type LessonStatus = 'not_started' | 'in_progress' | 'completed'

export interface LessonProgressRecord {
  lessonId: string
  status: LessonStatus
  startedAt: string | null
  completedAt: string | null
  lastViewedAt: string | null
}

export interface LanguageProgress {
  language: Language
  title: string
  completed: number
  /** 公開済みのレッスン数（教材準備中のユニットは含まない） */
  available: number
}

export interface RecentLesson {
  lessonId: string
  title: string
  courseId: Language
  courseTitle: string
  unitTitle: string
  status: LessonStatus
  lastViewedAt: string
}

export interface ProgressOverview {
  languages: LanguageProgress[]
  totalCompleted: number
  totalAvailable: number
  /** 0〜100 の整数 */
  overallPercent: number
  recent: RecentLesson[]
  /** 最後に開いたレッスン（続きから） */
  resume: RecentLesson | null
  /** 次に学ぶレッスン（規則ベース） */
  recommended: (LessonSummary & { courseId: Language; courseTitle: string; reason: string }) | null
  statuses: Record<string, LessonStatus>
}

export interface ActivitySummary {
  totalActiveSeconds: number
  todayActiveSeconds: number
  streakDays: number
  today: string
  /** 直近 7 日分（古い順） */
  lastSevenDays: { date: string; activeSeconds: number }[]
}

export interface AppInfo {
  version: string
  contentVersion: string
  dataPath: string
  isPackaged: boolean
}

/** IPC の戻り値。Electron のエラー直列化に頼らず、エラーを型で表す */
export type IpcResult<T> =
  { ok: true; data: T } | { ok: false; error: { code: string; message: string } }

// ---------- 問題（教材） ----------

export const QUESTION_TYPES = ['choice', 'fill', 'order', 'code', 'fix', 'practical'] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  choice: '選択式',
  fill: '穴埋め',
  order: '並び替え',
  code: 'コード記述',
  fix: 'エラー修正',
  practical: '実践課題'
}

/** エディタでコードを書く形式 */
export const CODE_QUESTION_TYPES: readonly QuestionType[] = ['code', 'fix', 'practical']

export type CodeLanguage = 'python' | 'java' | 'css' | 'html'

export interface QuestionSummary {
  id: string
  title: string
  type: QuestionType
  language: Language
  difficulty: number
  estimatedMinutes: number
  /** 関連するレッスン */
  lessonId: string | null
}

interface QuestionContentBase extends QuestionSummary {
  promptHtml: string
  explanationHtml: string
  hintsHtml: string[]
}

export interface ChoiceQuestionContent extends QuestionContentBase {
  type: 'choice'
  choices: { html: string; correct: boolean; feedbackHtml: string | null }[]
  multiple: boolean
}

/** 穴埋め：コードの文字列と空欄（{ blank: 番号 }）を交互に並べたもの */
export type FillSegment = string | { blank: number }

export interface FillQuestionContent extends QuestionContentBase {
  type: 'fill'
  codeLanguage: CodeLanguage
  segments: FillSegment[]
  blanks: { answers: string[]; width: number }[]
  /** ' と " の違いを無視する */
  ignoreQuoteStyle: boolean
}

export interface OrderQuestionContent extends QuestionContentBase {
  type: 'order'
  codeLanguage: CodeLanguage
  /** 正しい順番 */
  lines: string[]
  /** 画面に出す順番（正しい順番と同じにならないよう、ビルド時に決める） */
  shuffled: string[]
}

export interface CodeQuestionFile {
  path: string
  starter: string
  solution: string
  readonly: boolean
}

export interface CodeQuestionContent extends QuestionContentBase {
  type: 'code' | 'fix' | 'practical'
  files: CodeQuestionFile[]
  entry: string
  tests: TestCase[]
  /** 教材の検証用：少なくとも 1 つのテストに落ちるはずの誤答 */
  wrongAnswers: { note: string; files: Record<string, string> }[]
  /** 実践課題の自己チェック項目 */
  checklist: string[]
}

export type QuestionContent =
  ChoiceQuestionContent | FillQuestionContent | OrderQuestionContent | CodeQuestionContent

// ---------- 問題（画面に渡す形：正解を含まない） ----------

interface QuestionViewBase extends QuestionSummary {
  promptHtml: string
  hintsHtml: string[]
  location: QuestionLocation
}

export interface QuestionLocation {
  courseId: Language
  courseTitle: string
  levelNumber: number
  levelTitle: string
  unitId: string
  unitTitle: string
  lesson: LessonSummary | null
  prev: QuestionSummary | null
  next: QuestionSummary | null
}

export type QuestionView =
  | (QuestionViewBase & { type: 'choice'; choices: { html: string }[]; multiple: boolean })
  | (QuestionViewBase & {
      type: 'fill'
      codeLanguage: CodeLanguage
      segments: FillSegment[]
      blankWidths: number[]
    })
  | (QuestionViewBase & { type: 'order'; codeLanguage: CodeLanguage; lines: string[] })
  | (QuestionViewBase & {
      type: 'code' | 'fix' | 'practical'
      files: { path: string; starter: string; readonly: boolean }[]
      entry: string
      /**
       * テストケース。Python・CSS は画面側で実行するため隠しテストも含む（期待値は画面に出さない）。
       * Java は main プロセスで実行するため、公開テストの内容と隠しテストの名前だけ
       */
      tests: TestCase[]
      checklist: string[]
    })

export type ChoiceAnswer = { type: 'choice'; selected: number[] }
export type FillAnswer = { type: 'fill'; values: string[] }
export type OrderAnswer = { type: 'order'; lines: string[] }
export type QuestionAnswer = ChoiceAnswer | FillAnswer | OrderAnswer

// ---------- 問題（ユーザーデータ） ----------

export type QuestionStatus = 'not_attempted' | 'attempted' | 'solved'

export interface ReviewState {
  /** 1〜5。正解するたびに 1 つ上がり、5 で正解すると習得済み */
  box: number
  nextReviewOn: string
  status: 'learning' | 'mastered'
}

export interface QuestionProgress {
  questionId: string
  status: QuestionStatus
  attempts: number
  correctCount: number
  lastAttemptAt: string | null
  solutionViewed: boolean
  /** 解答例を確認なしで見られるか（2 回以上採点した後） */
  canViewSolution: boolean
  review: ReviewState | null
}

/** 正解・解説（採点後や「答えを見る」で表示する） */
export interface QuestionReveal {
  explanationHtml: string
  choice?: { correct: number[]; feedbackHtml: (string | null)[] }
  fill?: { answers: string[][] }
  order?: { lines: string[] }
  code?: { files: { path: string; content: string }[] }
}

export interface SubmissionOutcome {
  correct: boolean
  progress: QuestionProgress
  /** 初めて正解した */
  firstSolve: boolean
  /** 不正解のとき、選んだ選択肢などへのフィードバック */
  feedback: string[]
  /** 穴埋めの空欄ごとの正誤 */
  blankResults?: boolean[]
  /** 正解したとき、または 2 回以上間違えたときだけ */
  reveal: QuestionReveal | null
}

export interface ExerciseOverview {
  statuses: Record<string, QuestionStatus>
  totalQuestions: number
  solved: number
  attempted: number
  reviewDue: number
}

export interface ReviewItem {
  question: QuestionSummary & { courseTitle: string; unitTitle: string }
  review: ReviewState
  wrongCount: number
  due: boolean
}
