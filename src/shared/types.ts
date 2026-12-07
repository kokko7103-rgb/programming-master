/**
 * main / preload / renderer で共有するドメイン型。
 * 実行時の検証が必要なもの（設定・IPC 入力・教材ファイル）は zod スキーマを別ファイルに置く。
 */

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
