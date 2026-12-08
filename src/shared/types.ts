/**
 * main / preload / renderer で共有するドメイン型。
 * 実行時の検証が必要なもの（設定・IPC 入力・教材ファイル）は zod スキーマを別ファイルに置く。
 */

import type { CodeFile, TestCase } from './runner-types'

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

/** 概念（学習内容の小さなまとまり）。問題に付け、苦手分野の分析に使う */
export interface ConceptContent {
  id: string
  label: string
  language: Language
  description: string
  /** 読み直すとよいレッスン */
  lessonId: string | null
}

// ---------- 実績・デイリーミッション（教材と同じく content/ に定義する） ----------

/** 実績のアイコン（画面側で lucide のアイコンに対応させる） */
export const ACHIEVEMENT_ICONS = [
  'footprints',
  'book-open',
  'languages',
  'code',
  'bug',
  'list-checks',
  'target',
  'rotate-ccw',
  'graduation-cap',
  'flame',
  'medal',
  'clock',
  'calendar-check',
  'star',
  'trophy',
  'sparkles',
  'hammer'
] as const
export type AchievementIcon = (typeof ACHIEVEMENT_ICONS)[number]

export type AchievementCondition =
  | { type: 'lessons_completed'; count: number; language: Language | null }
  | {
      type: 'questions_solved'
      count: number
      language: Language | null
      questionTypes: QuestionType[] | null
    }
  /** 1 回目の採点で正解した問題の数 */
  | { type: 'first_try'; count: number }
  /** 連続学習日数（これまでの最長） */
  | { type: 'streak'; days: number }
  | { type: 'study_minutes'; minutes: number }
  | { type: 'level'; level: number }
  | { type: 'review_mastered'; count: number }
  /** デイリーミッションをすべて達成した日の数 */
  | { type: 'mission_days'; count: number }
  /** ユニットのレッスンをすべて完了し、問題をすべて正解した */
  | { type: 'unit_completed'; unit: string }
  /** その言語のレベルにある、すべてのユニットのレッスンと問題を終えた */
  | { type: 'level_completed'; language: Language; level: number }
  /** レッスンを 1 つ以上完了した言語の数 */
  | { type: 'languages'; count: number }
  /** 完成させたプロジェクト（教材のプロジェクト）の数 */
  | { type: 'projects_completed'; count: number; language: Language | null }

export interface AchievementDef {
  id: string
  title: string
  description: string
  icon: AchievementIcon
  condition: AchievementCondition
}

export const MISSION_METRICS = [
  'study_minutes',
  'lessons_completed',
  'new_questions_solved',
  'questions_correct',
  'reviews_correct',
  'code_submissions'
] as const
export type MissionMetric = (typeof MISSION_METRICS)[number]

export const MISSION_CONDITIONS = [
  'lessons_remaining',
  'questions_remaining',
  'reviews_due',
  'code_questions_remaining'
] as const
export type MissionCondition = (typeof MISSION_CONDITIONS)[number]

export interface MissionTemplate {
  id: string
  /** {target} を目標の数に置き換えて表示する */
  title: string
  metric: MissionMetric
  /** goal は設定の「1 日の学習目標（分）」 */
  target: number | 'goal'
  when: MissionCondition | null
  pick: 'always' | 'priority' | 'random'
}

