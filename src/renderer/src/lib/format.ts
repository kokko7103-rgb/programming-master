import type { Language } from '@shared/types'

export const LANGUAGE_META: Record<
  Language,
  { label: string; mark: string; color: string; soft: string }
> = {
  python: {
    label: 'Python',
    mark: 'Py',
    color: 'var(--python)',
    soft: 'color-mix(in srgb, var(--python) 16%, transparent)'
  },
  java: {
    label: 'Java',
    mark: 'J',
    color: 'var(--java)',
    soft: 'color-mix(in srgb, var(--java) 16%, transparent)'
  },
  css: {
    label: 'CSS',
    mark: 'CSS',
    color: 'var(--css)',
    soft: 'color-mix(in srgb, var(--css) 16%, transparent)'
  }
}

/** ISO 時刻 → 「今日 14:05」「昨日」「12月3日」 */
export function formatRelative(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000)
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  if (days === 0) return `今日 ${hm}`
  if (days === 1) return `昨日 ${hm}`
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

export function formatToday(now = new Date()): string {
  const w = '日月火水木金土'[now.getDay()]
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日（${w}）`
}

/** 'YYYY-MM-DD'（学習日）→ Date（その日の 0 時） */
export function parseLocalDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return new Date(y, m - 1, d)
}

/** 'YYYY-MM-DD' → 「12月8日（火）」 */
export function formatMonthDay(date: string, withWeekday = true): string {
  const d = parseLocalDate(date)
  const base = `${d.getMonth() + 1}月${d.getDate()}日`
  return withWeekday ? `${base}（${'日月火水木金土'[d.getDay()]}）` : base
}

/** ISO 時刻 → 「14:05」 */
export function formatTime(iso: string): string {
  const d = new Date(iso)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 正答率などの割合。記録がなければ「—」 */
export function formatPercent(value: number | null): string {
  return value === null ? '—' : `${value}%`
}
