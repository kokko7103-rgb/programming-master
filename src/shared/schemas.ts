import { z } from 'zod'
import { AI_ASK_KINDS, MAX_AI_QUESTION_LENGTH, MAX_HINT_LEVEL } from './ai'
import { RUN_STATUSES } from './runner-types'
import {
  ACHIEVEMENT_ICONS,
  LANGUAGES,
  MISSION_CONDITIONS,
  MISSION_METRICS,
  QUESTION_TYPES
} from './types'
import type { UserSettings } from './types'

// ---------- 識別子 ----------

export const LanguageSchema = z.enum(LANGUAGES)

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const SlugSchema = z.string().regex(slug, '英小文字・数字・ハイフンのみ使えます')

/** 例: python.l1.intro.q-print（ユニットの ID + .q-スラッグ） */
export const QuestionIdSchema = z
  .string()
  .regex(
    /^(python|java|css)\.l[1-5]\.[a-z0-9-]+\.q-[a-z0-9-]+$/,
    '問題 ID の形式が正しくありません'
  )

/** コードのファイル名（例: main.py / Main.java / index.html / style.css） */
export const CodeFileNameSchema = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_-]*\.(py|java|css|html)$/, 'ファイル名が正しくありません')

/** 例: python.l1.intro.hello */
export const LessonIdSchema = z
  .string()
  .regex(
    /^(python|java|css)\.l[1-5]\.[a-z0-9-]+\.[a-z0-9-]+$/,
    'レッスン ID の形式が正しくありません'
  )

/** 例: python.print（言語 + スラッグ） */
export const ConceptIdSchema = z
  .string()
  .regex(
    /^(python|java|css)\.[a-z0-9]+(?:-[a-z0-9]+)*$/,
    '概念 ID の形式が正しくありません（例: python.print）'
  )

/** 教材のプロジェクトの ID。例: python.janken（言語 + スラッグ） */
export const ProjectIdSchema = z
  .string()
  .regex(
    /^(python|java|css)\.[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'プロジェクト ID の形式が正しくありません（例: python.janken）'
  )

/** 例: python.l1.intro */
export const UnitIdSchema = z
  .string()
  .regex(/^(python|java|css)\.l[1-5]\.[a-z0-9-]+$/, 'ユニット ID の形式が正しくありません')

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

export const QuestionRefInputSchema = z.object({ questionId: QuestionIdSchema })

const CodeFileInputSchema = z.object({
  path: CodeFileNameSchema,
  content: z.string().max(200_000, 'コードが長すぎます（20 万文字まで）')
})
const CodeFilesInputSchema = z.array(CodeFileInputSchema).min(1).max(10)

export const RunJavaInputSchema = z.object({
  files: CodeFilesInputSchema,
  entry: CodeFileNameSchema,
  stdin: z.string().max(100_000, '標準入力が長すぎます（10 万文字まで）')
})

export const SubmitAnswerInputSchema = z.object({
  questionId: QuestionIdSchema,
  answer: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('choice'),
      selected: z.array(z.number().int().min(0).max(9)).max(6)
    }),
    z.object({ type: z.literal('fill'), values: z.array(z.string().max(300)).max(8) }),
    z.object({ type: z.literal('order'), lines: z.array(z.string().max(1000)).max(12) })
  ])
})

export const SubmitCodeInputSchema = z.object({
  questionId: QuestionIdSchema,
  files: CodeFilesInputSchema,
  result: z.object({
    status: z.enum(RUN_STATUSES),
    tests: z.array(z.object({ id: z.string().max(40), passed: z.boolean() })).max(100),
    durationMs: z.number().int().min(0).max(3_600_000)
  })
})

export const GradeJavaInputSchema = z.object({
  questionId: QuestionIdSchema,
  files: CodeFilesInputSchema
})

export const SolutionInputSchema = z.object({ questionId: QuestionIdSchema, confirm: z.boolean() })

