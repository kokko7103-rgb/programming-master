import {
  Award,
  BookOpen,
  ChartColumn,
  Hammer,
  House,
  ListChecks,
  Settings,
  SquareTerminal,
  type LucideIcon
} from 'lucide-react'
import { NavLink } from 'react-router'
import { cx } from '../components/ui'
import { useActivitySummary, useGamification } from '../lib/queries'
import { FEATURES, type FeatureKey } from '@shared/feature-flags'
import { formatDuration } from '@shared/learning-date'
import type { UserProfile } from '@shared/types'

const NAV: { to: string; label: string; icon: LucideIcon; feature?: FeatureKey; end?: boolean }[] =
  [
    { to: '/', label: 'ホーム', icon: House, end: true },
    { to: '/courses', label: '学習コース', icon: BookOpen },
    { to: '/exercises', label: '問題演習', icon: ListChecks, feature: 'exercises' },
    { to: '/playground', label: 'コードを試す', icon: SquareTerminal, feature: 'codeEditor' },
    { to: '/projects', label: 'プロジェクト', icon: Hammer, feature: 'projects' },
    { to: '/progress', label: '学習進捗', icon: ChartColumn, feature: 'progressAnalytics' },
    { to: '/achievements', label: '実績・バッジ', icon: Award, feature: 'achievements' },
    { to: '/settings', label: '設定', icon: Settings }
  ]

export function Sidebar({ profile }: { profile: UserProfile }) {
  const activity = useActivitySummary()
  const gamification = useGamification()
  const todayMin = Math.floor((activity.data?.todayActiveSeconds ?? 0) / 60)
  const goal = profile.settings.dailyGoalMinutes

  return (
    <aside className="flex h-full w-[232px] shrink-0 flex-col border-r border-line bg-sidebar">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
          <rect width="26" height="26" rx="7" fill="var(--accent)" />
          <path
            d="M9.5 8 5.5 13l4 5M16.5 8l4 5-4 5"
            fill="none"
            stroke="var(--accent-ink)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="font-mono text-[15px] font-bold tracking-[0.04em] text-text">
          CODE QUEST
        </span>
      </div>

      <nav aria-label="メインメニュー" className="flex-1 space-y-0.5 px-3 py-2">
        {NAV.map(({ to, label, icon: Icon, feature, end }) => {
          const planned = feature ? !FEATURES[feature].available : false
          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cx(
                  'flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] transition',
                  isActive
                    ? 'bg-accent-soft font-bold text-accent'
                    : 'text-body hover:bg-raised hover:text-text'
                )
              }
            >
              <Icon size={18} aria-hidden />
              <span className="flex-1">{label}</span>
              {planned && <span className="text-[11px] text-faint">準備中</span>}
            </NavLink>
          )
        })}
      </nav>

      <div className="border-t border-line p-4">
        <div className="flex items-center gap-3">
          <span
            className="grid size-9 shrink-0 place-items-center rounded-full bg-raised font-bold text-text"
            aria-hidden
          >
            {profile.username.slice(0, 1)}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[14px] font-bold text-text">{profile.username}</span>
              {gamification.data && (
                <span
                  className="shrink-0 rounded-md bg-accent-soft px-1.5 text-[11.5px] font-bold text-accent tabular-nums"
                  data-testid="sidebar-level"
                >
                  Lv {gamification.data.level.level}
                </span>
              )}
            </div>
            <div className="text-[12.5px] text-muted tabular-nums">
              今日 {formatDuration(activity.data?.todayActiveSeconds ?? 0)} / {goal} 分
            </div>
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
          <div
            className="h-full rounded-full bg-success transition-[width]"
            style={{ width: `${Math.min(100, (todayMin / goal) * 100)}%` }}
          />
        </div>
      </div>
    </aside>
  )
}
