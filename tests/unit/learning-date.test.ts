import { describe, expect, it } from 'vitest'
import {
  addDays,
  computeStreak,
  formatDuration,
  learningDate
} from '../../src/shared/learning-date'

describe('learningDate', () => {
  it('切り替え時刻より前は前日として扱う', () => {
    expect(learningDate(new Date(2026, 11, 7, 3, 59), 4)).toBe('2026-12-06')
    expect(learningDate(new Date(2026, 11, 7, 4, 0), 4)).toBe('2026-12-07')
  })

  it('切り替え時刻 0 時なら暦どおり', () => {
    expect(learningDate(new Date(2026, 11, 7, 0, 0), 0)).toBe('2026-12-07')
  })

  it('月・年をまたぐ', () => {
    expect(learningDate(new Date(2027, 0, 1, 1, 0), 4)).toBe('2026-12-31')
  })
})

describe('addDays', () => {
  it('月末・うるう年をまたぐ', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('computeStreak', () => {
  it('今日を含めて連続日数を数える', () => {
    expect(computeStreak(['2026-12-05', '2026-12-06', '2026-12-07'], '2026-12-07')).toBe(3)
  })

  it('今日まだ学習していなくても、昨日までの記録は途切れない', () => {
    expect(computeStreak(['2026-12-05', '2026-12-06'], '2026-12-07')).toBe(2)
  })

  it('2 日以上空くと 0', () => {
    expect(computeStreak(['2026-12-04', '2026-12-05'], '2026-12-07')).toBe(0)
  })

  it('途中の空白で止まる', () => {
    expect(
      computeStreak(['2026-12-03', '2026-12-05', '2026-12-06', '2026-12-07'], '2026-12-07')
    ).toBe(3)
  })
})

describe('formatDuration', () => {
  it('分と時間で表す', () => {
    expect(formatDuration(0)).toBe('0 分')
    expect(formatDuration(59)).toBe('0 分')
    expect(formatDuration(12 * 60)).toBe('12 分')
    expect(formatDuration(3600)).toBe('1 時間')
    expect(formatDuration(3900)).toBe('1 時間 5 分')
  })
})