/** 下書きの保存先：問題、または言語ごとの「コードを試す」画面 */
export const DraftTargetSchema = z.union([
  QuestionIdSchema,
  z.enum(['playground.python', 'playground.java', 'playground.css']),
  // AI が作った練習問題（Phase 5）
  z.string().regex(/^ai\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
])
export const DraftRefInputSchema = z.object({ targetId: DraftTargetSchema })
export const DraftSaveInputSchema = z.object({
  targetId: DraftTargetSchema,
  files: CodeFilesInputSchema
})

// ---------- プロジェクト制作（Phase 4） ----------

export const UserProjectIdSchema = z.string().uuid()
export const ProjectTitleSchema = z
  .string()
  .trim()
  .min(1, '名前を入力してください')
  .max(40, '名前は 40 文字以内にしてください')
  // 名前は Java のコメント（// …）や HTML の見出しに入れるので、改行などの制御文字は使わない
  .regex(/^[^\p{Cc}]*$/u, '名前に改行やタブは使えません')

export const ProjectRefInputSchema = z.object({ projectId: ProjectIdSchema })
export const UserProjectRefInputSchema = z.object({ userProjectId: UserProjectIdSchema })
export const CreateFreeProjectInputSchema = z.object({
  title: ProjectTitleSchema,
  language: LanguageSchema
})
export const RenameProjectInputSchema = z.object({
  userProjectId: UserProjectIdSchema,
  title: ProjectTitleSchema
})
export const SaveProjectFilesInputSchema = z.object({
  userProjectId: UserProjectIdSchema,
  files: CodeFilesInputSchema
})
export const RecordProjectCheckInputSchema = z.object({
  userProjectId: UserProjectIdSchema,
  /** この手順までのテストをまとめて確かめた */
  stepId: SlugSchema,
  files: CodeFilesInputSchema,
  result: z.object({
    status: z.enum(RUN_STATUSES),
    tests: z.array(z.object({ id: z.string().max(80), passed: z.boolean() })).max(200),
    durationMs: z.number().int().min(0).max(3_600_000)
  })
})
export const CheckJavaProjectInputSchema = z.object({
  userProjectId: UserProjectIdSchema,
  stepId: SlugSchema,
  files: CodeFilesInputSchema
})
export const SelfCheckInputSchema = z.object({
  userProjectId: UserProjectIdSchema,
  index: z.number().int().min(0).max(19),
  checked: z.boolean()
})
export const ProjectSolutionInputSchema = z.object({
  userProjectId: UserProjectIdSchema,
  /** 完成例を見ると完成時の XP が減るため、画面で確認してから true を送る */
  confirm: z.literal(true)
})

export const ApplyImportInputSchema = z.object({
  token: z.string().uuid(),
  /** overwrite：同じプロフィールとして上書き、copy：別のプロフィールとして読み込む */
  mode: z.enum(['overwrite', 'copy'])
})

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

// ---------- 概念・実績・ミッション（content/concepts.yaml・achievements.yaml・missions.yaml） ----------

export const ConceptsFileSchema = z
  .array(
    z
      .object({
        id: ConceptIdSchema,
        label: z.string().min(1).max(24),
        description: z.string().min(1).max(80),
        lesson: LessonIdSchema.optional()
      })
      .strict()
  )
  .min(1)

const Count = z.number().int().min(1).max(10_000)

export const AchievementConditionSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('lessons_completed'),
      count: Count,
      language: LanguageSchema.optional()
    })
    .strict(),
  z
    .object({
      type: z.literal('questions_solved'),
      count: Count,
      language: LanguageSchema.optional(),
      questionTypes: z.array(z.enum(QUESTION_TYPES)).min(1).optional()
    })
    .strict(),
  z.object({ type: z.literal('first_try'), count: Count }).strict(),
  z.object({ type: z.literal('streak'), days: Count }).strict(),
  z.object({ type: z.literal('study_minutes'), minutes: Count }).strict(),
  z.object({ type: z.literal('level'), level: z.number().int().min(2).max(99) }).strict(),
  z.object({ type: z.literal('review_mastered'), count: Count }).strict(),
  z.object({ type: z.literal('mission_days'), count: Count }).strict(),
  z.object({ type: z.literal('unit_completed'), unit: UnitIdSchema }).strict(),
  z
    .object({
      type: z.literal('level_completed'),
      language: LanguageSchema,
      level: z.number().int().min(1).max(5)
    })
    .strict(),
  z
    .object({ type: z.literal('languages'), count: z.number().int().min(1).max(LANGUAGES.length) })
    .strict(),
  z
    .object({
      type: z.literal('projects_completed'),
      count: Count,
      language: LanguageSchema.optional()
    })
    .strict()
])

export const AchievementsFileSchema = z
  .array(
    z
      .object({
        id: SlugSchema,
        title: z.string().min(1).max(20),
        description: z.string().min(1).max(60),
        icon: z.enum(ACHIEVEMENT_ICONS),
        condition: AchievementConditionSchema
      })
      .strict()
  )
  .min(1)

export const MissionsFileSchema = z
  .array(
    z
      .object({
        id: SlugSchema,
        title: z.string().min(1).max(40),
        metric: z.enum(MISSION_METRICS),
        target: z.union([z.number().int().min(1).max(100), z.literal('goal')]),
        when: z.enum(MISSION_CONDITIONS).optional(),
        pick: z.enum(['always', 'priority', 'random']).default('random')
      })
      .strict()
  )
  .min(1)

// ---------- 問題ファイル（content/<言語>/l<N>/<ユニット>/qNN-slug.yaml） ----------