/** content.json の形 */
export interface ContentBundle {
  version: string
  generatedAt: string
  courses: CourseSummary[]
  lessons: Record<string, LessonContent>
  questions: Record<string, QuestionContent>
  glossary: GlossaryEntry[]
  concepts: ConceptContent[]
  achievements: AchievementDef[]
  missions: MissionTemplate[]
  /** Phase 4。古い content.json には無い */
  projects?: ProjectContent[]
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
  /** これまでの最長の連続学習日数 */
  bestStreakDays: number
  /** 学習した日（1 分以上の学習・レッスン完了・問題の正解）の一覧（古い順） */
  studiedDates: string[]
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
  /** 概念 ID（苦手分野の分析に使う） */
  concepts: string[]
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

// ---------- 学習管理（Phase 3）：XP・レベル・ミッション・実績 ----------

export interface LevelStatus {
  level: number
  totalXp: number
  xpIntoLevel: number
  /** 次のレベルまでの区間の長さ（最大レベルなら 0） */
  xpForNext: number
  todayXp: number
}

export interface DailyMission {
  id: string
  title: string
  metric: MissionMetric
  target: number
  progress: number
  completed: boolean
  xp: number
}

export interface AchievementStatus {
  id: string
  title: string
  description: string
  icon: AchievementIcon
  unlockedAt: string | null
  /** 獲得していない実績の進み具合（current / target） */
  progress: { current: number; target: number }
}

export interface GamificationStatus {
  today: string
  level: LevelStatus
  missions: DailyMission[]
  achievements: AchievementStatus[]
}

/** 画面に通知する出来事（XP の獲得・レベルアップ・実績・ミッション達成） */
export type RewardEvent =
  | { kind: 'xp'; amount: number; reason: string }
  | { kind: 'level'; level: number }
  | {
      kind: 'achievement'
      id: string
      title: string
      description: string
      icon: AchievementIcon
    }
  | { kind: 'mission'; title: string; xp: number }

// ---------- 学習管理（Phase 3）：学習進捗の分析 ----------

export interface ConceptStat {
  id: string
  label: string
  language: Language
  description: string
  questionsTotal: number
  questionsSolved: number
  /** 採点した回数と、そのうち正解した回数 */
  attempts: number
  correct: number
  /** 0〜100。採点していなければ null */
  accuracyPercent: number | null
  /** 直近 14 日に間違えた回数 */
  recentWrong: number
  /** untried：未挑戦、weak：苦手、good：得意、learning：その間 */
  status: 'untried' | 'learning' | 'weak' | 'good'
  lesson: (LessonSummary & { courseId: Language }) | null
}

export interface LanguageReport {
  language: Language
  title: string
  lessonsCompleted: number
  lessonsAvailable: number
  questionsSolved: number
  questionsTotal: number
  attempts: number
  correct: number
  activeSeconds: number
}

export interface DailyReport {
  date: string
  activeSeconds: number
  lessonsCompleted: number
  questionsSolved: number
  xp: number
}

export interface ProgressReport {
  today: string
  totals: {
    lessonsCompleted: number
    lessonsAvailable: number
    questionsSolved: number
    questionsTotal: number
    attempts: number
    correct: number
    accuracyPercent: number | null
    firstTry: number
    activeSeconds: number
    studyDays: number
    streakDays: number
    bestStreakDays: number
    achievementsUnlocked: number
    achievementsTotal: number
  }
  /** 直近 84 日（12 週）分。古い順 */
  daily: DailyReport[]
  languages: LanguageReport[]
  concepts: ConceptStat[]
  /** 苦手分野（苦手な順に最大 3 つ） */
  weak: ConceptStat[]
}

export type HistoryItem =
  | { kind: 'lesson'; at: string; lessonId: string; title: string; courseId: Language }
  | {
      kind: 'question'
      at: string
      questionId: string
      title: string
      courseId: Language
      attempts: number
      /** その日に正解したか */
      solved: boolean
      /** その日に初めて正解したか */
      firstSolve: boolean
    }
  | { kind: 'achievement'; at: string; id: string; title: string; icon: AchievementIcon }

export interface HistoryDay {
  date: string
  activeSeconds: number
  xp: number
  missionsCompleted: number
  missionsTotal: number
  /** 新しい順 */
  items: HistoryItem[]
}

// ---------- データのバックアップ（Phase 3） ----------

export interface BackupPreview {
  /** 読み込みを確定するときに渡す */
  token: string
  username: string
  exportedAt: string
  appVersion: string
  counts: { lessons: number; submissions: number; studyDays: number; achievements: number }
  /** 同じプロフィールがこの PC にある（上書きするか、別のプロフィールとして読み込むかを選ぶ） */
  sameProfileExists: boolean
}

// ---------- プロジェクト制作（Phase 4） ----------

export interface ProjectStepContent {
  /** プロジェクト内で一意（英小文字・数字・ハイフン） */
  id: string
  title: string
  bodyHtml: string
  hintsHtml: string[]
  /** テストの id は「手順の id.t1」の形 */
  tests: TestCase[]
}

/** 教材のプロジェクト（main プロセスの中だけで使う。模範解答を含む） */
export interface ProjectContent {
  /** 例: python.janken */
  id: string
  title: string
  language: Language
  difficulty: number
  estimatedMinutes: number
  /** 一覧に出す 1 行の説明（Markdown なし） */
  summary: string
  overviewHtml: string
  /** 必要な知識（レッスン ID） */
  requires: string[]
  files: CodeQuestionFile[]
  entry: string
  /** Python の式のテストで、準備のためにプログラムを実行するときの標準入力 */
  stdin: string
  steps: ProjectStepContent[]
  /** 自分で確かめる項目（自動では確かめられないこと） */
  checklist: string[]
  /**
   * 教材の検証用：その手順（step）までのテストに、少なくとも 1 つ落ちるはずのコード。
   * 書いていないファイルは完成例のまま
   */
  wrongAnswers: { note: string; step: string; files: Record<string, string> }[]
}

export interface ProjectSummary {
  id: string
  title: string
  language: Language
  difficulty: number
  estimatedMinutes: number
  summary: string
  stepCount: number
}

/** 画面に渡す教材のプロジェクト（模範解答を含まない） */
export interface ProjectView extends ProjectSummary {
  overviewHtml: string
  requires: (LessonSummary & { courseId: Language })[]
  files: { path: string; starter: string; readonly: boolean }[]
  entry: string
  stdin: string
  /**
   * 手順。Python・CSS は画面側で実行するため隠しテストも含む。
   * Java は main プロセスで実行するため、隠しテストは名前だけ
   */
  steps: ProjectStepContent[]
  checklist: string[]
}

export type UserProjectStatus = 'in_progress' | 'completed'

/** 学習者のプロジェクト（教材のプロジェクトに取り組んだもの、または自由制作） */
export interface UserProjectDetail {
  id: string
  /** 教材のプロジェクトの ID。自由制作は null */
  projectId: string | null
  /** 教材のプロジェクトとして取り組める（教材から無くなったものは false で、自由制作と同じに扱う） */
  guided: boolean
  title: string
  language: Language
  status: UserProjectStatus
  files: CodeFile[]
  entry: string
  /** 手順 ID → 最後に確かめたときに合格したか */
  steps: Record<string, boolean>
  /** 自分で確かめる項目の番号 → チェックしたか */
  selfChecks: Record<number, boolean>
  solutionViewed: boolean
  createdAt: string
  updatedAt: string
  completedAt: string | null
}

export interface UserProjectSummary {
  id: string
  projectId: string | null
  title: string
  language: Language
  status: UserProjectStatus
  fileCount: number
  updatedAt: string
}

export interface GuidedProjectEntry extends ProjectSummary {
  /** まだ始めていなければ null */
  userProjectId: string | null
  status: 'not_started' | UserProjectStatus
  stepsPassed: number
}

export interface ProjectsOverview {
  guided: GuidedProjectEntry[]
  free: UserProjectSummary[]
}

export interface ProjectCheckOutcome {
  project: UserProjectDetail
  /** 今回確かめた手順の結果（手順の順番） */
  steps: { id: string; passed: boolean }[]
  /** 今回の確認で、初めて完成した */
  completedNow: boolean
}
