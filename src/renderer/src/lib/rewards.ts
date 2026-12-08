import { useSyncExternalStore } from 'react'
import { api } from './api'
import type { AchievementIcon, RewardEvent } from '@shared/types'

/**
 * 報酬（XP・レベルアップ・実績・ミッション達成）の通知。
 * main が貯めておいた報酬を、学習の記録が増えたあと（採点・レッスン完了・学習時間の送信）に受け取って表示する。
 * 1 回で受け取った XP はまとめて 1 つの通知にする。
 */
export type RewardToast =
  | { key: number; kind: 'xp'; amount: number; reasons: string[] }
  | { key: number; kind: 'level'; level: number }
  | { key: number; kind: 'achievement'; title: string; description: string; icon: AchievementIcon }
  | { key: number; kind: 'mission'; title: string; xp: number }

const MAX_TOASTS = 5
let toasts: RewardToast[] = []
let nextKey = 1
const listeners = new Set<() => void>()
const changeListeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

/** 報酬の通知に変える（XP はまとめる） */
export function toToasts(events: RewardEvent[]): RewardToast[] {
  const out: RewardToast[] = []
  const xp = events.filter((e) => e.kind === 'xp')
  if (xp.length > 0) {
    out.push({
      key: nextKey++,
      kind: 'xp',
      amount: xp.reduce((s, e) => s + e.amount, 0),
      reasons: xp.map((e) => e.reason)
    })
  }
  for (const e of events) {
    if (e.kind === 'level') out.push({ key: nextKey++, kind: 'level', level: e.level })
    if (e.kind === 'mission')
      out.push({ key: nextKey++, kind: 'mission', title: e.title, xp: e.xp })
    if (e.kind === 'achievement') {
      out.push({
        key: nextKey++,
        kind: 'achievement',
        title: e.title,
        description: e.description,
        icon: e.icon
      })
    }
  }
  return out
}

let chain: Promise<void> = Promise.resolve()

/** main に貯まった報酬を受け取って通知する。同時に呼ばれても順番に処理する */
export function pullRewards(): Promise<void> {
  chain = chain.then(async () => {
    try {
      const events = await api.takeRewards()
      if (events.length === 0) return
      toasts = [...toasts, ...toToasts(events)].slice(-MAX_TOASTS)
      emit()
      for (const l of changeListeners) l()
    } catch (e) {
      // 通知が出ないだけで、XP などは記録されている
      console.warn('報酬の通知を受け取れませんでした', e)
    }
  })
  return chain
}

export function dismissToast(key: number): void {
  toasts = toasts.filter((t) => t.key !== key)
  emit()
}

/** 報酬を受け取ったときに呼ぶ処理を登録する（XP やレベルの表示を取り直すため） */
export function onRewards(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}

export function useRewardToasts(): RewardToast[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => toasts
  )
}
