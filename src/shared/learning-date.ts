/**
 * 学習日の計算。日付はすべてローカル時刻で扱い、toISOString（UTC）は使わない。
 * dayStartHour より前の時刻は前日の学習として数える（深夜の学習で連続日数が途切れないように）。
 */

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Date → "YYYY-MM-DD"（ローカル） */
export function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 学習日（dayStartHour を考慮したローカル日付） */
export function learningDate(now: Date, dayStartHour: number): string {
  const shifted = new Date(now.getTime())
  shifted.setHours(shifted.getHours() - dayStartHour)
  return formatLocalDate(shifted)
}

/** "YYYY-MM-DD" に日数を足す（ローカル日付として計算。夏時間でもずれない） */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  const dt = new Date(y, m - 1, d + days, 12) // 正午にして夏時間の切り替えを避ける
  return formatLocalDate(dt)
}

/**
 * 連続学習日数。今日学習していれば今日から、まだなら昨日から遡って数える
 * （今日まだ学習していないだけで連続記録を 0 にしない）。
 */
export function computeStreak(studiedDates: Iterable<string>, today: string): number {
  const set = new Set(studiedDates)
  let cursor = set.has(today) ? today : addDays(today, -1)
  let streak = 0
  while (set.has(cursor)) {
    streak++
    cursor = addDays(cursor, -1)
  }
  return streak
}

/** これまでで最も長い連続学習日数 */
export function computeBestStreak(studiedDates: Iterable<string>): number {
  const sorted = [...new Set(studiedDates)].sort()
  let best = 0
  let run = 0
  let prev: string | null = null
  for (const d of sorted) {
    run = prev !== null && addDays(prev, 1) === d ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  return best
}

/** 秒 → 「1 時間 5 分」「12 分」「0 分」 */
export function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} 分`
  return m === 0 ? `${h} 時間` : `${h} 時間 ${m} 分`
}
