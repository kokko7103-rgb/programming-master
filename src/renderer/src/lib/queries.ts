import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api } from './api'
import { pullRewards } from './rewards'
import type { AiStatus } from '@shared/ai'
import type { IpcInput } from '@shared/ipc-contract'

export const keys = {
  appInfo: ['appInfo'] as const,
  catalog: ['catalog'] as const,
  lesson: (id: string) => ['lesson', id] as const,
  activeProfile: ['profile', 'active'] as const,
  profiles: ['profiles'] as const,
  overview: ['overview'] as const,
  activity: ['activity'] as const,
  lessonProgress: (id: string) => ['lessonProgress', id] as const,
  // Phase 3
  gamification: ['gamification'] as const,
  progressReport: ['progressReport'] as const,
  history: ['history'] as const,
  // Phase 5
  aiStatus: ['aiStatus'] as const,
  aiTarget: (key: string) => ['aiTarget', key] as const,
  aiQuestions: ['aiQuestions'] as const,
  aiQuestion: (id: string) => ['aiQuestion', id] as const,
  aiAdvice: ['aiAdvice'] as const
}

// 教材は実行中に変わらないので、取得し直さない
export const useCatalog = () =>
  useQuery({ queryKey: keys.catalog, queryFn: api.getCatalog, staleTime: Infinity })
export const useLesson = (id: string) =>
  useQuery({ queryKey: keys.lesson(id), queryFn: () => api.getLesson(id), staleTime: Infinity })
export const useAppInfo = () =>
  useQuery({ queryKey: keys.appInfo, queryFn: api.getAppInfo, staleTime: Infinity })

export const useActiveProfile = () =>
  useQuery({ queryKey: keys.activeProfile, queryFn: api.getActiveProfile })
export const useProfiles = () => useQuery({ queryKey: keys.profiles, queryFn: api.listProfiles })
export const useOverview = () => useQuery({ queryKey: keys.overview, queryFn: api.getOverview })
export const useActivitySummary = () =>
  useQuery({ queryKey: keys.activity, queryFn: api.getActivitySummary })
export const useLessonProgress = (id: string) =>
  useQuery({ queryKey: keys.lessonProgress(id), queryFn: () => api.getLessonProgress(id) })

export const useGamification = () =>
  useQuery({ queryKey: keys.gamification, queryFn: api.getGamificationStatus })
export const useProgressReport = () =>
  useQuery({ queryKey: keys.progressReport, queryFn: api.getProgressReport })
export const useHistory = () => useQuery({ queryKey: keys.history, queryFn: api.getHistory })

/** 学習の記録が増えたときに取り直す、学習管理（Phase 3）のデータ */
export function invalidateLearningStats(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: keys.gamification })
  void qc.invalidateQueries({ queryKey: keys.progressReport })
  void qc.invalidateQueries({ queryKey: keys.history })
}

/** プロフィールが変わったら、ユーザーごとのデータをすべて取り直す */
function useResetUserData() {
  const qc = useQueryClient()
  return () =>
    qc.invalidateQueries({
      predicate: (q) =>
        !['catalog', 'lesson', 'appInfo', 'question', 'javaStatus'].includes(String(q.queryKey[0]))
    })
}

export function useCreateProfile() {
  const reset = useResetUserData()
  return useMutation({
    mutationFn: (input: IpcInput<'profiles:create'>) => api.createProfile(input),
    onSuccess: reset
  })
}

export function useSwitchProfile() {
  const reset = useResetUserData()
  return useMutation({ mutationFn: (id: string) => api.switchProfile(id), onSuccess: reset })
}

export function useUpdateProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: IpcInput<'profiles:update'>) => api.updateProfile(input),
    onSuccess: (profile) => {
      qc.setQueryData(keys.activeProfile, profile)
      void qc.invalidateQueries({ queryKey: keys.profiles })
      void qc.invalidateQueries({ queryKey: keys.activity }) // 日付の切り替え時刻が変わると集計も変わる
    }
  })
}

export function useMarkLessonViewed() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.markLessonViewed(id),
    onSuccess: (record) => {
      qc.setQueryData(keys.lessonProgress(record.lessonId), record)
      void qc.invalidateQueries({ queryKey: keys.overview })
    }
  })
}

export function useSetLessonCompleted() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, completed }: { id: string; completed: boolean }) =>
      api.setLessonCompleted(id, completed),
    onSuccess: (record) => {
      qc.setQueryData(keys.lessonProgress(record.lessonId), record)
      void qc.invalidateQueries({ queryKey: keys.overview })
      void qc.invalidateQueries({ queryKey: keys.activity })
      invalidateLearningStats(qc)
      void pullRewards()
    }
  })
}

