import type { z } from 'zod'
import type { ContentService } from '../content/content-service'
import type { JavaRunner } from '../java/java-runner'
import type { ActivityService } from '../services/activity-service'
import type { ExerciseService } from '../services/exercise-service'
import type { ProfileService } from '../services/profile-service'
import type { ProgressService } from '../services/progress-service'
import { AppError } from '../errors'
import type { IpcChannel, IpcOutputs, ipcInputSchemas } from '@shared/ipc-contract'
import type { AppInfo, UserProfile } from '@shared/types'

type ParsedInput<C extends IpcChannel> = (typeof ipcInputSchemas)[C] extends z.ZodType
  ? z.output<(typeof ipcInputSchemas)[C]>
  : undefined

export type IpcHandlers = {
  [C in IpcChannel]: (input: ParsedInput<C>) => IpcOutputs[C] | Promise<IpcOutputs[C]>
}

export interface HandlerDeps {
  content: ContentService
  profiles: ProfileService
  progress: ProgressService
  activity: ActivityService
  exercises: ExerciseService
  java: JavaRunner
  appInfo: () => AppInfo
  /** テーマなど、main 側に反映が必要な設定が変わったとき */
  onProfileChanged?: (profile: UserProfile) => void
}

/** IPC チャンネル → サービス呼び出し。入力は登録側（register.ts）で検証済み */
export function createHandlers(d: HandlerDeps): IpcHandlers {
  const active = () => d.profiles.requireActive()
  const changed = (p: UserProfile) => {
    d.onProfileChanged?.(p)
    return p
  }
  return {
    'app:getInfo': () => d.appInfo(),
    'content:getCatalog': () => d.content.getCatalog(),
    'content:getLesson': ({ lessonId }) => d.content.getLesson(lessonId),
    'profiles:list': () => d.profiles.list(),
    'profiles:getActive': () => d.profiles.getActive(),
    'profiles:create': (input) => changed(d.profiles.create(input)),
    'profiles:switch': ({ profileId }) => changed(d.profiles.switchTo(profileId)),
    'profiles:update': (input) => changed(d.profiles.updateActive(input)),
    'progress:getOverview': () => d.progress.overview(active()),
    'progress:getLesson': ({ lessonId }) => d.progress.get(active(), lessonId),
    'progress:markViewed': ({ lessonId }) => d.progress.markViewed(active(), lessonId),
    'progress:setCompleted': ({ lessonId, completed }) =>
      d.progress.setCompleted(active(), lessonId, completed),
    'activity:record': ({ seconds, language }) => d.activity.record(active(), seconds, language),
    'activity:getSummary': () => d.activity.summary(active()),
    'content:getQuestion': ({ questionId }) => d.content.getQuestionView(questionId),
    'exercises:getOverview': () => d.exercises.overview(active()),
    'exercises:getProgress': ({ questionId }) => d.exercises.progress(active(), questionId),
    'exercises:getReviewQueue': () => d.exercises.reviewQueue(active()),
    'exercises:submitAnswer': ({ questionId, answer }) =>
      d.exercises.submitAnswer(active(), questionId, answer),
    'exercises:submitCode': ({ questionId, files, result }) =>
      d.exercises.submitCodeResult(active(), questionId, files, result),
    'exercises:gradeJava': async ({ questionId, files }) => {
      const user = active()
      const q = d.exercises.codeQuestion(questionId)
      if (q.language !== 'java') {
        throw new AppError('INVALID_STATE', 'Java の問題ではありません。')
      }
      // 読み取り専用のファイルは教材のものを使い、テストは教材から取り出す（画面から受け取らない）
      const runFiles = q.files.map((f) => ({
        path: f.path,
        content: f.readonly
          ? f.starter
          : (files.find((x) => x.path === f.path)?.content ?? f.starter)
      }))
      const result = await d.java.run({
        language: 'java',
        files: runFiles,
        entry: q.entry,
        stdin: '',
        tests: q.tests
      })
      if (result.status === 'unavailable' || result.status === 'internal_error') {
        // 実行環境の問題は、学習者の解答として記録しない
        throw new AppError(
          'JAVA_UNAVAILABLE',
          result.notice ?? 'Java の実行環境を準備できませんでした。'
        )
      }
      const outcome = d.exercises.recordJavaResult(user, questionId, runFiles, result)
      // 隠しテストの期待値と入力は画面に返さない
      return {
        result: {
          ...result,
          tests: result.tests?.map((t) =>
            t.hidden ? { ...t, expected: undefined, actual: undefined } : t
          )
        },
        outcome
      }
    },
    'exercises:getSolution': ({ questionId, confirm }) =>
      d.exercises.solution(active(), questionId, confirm),
    'drafts:get': ({ targetId }) => d.exercises.getDraft(active(), targetId),
    'drafts:save': ({ targetId, files }) => d.exercises.saveDraft(active(), targetId, files),
    'drafts:clear': ({ targetId }) => d.exercises.clearDraft(active(), targetId),
    'java:getStatus': () => d.java.status(),
    'java:run': ({ files, entry, stdin }) => d.java.run({ language: 'java', files, entry, stdin }),
    'java:stop': () => {
      d.java.stop()
      return null
    }
  }
}
