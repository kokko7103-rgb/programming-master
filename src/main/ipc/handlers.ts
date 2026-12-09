import type { z } from 'zod'
import type { ContentService } from '../content/content-service'
import type { JavaRunner } from '../java/java-runner'
import type { ActivityService } from '../services/activity-service'
import type { AiService } from '../services/ai-service'
import type { AiStudyService } from '../services/ai-study-service'
import type { AnalyticsService } from '../services/analytics-service'
import { BackupService } from '../services/backup-service'
import type { ExerciseService } from '../services/exercise-service'
import type { GamificationService } from '../services/gamification-service'
import type { ProfileService } from '../services/profile-service'
import type { ProgressService } from '../services/progress-service'
import type { ProjectService } from '../services/project-service'
import { AppError } from '../errors'
import type { IpcChannel, IpcOutputs, ipcInputSchemas } from '@shared/ipc-contract'
import type { AppInfo, UserProfile } from '@shared/types'

type ParsedInput<C extends IpcChannel> = (typeof ipcInputSchemas)[C] extends z.ZodType
  ? z.output<(typeof ipcInputSchemas)[C]>
  : undefined

export type IpcHandlers = {
  [C in IpcChannel]: (input: ParsedInput<C>) => IpcOutputs[C] | Promise<IpcOutputs[C]>
}

/** ファイルの保存先・読み込むファイルを選ぶダイアログ（main/index.ts で Electron の dialog を使う） */
export interface FileDialogs {
  /** 取り消したら null */
  chooseSavePath(defaultName: string): Promise<string | null>
  chooseOpenPath(): Promise<string | null>
  /** プロジェクトを書き出すフォルダ */
  chooseDirectory(): Promise<string | null>
}

export interface HandlerDeps {
  content: ContentService
  profiles: ProfileService
  progress: ProgressService
  activity: ActivityService
  exercises: ExerciseService
  gamification: GamificationService
  analytics: AnalyticsService
  backup: BackupService
  projects: ProjectService
  ai: AiService
  aiStudy: AiStudyService
  dialogs: FileDialogs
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
    'activity:record': ({ seconds, language }) => {
      const user = active()
      const summary = d.activity.record(user, seconds, language)
      // 学習時間のミッション・連続日数の実績などを確かめ直す
      d.gamification.evaluate(user)
      return summary
    },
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
    },
    'gamification:getStatus': () => d.gamification.status(active()),
    'gamification:takeRewards': () => d.gamification.takeRewards(active()),
    'analytics:getProgress': () => d.analytics.progress(active()),
    'analytics:getHistory': () => d.analytics.history(active()),
    'backup:export': async () => {
      const user = active()
      const path = await d.dialogs.chooseSavePath(BackupService.defaultFileName(user, new Date()))
      if (!path) return null
      const info = d.appInfo()
      await d.backup.writeExport(user, path, {
        appVersion: info.version,
        contentVersion: info.contentVersion
      })
      return { path }
    },
    'backup:pickImport': async () => {
      const path = await d.dialogs.chooseOpenPath()
      if (!path) return null
      return d.backup.prepareImport(path)
    },
    'projects:getOverview': () => d.projects.overview(active()),
    'projects:getGuided': ({ projectId }) => d.projects.guided(active(), projectId),
    'projects:start': ({ projectId }) => d.projects.start(active(), projectId),
    'projects:get': ({ userProjectId }) => d.projects.get(active(), userProjectId),
    'projects:createFree': ({ title, language }) =>
      d.projects.createFree(active(), title, language),
    'projects:rename': ({ userProjectId, title }) =>
      d.projects.rename(active(), userProjectId, title),
    'projects:delete': ({ userProjectId }) => d.projects.delete(active(), userProjectId),
    'projects:reset': ({ userProjectId }) => d.projects.reset(active(), userProjectId),
    'projects:saveFiles': ({ userProjectId, files }) =>
      d.projects.saveFiles(active(), userProjectId, files),
    'projects:recordCheck': ({ userProjectId, stepId, files, result }) =>
      d.projects.recordCheck(active(), userProjectId, stepId, files, result),
    'projects:checkJava': async ({ userProjectId, stepId, files }) => {
      const user = active()
      // テストは教材から取り出す（画面から受け取らない）。ファイルは実行の前に保存する
      const plan = d.projects.javaCheckPlan(user, userProjectId, stepId, files)
      const result = await d.java.run({
        language: 'java',
        files: plan.files,
        entry: plan.entry,
        stdin: '',
        tests: plan.tests
      })
      if (result.status === 'unavailable' || result.status === 'internal_error') {
        throw new AppError(
          'JAVA_UNAVAILABLE',
          result.notice ?? 'Java の実行環境を準備できませんでした。'
        )
      }
      const outcome = d.projects.recordJavaCheck(user, userProjectId, stepId, plan.files, {
        status: result.status,
        tests: (result.tests ?? []).map((t) => ({ id: t.id, passed: t.passed }))
      })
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
    'projects:setSelfCheck': ({ userProjectId, index, checked }) =>
      d.projects.setSelfCheck(active(), userProjectId, index, checked),
    'projects:getSolution': ({ userProjectId }) => d.projects.solution(active(), userProjectId),
    'projects:export': async ({ userProjectId }) => {
      const user = active()
      d.projects.get(user, userProjectId) // 無いプロジェクトなら、フォルダを選ぶ前に知らせる
      const dir = await d.dialogs.chooseDirectory()
      if (!dir) return null
      return { path: await d.projects.exportTo(user, userProjectId, dir) }
    },
    'ai:getStatus': () => d.ai.status(active()),
    'ai:setConsent': ({ consented }) => d.ai.setConsent(active(), consented),
    'ai:saveKey': ({ apiKey }) => d.ai.saveKey(active(), apiKey),
    'ai:deleteKey': () => d.ai.deleteKey(active()),
    'ai:testKey': () => d.ai.testKey(),
    'ai:getTargetState': ({ target }) => d.ai.targetState(active(), target),
    'ai:ask': (input) => d.ai.ask(active(), input),
    'ai:cancel': ({ requestId }) => d.ai.cancel(active(), requestId),
    'ai:generateQuestion': ({ questionId, retry }) =>
      d.aiStudy.generate(active(), questionId, retry),
    'ai:confirmQuestion': (input) => d.aiStudy.confirm(active(), input),
    'ai:listQuestions': () => d.aiStudy.list(active()),
    'ai:getQuestion': ({ id }) => d.aiStudy.get(active(), id),
    'ai:recordAttempt': (input) => d.aiStudy.recordAttempt(active(), input),
    'ai:gradeJava': (input) => d.aiStudy.gradeJava(active(), input),
    'ai:getQuestionSolution': ({ id, confirm }) => d.aiStudy.solution(active(), id, confirm),
    'ai:getAdvice': () => d.aiStudy.getAdvice(active()),
    'ai:createAdvice': () => d.aiStudy.createAdvice(active()),
    'backup:applyImport': ({ token, mode }) => {
      const id = d.backup.applyImport(token, mode)
      const profile = d.profiles.switchTo(id)
      // 古いバージョンのバックアップには XP の台帳がないので、記録から付け直す
      d.gamification.forget(id)
      d.gamification.backfill(profile)
      return changed(profile)
    }
  }
}