const Markdown = z.string().trim().min(1)
const CodeLanguageSchema = z.enum(['python', 'java', 'css', 'html'])

const QuestionBaseShape = {
  id: QuestionIdSchema,
  title: z.string().min(1).max(40),
  lesson: LessonIdSchema.optional(),
  difficulty: z.number().int().min(1).max(3).default(1),
  concepts: z.array(ConceptIdSchema).min(1, '概念（concepts）を 1 つ以上指定してください').max(3),
  estimatedMinutes: z.number().int().min(1).max(60).default(5),
  prompt: Markdown,
  explanation: Markdown,
  hints: z.array(Markdown).max(3).default([])
}

export const ChoiceQuestionFileSchema = z
  .object({
    ...QuestionBaseShape,
    type: z.literal('choice'),
    choices: z
      .array(
        z
          .object({
            text: Markdown,
            correct: z.boolean().default(false),
            feedback: Markdown.optional()
          })
          .strict()
      )
      .min(2)
      .max(6)
  })
  .strict()

export const FillQuestionFileSchema = z
  .object({
    ...QuestionBaseShape,
    type: z.literal('fill'),
    language: CodeLanguageSchema,
    /** 空欄は ___1___ のように書く */
    code: z.string().min(1),
    blanks: z
      .array(
        z
          .object({
            answers: z.array(z.string().min(1)).min(1),
            width: z.number().int().min(2).max(40).optional()
          })
          .strict()
      )
      .min(1)
      .max(8),
    ignoreQuoteStyle: z.boolean().default(true)
  })
  .strict()

export const OrderQuestionFileSchema = z
  .object({
    ...QuestionBaseShape,
    type: z.literal('order'),
    language: CodeLanguageSchema,
    /** 正しい順番で書く（画面では並べ替えて出す） */
    lines: z.array(z.string().min(1)).min(3).max(12)
  })
  .strict()

/** 教材のコードのファイル（問題・プロジェクト共通） */
const ContentCodeFileSchema = z
  .object({
    path: CodeFileNameSchema,
    starter: z.string(),
    /** 変更できないファイル（readonly）では省略でき、starter と同じ内容になる */
    solution: z.string().optional(),
    readonly: z.boolean().default(false)
  })
  .strict()
  .refine((f) => f.readonly || f.solution !== undefined, {
    message: 'solution（模範解答）が必要です（省略できるのは readonly のファイルだけ）',
    path: ['solution']
  })

export const CodeQuestionFileSchema = z
  .object({
    ...QuestionBaseShape,
    type: z.enum(['code', 'fix', 'practical']),
    files: z.array(ContentCodeFileSchema).min(1).max(4),
    entry: CodeFileNameSchema.optional(),
    /** 形はテストの種類ごとに違うので、教材ビルダーで検証する */
    tests: z.array(z.record(z.string(), z.unknown())).min(1).max(20),
    wrongAnswers: z
      .array(z.object({ note: Markdown, files: z.record(CodeFileNameSchema, z.string()) }).strict())
      .default([]),
    checklist: z.array(Markdown).max(8).default([])
  })
  .strict()

export const OutputTestFileSchema = z
  .object({
    name: z.string().min(1).optional(),
    stdin: z.string().default(''),
    expected: z.string(),
    hidden: z.boolean().default(false),
    strict: z.boolean().default(false),
    /** true なら expected の各行が出力に順番どおりに含まれていればよい */
    contains: z.boolean().default(false)
  })
  .strict()
  .refine((t) => !(t.strict && t.contains), 'strict と contains は同時に指定できません')

export const ExprTestFileSchema = z
  .object({
    name: z.string().min(1).optional(),
    expr: z.string().min(1),
    expected: z.string().min(1),
    hidden: z.boolean().default(false)
  })
  .strict()

export const CssTestFileSchema = z
  .object({
    name: z.string().min(1),
    selector: z.string().min(1),
    viewport: z.number().int().min(320).max(1920).optional(),
    hidden: z.boolean().default(false),
    exists: z.literal(true).optional(),
    count: z.number().int().min(0).optional(),
    style: z.record(z.string(), z.string()).optional(),
    layout: z.enum(['row', 'column', 'centered-x', 'centered-y']).optional(),
    text: z.string().optional(),
    size: z
      .object({
        width: z.number().positive().optional(),
        height: z.number().positive().optional()
      })
      .strict()
      .refine((s) => s.width !== undefined || s.height !== undefined, 'width か height が必要です')
      .optional()
  })
  .strict()
  .refine(
    (t) =>
      [t.exists, t.count, t.style, t.layout, t.text, t.size].filter((v) => v !== undefined)
        .length === 1,
    '検査の種類（exists・count・style・layout・text・size）を 1 つだけ指定してください'
  )

