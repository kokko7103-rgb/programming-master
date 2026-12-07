import { z } from 'zod'
import { LANGUAGES } from './types'
import type { UserSettings } from './types'

// ---------- 識別子 ----------

export const LanguageSchema = z.enum(LANGUAGES)

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const SlugSchema = z.string().regex(slug, '英小文字・数字・ハイフンのみ使えます')

/** 例: python.l1.intro.hello */
export const LessonIdSchema = z
  .string()
  .regex(
    /^(python|java|css)\.l[1-5]\.[a-z0-9-]+\.[a-z0-9-]+$/,
    'レッスン ID の形式が正しくありません'
  )

// ---------- 設定 ----------

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  dailyGoalMinutes: 30,
  dayStartHour: 4,
  editorFontSize: 15
}

export const UserSettingsSchema = z.object({
  theme: z.enum(['dark', 'light', 'system']),
  dailyGoalMinutes: z.number().int().min(5).max(480),
  dayStartHour: z.number().int().min(0).max(23),
  editorFontSize: z.number().int().min(11).max(28)
})

/** DB から読んだ設定 JSON を、欠けた項目を既定値で補って検証する */
export function parseStoredSettings(raw: unknown): UserSettings {
  const base = typeof raw === 'object' && raw !== null ? raw : {}
  const merged = { ...DEFAULT_SETTINGS, ...base }
  const result = UserSettingsSchema.safeParse(merged)
  return result.success ? result.data : { ...DEFAULT_SETTINGS }
}

// ---------- IPC 入力 ----------

export const UsernameSchema = z
  .string()
  .trim()
  .min(1, '名前を入力してください')
  .max(20, '名前は 20 文字以内にしてください')

export const CreateProfileInputSchema = z.object({
  username: UsernameSchema,
  primaryLanguage: LanguageSchema,
  dailyGoalMinutes: z.number().int().min(5).max(480)
})
export type CreateProfileInput = z.infer<typeof CreateProfileInputSchema>

export const UpdateProfileInputSchema = z.object({
  username: UsernameSchema.optional(),
  settings: UserSettingsSchema.partial().optional()
})
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>

export const ProfileIdSchema = z.string().uuid()

export const LessonRefInputSchema = z.object({ lessonId: LessonIdSchema })

export const RecordActivityInputSchema = z.object({
  /** 前回の送信からのアクティブ秒数。1 回の送信で 5 分を超えることはない */
  seconds: z.number().int().min(1).max(300),
  language: LanguageSchema.nullable()
})
export type RecordActivityInput = z.infer<typeof RecordActivityInputSchema>

// ---------- 教材ファイル（content/ 以下） ----------

export const CourseFileSchema = z
  .object({
    id: LanguageSchema,
    title: z.string().min(1),
    tagline: z.string().min(1),
    description: z.string().min(1),
    levels: z
      .array(
        z
          .object({
            number: z.number().int().min(1).max(5),
            title: z.string().min(1),
            summary: z.string().min(1),
            units: z
              .array(
                z
                  .object({
                    slug: SlugSchema,
                    title: z.string().min(1),
                    summary: z.string().min(1)
                  })
                  .strict()
              )
              .min(1)
          })
          .strict()
      )
      .length(5, 'レベルは 1〜5 の 5 段階すべてを定義してください')
  })
  .strict()
export type CourseFile = z.infer<typeof CourseFileSchema>

export const LessonFrontmatterSchema = z
  .object({
    id: LessonIdSchema,
    title: z.string().min(1).max(40),
    theme: z.string().min(1).max(60),
    objectives: z.array(z.string().min(1)).min(1).max(5),
    estimatedMinutes: z.number().int().min(1).max(120)
  })
  .strict()
export type LessonFrontmatter = z.infer<typeof LessonFrontmatterSchema>

export const GlossaryFileSchema = z.array(
  z
    .object({
      term: z.string().min(1),
      reading: z.string().min(1).optional(),
      description: z.string().min(1)
    })
    .strict()
)