// ---- 問題・演習（Phase 2） ----

export const exerciseKeys = {
  question: (id: string) => ['question', id] as const,
  questionProgress: (id: string) => ['questionProgress', id] as const,
  exerciseOverview: ['exerciseOverview'] as const,
  reviewQueue: ['reviewQueue'] as const,
  draft: (target: string) => ['draft', target] as const,
  javaStatus: ['javaStatus'] as const
}

export const useQuestion = (id: string) =>
  useQuery({
    queryKey: exerciseKeys.question(id),
    queryFn: () => api.getQuestion(id),
    staleTime: Infinity
  })
export const useQuestionProgress = (id: string) =>
  useQuery({
    queryKey: exerciseKeys.questionProgress(id),
    queryFn: () => api.getQuestionProgress(id)
  })
export const useExerciseOverview = () =>
  useQuery({ queryKey: exerciseKeys.exerciseOverview, queryFn: api.getExerciseOverview })
export const useReviewQueue = () =>
  useQuery({ queryKey: exerciseKeys.reviewQueue, queryFn: api.getReviewQueue })
export const useJavaStatus = (enabled = true) =>
  useQuery({
    queryKey: exerciseKeys.javaStatus,
    queryFn: api.getJavaStatus,
    staleTime: Infinity,
    enabled
  })

/** 採点のあとに取り直すデータ */
export function useInvalidateAfterSubmit() {
  const qc = useQueryClient()
  return (questionId: string) => {
    void qc.invalidateQueries({ queryKey: exerciseKeys.questionProgress(questionId) })
    void qc.invalidateQueries({ queryKey: exerciseKeys.exerciseOverview })
    void qc.invalidateQueries({ queryKey: exerciseKeys.reviewQueue })
    void qc.invalidateQueries({ queryKey: keys.overview })
    void qc.invalidateQueries({ queryKey: keys.activity })
    invalidateLearningStats(qc)
    void pullRewards()
  }
}

// ---- データのバックアップ（Phase 3） ----

export function useExportBackup() {
  return useMutation({ mutationFn: api.exportBackup })
}

export function usePickImport() {
  return useMutation({ mutationFn: api.pickImport })
}

/** 読み込んだプロフィールに切り替わるので、ユーザーごとのデータをすべて取り直す */
export function useApplyImport() {
  const reset = useResetUserData()
  return useMutation({
    mutationFn: (input: IpcInput<'backup:applyImport'>) => api.applyImport(input),
    onSuccess: reset
  })
}

// ---- プロジェクト制作（Phase 4） ----

export const projectKeys = {
  overview: ['projects'] as const,
  guided: (projectId: string) => ['project', 'guided', projectId] as const,
  mine: (userProjectId: string) => ['project', 'mine', userProjectId] as const
}

export const useProjectsOverview = () =>
  useQuery({ queryKey: projectKeys.overview, queryFn: api.getProjectsOverview })
export const useGuidedProject = (projectId: string) =>
  useQuery({
    queryKey: projectKeys.guided(projectId),
    queryFn: () => api.getGuidedProject(projectId),
    // 編集中のファイルは画面側で持つので、裏で取り直して上書きしない
    staleTime: Infinity,
    refetchOnWindowFocus: false
  })
export const useUserProject = (userProjectId: string) =>
  useQuery({
    queryKey: projectKeys.mine(userProjectId),
    queryFn: () => api.getUserProject(userProjectId),
    staleTime: Infinity,
    refetchOnWindowFocus: false
  })

// ---------- AI 講師（Phase 5） ----------

export const useAiStatus = () => useQuery({ queryKey: keys.aiStatus, queryFn: api.getAiStatus })

/** AI の設定を変える操作（結果は新しい AiStatus） */
export function useAiSetting<T>(fn: (input: T) => Promise<AiStatus>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (status) => {
      qc.setQueryData(keys.aiStatus, status)
      void qc.invalidateQueries({ queryKey: ['aiTarget'] })
    }
  })
}

export const useAiQuestions = () =>
  useQuery({ queryKey: keys.aiQuestions, queryFn: api.listAiQuestions })
export const useAiQuestion = (id: string) =>
  useQuery({ queryKey: keys.aiQuestion(id), queryFn: () => api.getAiQuestion(id) })
export const useAiAdvice = () => useQuery({ queryKey: keys.aiAdvice, queryFn: api.getAiAdvice })
