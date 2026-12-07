import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import type { IpcInput } from '@shared/ipc-contract'

export const keys = {
  appInfo: ['appInfo'] as const,
  catalog: ['catalog'] as const,
  lesson: (id: string) => ['lesson', id] as const,
  activeProfile: ['profile', 'active'] as const,
  profiles: ['profiles'] as const,
  overview: ['overview'] as const,
  activity: ['activity'] as const,
  lessonProgress: (id: string) => ['lessonProgress', id] as const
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

/** プロフィールが変わったら、ユーザーごとのデータをすべて取り直す */
function useResetUserData() {
  const qc = useQueryClient()
  return () =>
    qc.invalidateQueries({
      predicate: (q) => !['catalog', 'lesson', 'appInfo'].includes(String(q.queryKey[0]))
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
    }
  })
}
