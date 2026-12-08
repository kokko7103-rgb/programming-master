/** 画面側の、表示に関わる計算（DOM を使わない部分） */
import { describe, expect, it } from 'vitest'
import { niceTicks } from '../../../src/renderer/src/components/charts'
import { toToasts } from '../../../src/renderer/src/lib/rewards'

describe('報酬の通知', () => {
  it('1 回で受け取った XP は 1 つの通知にまとめ、ほかは 1 件ずつにする', () => {
    const toasts = toToasts([
      { kind: 'xp', amount: 10, reason: 'レッスン完了' },
      { kind: 'xp', amount: 5, reason: '問題に正解' },
      { kind: 'level', level: 2 },
      { kind: 'mission', title: 'レッスンを 1 つ完了する', xp: 15 },
      {
        kind: 'achievement',
        id: 'first-lesson',
        title: 'はじめの一歩',
        description: 'd',
        icon: 'footprints'
      }
    ])
    expect(toasts.map((t) => t.kind)).toEqual(['xp', 'level', 'mission', 'achievement'])
    expect(toasts[0]).toMatchObject({ amount: 15, reasons: ['レッスン完了', '問題に正解'] })
    expect(new Set(toasts.map((t) => t.key)).size).toBe(4)
  })

  it('XP がなければ XP の通知は出さない', () => {
    expect(toToasts([{ kind: 'level', level: 3 }]).map((t) => t.kind)).toEqual(['level'])
    expect(toToasts([])).toEqual([])
  })
})

describe('グラフの目盛り', () => {
  it('きりのよい間隔で、最大値を含むところまで刻む', () => {
    expect(niceTicks(64)).toEqual([0, 20, 40, 60, 80])
    expect(niceTicks(30)).toEqual([0, 10, 20, 30])
    expect(niceTicks(0)).toEqual([0, 1])
    expect(niceTicks(150)).toEqual([0, 60, 120, 180])
    expect(niceTicks(3)).toEqual([0, 1, 2, 3])
  })
})
