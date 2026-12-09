import { z } from 'zod'
import type {
  AiAdvice,
  AiPracticeCandidate,
  AiPracticeSolution,
  AiPracticeSummary,
  AiPracticeView,
  AiStatus,
  AiTargetState
} from './ai'
import type { CodeFile, JavaStatus, RunResult } from './runner-types'
import {
  AiAskInputSchema,
  AiConfirmPracticeInputSchema,
  AiConsentInputSchema,
  AiGenerateInputSchema,
  AiKeyInputSchema,
  AiPracticeAttemptInputSchema,
  AiPracticeGradeJavaInputSchema,
  AiPracticeRefSchema,
  AiPracticeSolutionInputSchema,
  AiRequestRefSchema,
  AiTargetInputSchema,
  ApplyImportInputSchema,
  CheckJavaProjectInputSchema,
  CreateFreeProjectInputSchema,
  CreateProfileInputSchema,
  DraftRefInputSchema,
  DraftSaveInputSchema,
  GradeJavaInputSchema,
  LessonIdSchema,
  LessonRefInputSchema,
  ProfileIdSchema,
  ProjectRefInputSchema,
  ProjectSolutionInputSchema,
  QuestionRefInputSchema,
  RecordActivityInputSchema,
  RecordProjectCheckInputSchema,
  RenameProjectInputSchema,
  RunJavaInputSchema,
  SaveProjectFilesInputSchema,
  SelfCheckInputSchema,
  SolutionInputSchema,
  SubmitAnswerInputSchema,
  SubmitCodeInputSchema,
  UpdateProfileInputSchema,
  UserProjectRefInputSchema
} from './schemas'
import type {
  ActivitySummary,
  AppInfo,
  BackupPreview,
  Catalog,
  ExerciseOverview,
  GamificationStatus,
  HistoryDay,
  LessonDetail,
  LessonProgressRecord,
  ProgressOverview,
  ProgressReport,
  ProjectCheckOutcome,
  ProjectsOverview,
  ProjectView,
  QuestionProgress,
  QuestionReveal,
  QuestionView,
  ReviewItem,
  RewardEvent,
  SubmissionOutcome,
  UserProfile,
  UserProjectDetail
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
  'java:stop': null,
  'gamification:getStatus': null,
  'gamification:takeRewards': null,
  'analytics:getProgress': null,
  'analytics:getHistory': null,
  'backup:export': null,
  'backup:pickImport': null,
  'backup:applyImport': ApplyImportInputSchema,
  'projects:getOverview': null,
  'projects:getGuided': ProjectRefInputSchema,
  'projects:start': ProjectRefInputSchema,
  'projects:get': UserProjectRefInputSchema,
  'projects:createFree': CreateFreeProjectInputSchema,
  'projects:rename': RenameProjectInputSchema,
  'projects:delete': UserProjectRefInputSchema,
  'projects:reset': UserProjectRefInputSchema,
  'projects:saveFiles': SaveProjectFilesInputSchema,
  'projects:recordCheck': RecordProjectCheckInputSchema,
  'projects:checkJava': CheckJavaProjectInputSchema,
  'projects:setSelfCheck': SelfCheckInputSchema,
  'projects:getSolution': ProjectSolutionInputSchema,
  'projects:export': UserProjectRefInputSchema,
  'ai:getStatus': null,
  'ai:setConsent': AiConsentInputSchema,
  'ai:saveKey': AiKeyInputSchema,
  'ai:deleteKey': null,
  'ai:testKey': null,
  'ai:getTargetState': AiTargetInputSchema,
  'ai:ask': AiAskInputSchema,
  'ai:cancel': AiRequestRefSchema,
  'ai:generateQuestion': AiGenerateInputSchema,
  'ai:confirmQuestion': AiConfirmPracticeInputSchema,
  'ai:listQuestions': null,
  'ai:getQuestion': AiPracticeRefSchema,
  'ai:recordAttempt': AiPracticeAttemptInputSchema,
  'ai:gradeJava': AiPracticeGradeJavaInputSchema,
  'ai:getQuestionSolution': AiPracticeSolutionInputSchema,
  'ai:getAdvice': null,
  'ai:createAdvice': null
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
  'gamification:getStatus': GamificationStatus
  'gamification:takeRewards': RewardEvent[]
  'analytics:getProgress': ProgressReport
  'analytics:getHistory': HistoryDay[]
  /** 書き出したファイルの場所。保存を取り消したら null */
  'backup:export': { path: string } | null
  /** 読み込むファイルの内容の確認。ファイルの選択を取り消したら null */
  'backup:pickImport': BackupPreview | null
  'backup:applyImport': UserProfile
  'projects:getOverview': ProjectsOverview
  /** record はまだ始めていなければ null */
  'projects:getGuided': { project: ProjectView; record: UserProjectDetail | null }
  'projects:start': UserProjectDetail
  'projects:get': UserProjectDetail
  'projects:createFree': UserProjectDetail
  'projects:rename': UserProjectDetail
  'projects:delete': null
  'projects:reset': UserProjectDetail
  'projects:saveFiles': null
  'projects:recordCheck': ProjectCheckOutcome
  'projects:checkJava': { result: RunResult; outcome: ProjectCheckOutcome }
  'projects:setSelfCheck': UserProjectDetail
  'projects:getSolution': { files: CodeFile[] }
  /** 書き出したフォルダ。フォルダの選択を取り消したら null */
  'projects:export': { path: string } | null
  'ai:getStatus': AiStatus
  'ai:setConsent': AiStatus
  'ai:saveKey': AiStatus
  'ai:deleteKey': AiStatus
  /** つながれば null（つながらなければエラー） */
  'ai:testKey': null
  'ai:getTargetState': AiTargetState
  /** 回答は ai:event で少しずつ届く */
  'ai:ask': { requestId: string }
  'ai:cancel': null
  'ai:generateQuestion': AiPracticeCandidate
  'ai:confirmQuestion': AiPracticeCandidate
  'ai:listQuestions': AiPracticeSummary[]
  'ai:getQuestion': AiPracticeView
  'ai:recordAttempt': AiPracticeView
  'ai:gradeJava': { result: RunResult; view: AiPracticeView }
  'ai:getQuestionSolution': AiPracticeSolution
  /** まだ作っていなければ null */
  'ai:getAdvice': AiAdvice | null
  'ai:createAdvice': AiAdvice
}

type InputOf<S> = S extends z.ZodType ? z.input<S> : undefined
export type IpcInput<C extends IpcChannel> = InputOf<(typeof ipcInputSchemas)[C]>

/** 入力が不要なチャンネル */
export type NoInputChannel = {
  [C in IpcChannel]: (typeof ipcInputSchemas)[C] extends null ? C : never
}[IpcChannel]

export const IPC_CHANNELS = Object.keys(ipcInputSchemas) as IpcChannel[]
