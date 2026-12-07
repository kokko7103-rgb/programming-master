import { z } from 'zod'
import {
  CreateProfileInputSchema,
  LessonIdSchema,
  LessonRefInputSchema,
  ProfileIdSchema,
  RecordActivityInputSchema,
  UpdateProfileInputSchema
} from './schemas'
import type {
  ActivitySummary,
  AppInfo,
  Catalog,
  LessonDetail,
  LessonProgressRecord,
  ProgressOverview,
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
  'activity:getSummary': null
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
}

type InputOf<S> = S extends z.ZodType ? z.input<S> : undefined
export type IpcInput<C extends IpcChannel> = InputOf<(typeof ipcInputSchemas)[C]>

/** 入力が不要なチャンネル */
export type NoInputChannel = {
  [C in IpcChannel]: (typeof ipcInputSchemas)[C] extends null ? C : never
}[IpcChannel]

export const IPC_CHANNELS = Object.keys(ipcInputSchemas) as IpcChannel[]
