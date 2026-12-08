import { useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, Sparkles, TrendingUp, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AchievementIcon } from '../components/achievement-icon'
import { invalidateLearningStats } from '../lib/queries'
import {
  dismissToast,
  onRewards,
  pullRewards,
  useRewardToasts,
  type RewardToast
} from '../lib/rewards'

/** 表示しておく時間（ミリ秒）。大きな出来事ほど長く出す */
const DURATION: Record<RewardToast['kind'], number> = {
  xp: 4000,
  mission: 6000,
  level: 8000,
  achievement: 8000
}

/** 画面の右下に出す、報酬の通知 */
export function RewardToasts() {
  const toasts = useRewardToasts()
  const qc = useQueryClient()

  // 起動時に、前回の終了までに貯まった報酬を受け取る。受け取ったら XP などの表示を取り直す
  useEffect(() => {
    const off = onRewards(() => invalidateLearningStats(qc))
    void pullRewards()
    return off
  }, [qc])

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed right-5 bottom-5 z-50 flex w-[320px] flex-col gap-2"
    >
      {toasts.map((t) => (
        <Toast key={t.key} toast={t} />
      ))}
    </div>
  )
}

function Toast({ toast }: { toast: RewardToast }) {
  useEffect(() => {
    const timer = window.setTimeout(() => dismissToast(toast.key), DURATION[toast.kind])
    return () => window.clearTimeout(timer)
  }, [toast.key, toast.kind])

  let icon: ReactNode
  let title: ReactNode
  let body: ReactNode = null
  switch (toast.kind) {
    case 'xp':
      icon = <Sparkles size={18} aria-hidden />
      title = <span className="tabular-nums">+{toast.amount} XP</span>
      body = toast.reasons.length === 1 ? toast.reasons[0] : `${toast.reasons.length} 件の学習`
      break
    case 'level':
      icon = <TrendingUp size={18} aria-hidden />
      title = <span className="tabular-nums">レベル {toast.level} になりました</span>
      body = 'この調子で続けましょう。'
      break
    case 'mission':
      icon = <CalendarCheck size={18} aria-hidden />
      title = 'ミッション達成'
      body = (
        <>
          {toast.title}
          <span className="ml-1 text-faint tabular-nums">+{toast.xp} XP</span>
        </>
      )
      break
    case 'achievement':
      icon = <AchievementIcon name={toast.icon} size={18} />
      title = `実績「${toast.title}」を獲得`
      body = toast.description
      break
  }

  return (
    <div
      data-testid="reward-toast"
      className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line-strong bg-card p-3.5 shadow-[0_8px_24px_rgb(0_0_0_/_0.25)]"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-bold text-text">{title}</div>
        {body && <div className="mt-0.5 text-[12.5px] leading-snug text-muted">{body}</div>}
        {toast.kind === 'achievement' && (
          <Link
            to="/achievements"
            className="mt-1 inline-block text-[12.5px] text-accent hover:underline"
          >
            実績を見る
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(toast.key)}
        aria-label="通知を閉じる"
        className="rounded-md p-0.5 text-faint hover:bg-raised hover:text-text"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  )
}
