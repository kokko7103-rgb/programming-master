import { z } from 'zod'
import type { CodeFile, JavaStatus, RunResult } from './runner-types'
import {
  CreateProfileInputSchema,
  DraftRefInputSchema,
  DraftSaveInputSchema,
  GradeJavaInputSchema,
  LessonIdSchema,
  LessonRefInputSchema,
  ProfileIdSchema,
  QuestionRefInputSchema,
  RecordActivityInputSchema,
  RunJavaInputSchema,
  SolutionInputSchema,
  SubmitAnswerInputSchema,
  SubmitCodeInputSchema,
  UpdateProfileInputSchema
} from './schemas'
import type {
  ActivitySummary,
  AppInfo,
  Catalog,
  ExerciseOverview,
  LessonDetail,
  LessonProgressRecord,
  ProgressOverview,
  QuestionProgress,
  QuestionReveal,
  QuestionView,
  ReviewItem,
  SubmissionOutcome,
  UserProfile
} from './types'

/**
 * IPC の契約。チャンネル名 → 入力スキーマ（null は入力なし）。
 * main はここに無いチャンネルを受け付けず、入力は必ずこのスキーマで検証する。
 */
export const ipcInputSchemas = {
  'app:getInfo': null,
  'content:getCatalog': null,
  'content:getLesson': LessonRefInputSchema,
  'profiles:list': null,
  'profiles:getActive': null,
  'profiles:create': CreateProfileInputSchema,
  'profiles:switch': z.object({ profileId: ProfileIdSchema }),
  'profiles:update': UpdateProfileInputSchema,
  'progress:getOverview': null,
  'progress:getLesson': LessonRefInputSchema,
  'progress:markViewed': LessonRefInputSchema,
  'progress:setCompleted': z.object({ lessonId: LessonIdSchema, completed: z.boolean() }),
  'activity:record': RecordActivityInputSchema,
  'activity:getSummary': null,
  'content:getQuestion': QuestionRefInputSchema,
  'exercises:getOverview': null,
  'exercises:getProgress': QuestionRefInputSchema,
  'exercises:getReviewQueue': null,
  'exercises:submitAnswer': SubmitAnswerInputSchema,
  'exercises:submitCode': SubmitCodeInputSchema,
  'exercises:gradeJava': GradeJavaInputSchema,
  'exercises:getSolution': SolutionInputSchema,
  'drafts:get': DraftRefInputSchema,
  'drafts:save': DraftSaveInputSchema,
  'drafts:clear': DraftRefInputSchema,
  'java:getStatus': null,
  'java:run': RunJavaInputSchema,
  'java:stop': null
} as const

export type IpcChannel = keyof typeof ipcInputSchemas

export interface IpcOutputs {
  'app:getInfo': AppInfo
  'content:getCatalog': Catalog
  'content:getLesson': LessonDetail
  'profiles:list': UserProfile[]
  'profiles:getActive': UserProfile | null
  'profiles:create': UserProfile
  'profiles:switch': UserProfile
  'profiles:update': UserProfile
  'progress:getOverview': ProgressOverview
  'progress:getLesson': LessonProgressRecord
  'progress:markViewed': LessonProgressRecord
  'progress:setCompleted': LessonProgressRecord
  'activity:record': ActivitySummary
  'activity:getSummary': ActivitySummary
  'content:getQuestion': QuestionView
  'exercises:getOverview': ExerciseOverview
  'exercises:getProgress': QuestionProgress
  'exercises:getReviewQueue': ReviewItem[]
  'exercises:submitAnswer': SubmissionOutcome
  'exercises:submitCode': SubmissionOutcome
  'exercises:gradeJava': { result: RunResult; outcome: SubmissionOutcome }
  'exercises:getSolution': QuestionReveal
  'drafts:get': CodeFile[] | null
  'drafts:save': null
  'drafts:clear': null
  'java:getStatus': JavaStatus
  'java:run': RunResult
  'java:stop': null
}

type InputOf<S> = S extends z.ZodType ? z.input<S> : undefined
export type IpcInput<C extends IpcChannel> = InputOf<(typeof ipcInputSchemas)[C]>

/** 入力が不要なチャンネル */
export type NoInputChannel = {
  [C in IpcChannel]: (typeof ipcInputSchemas)[C] extends null ? C : never
}[IpcChannel]

export const IPC_CHANNELS = Object.keys(ipcInputSchemas) as IpcChannel[]