// ---------- プロジェクト（content/projects/<言語>/<番号>-<スラッグ>.yaml） ----------

export const ProjectFileSchema = z
  .object({
    id: ProjectIdSchema,
    title: z.string().min(1).max(40),
    difficulty: z.number().int().min(1).max(5),
    estimatedMinutes: z.number().int().min(5).max(600),
    summary: z.string().min(1).max(80),
    overview: Markdown,
    requires: z.array(LessonIdSchema).max(20).default([]),
    files: z.array(ContentCodeFileSchema).min(1).max(6),
    entry: CodeFileNameSchema.optional(),
    stdin: z.string().default(''),
    steps: z
      .array(
        z
          .object({
            id: SlugSchema,
            title: z.string().min(1).max(40),
            body: Markdown,
            hints: z.array(Markdown).max(4).default([]),
            /** 形はテストの種類ごとに違うので、教材ビルダーで検証する */
            tests: z.array(z.record(z.string(), z.unknown())).min(1).max(20)
          })
          .strict()
      )
      .min(1)
      .max(10),
    checklist: z.array(Markdown).max(8).default([]),
    /** 教材の検証用：その手順までのテストに、少なくとも 1 つ落ちるはずのコード */
    wrongAnswers: z
      .array(
        z
          .object({
            note: Markdown,
            step: SlugSchema,
            files: z.record(CodeFileNameSchema, z.string())
          })
          .strict()
      )
      .default([])
  })
  .strict()

// ---------- AI 講師（Phase 5） ----------

export const AiTargetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('question'), questionId: QuestionIdSchema }),
  z.object({
    type: z.literal('project'),
    userProjectId: UserProjectIdSchema,
    stepId: SlugSchema.nullable()
  }),
  z.object({ type: z.literal('playground'), language: LanguageSchema })
])

const AiTextSchema = z.string().max(20_000)

export const AiAskInputSchema = z.object({
  target: AiTargetSchema,
  kind: z.enum(AI_ASK_KINDS),
  level: z.number().int().min(1).max(MAX_HINT_LEVEL).optional(),
  files: CodeFilesInputSchema,
  run: z
    .object({
      status: z.enum(RUN_STATUSES),
      stdout: AiTextSchema,
      stderr: AiTextSchema,
      diagnostics: z
        .array(
          z.object({
            file: z.string().max(100).optional(),
            line: z.number().int(),
            column: z.number().int().optional(),
            severity: z.enum(['error', 'warning']),
            message: z.string().max(2_000)
          })
        )
        .max(50),
      tests: z
        .array(
          z.object({
            name: z.string().max(200),
            passed: z.boolean(),
            hidden: z.boolean(),
            expected: z.string().max(5_000).optional(),
            actual: z.string().max(5_000).optional(),
            message: z.string().max(2_000).optional()
          })
        )
        .max(100)
    })
    .nullable(),
  message: z
    .string()
    .trim()
    .max(MAX_AI_QUESTION_LENGTH, `質問は ${MAX_AI_QUESTION_LENGTH} 文字以内にしてください`)
    .optional()
})

export const AiRequestRefSchema = z.object({ requestId: z.string().uuid() })
export const AiConsentInputSchema = z.object({ consented: z.boolean() })
export const AiKeyInputSchema = z.object({
  apiKey: z
    .string()
    .trim()
    .regex(
      /^sk-ant-[A-Za-z0-9_-]{20,300}$/,
      'API キーの形式が正しくありません（sk-ant- で始まります）'
    )
})
export const AiTargetInputSchema = z.object({ target: AiTargetSchema })
export const AiPracticeIdSchema = z.string().uuid()
export const AiPracticeRefSchema = z.object({ id: AiPracticeIdSchema })
export const AiConfirmPracticeInputSchema = z.object({
  id: AiPracticeIdSchema,
  /** 完成例がすべてのテストに合格し、初期コードが少なくとも 1 つのテストに落ちたか */
  solutionPassed: z.boolean(),
  starterFailed: z.boolean()
})
export const AiPracticeAttemptInputSchema = z.object({
  id: AiPracticeIdSchema,
  files: CodeFilesInputSchema,
  passed: z.boolean()
})
export const AiGenerateInputSchema = z.object({
  questionId: QuestionIdSchema,
  /** 前に作った問題が確かめで不合格だったので、作り直す */
  retry: z.boolean().default(false)
})
export const AiPracticeSolutionInputSchema = z.object({
  id: AiPracticeIdSchema,
  /** 2 回採点する前に見るときは、確認したことを示す */
  confirm: z.boolean()
})
export const AiPracticeGradeJavaInputSchema = z.object({
  id: AiPracticeIdSchema,
  files: CodeFilesInputSchema
})
