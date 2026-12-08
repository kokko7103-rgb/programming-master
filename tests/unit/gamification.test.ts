import { describe, expect, it } from 'vitest'
import { GamificationRepository } from '../../src/main/db/repositories/gamification-repository'
import { levelInfo, questionXp, xpForLevel, XP_RULES } from '../../src/shared/gamification'
import { computeBestStreak } from '../../src/shared/learning-date'
import { JAVA_LESSON, PY_LESSONS, Q1, Q2, setupPhase3 } from './phase3-fixture'

/** ミッションの XP を除いた合計（ミッションは学習の副産物として達成されるため、別に確かめる） */
const totalXp = (s: ReturnType<typeof setupPhase3>) =>
  Number(
    s.db
      .prepare(
        "SELECT COALESCE(SUM(amount), 0) AS t FROM xp_events WHERE user_id = ? AND source_type != 'mission'"
      )
      .get(s.user.id)?.t ?? 0
  )
const missionXp = (s: ReturnType<typeof setupPhase3>) =>
  new GamificationRepository(s.db).totalXp(s.user.id) - totalXp(s)

describe('レベルの曲線', () => {
  it('必要 XP は緩やかに増える', () => {
    expect(xpForLevel(1)).toBe(0)
    expect(xpForLevel(2)).toBe(50)
    expect(xpForLevel(3)).toBe(125)
    expect(xpForLevel(5)).toBe(350)
    expect(xpForLevel(10)).toBe(1350)
  })

  it('累計 XP からレベルと次のレベルまでを求める', () => {
    expect(levelInfo(0)).toEqual({ level: 1, totalXp: 0, xpIntoLevel: 0, xpForNext: 50 })
    expect(levelInfo(49).level).toBe(1)
    expect(levelInfo(50)).toEqual({ level: 2, totalXp: 50, xpIntoLevel: 0, xpForNext: 75 })
    expect(levelInfo(130)).toEqual({ level: 3, totalXp: 130, xpIntoLevel: 5, xpForNext: 100 })
  })

  it('答えを見てから正解した問題の XP は少ない', () => {
    expect(questionXp(1, false)).toBe(5)
    expect(questionXp(2, false)).toBe(10)
    expect(questionXp(3, false)).toBe(20)
    expect(questionXp(3, true)).toBe(XP_RULES.questionSolvedAfterAnswer)
  })
})

describe('XP の二重付与がない', () => {
  it('レッスンの完了は、取り消して付け直しても 1 回だけ', () => {
    const s = setupPhase3()
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    expect(totalXp(s)).toBe(XP_RULES.lessonCompleted)
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, false)
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    expect(totalXp(s)).toBe(XP_RULES.lessonCompleted)
  })

  it('同じ問題に何度正解しても、XP は初回だけ', () => {
    const s = setupPhase3()
    s.answer(Q2, true)
    s.answer(Q2, true)
    s.answer(Q2, true)
    expect(totalXp(s)).toBe(10)
  })

  it('2 回間違えて正解・答えが出た後の正解は少なくする', () => {
    const s = setupPhase3()
    s.answer(Q2, false)
    s.answer(Q2, false)
    s.answer(Q2, true)
    expect(totalXp(s)).toBe(XP_RULES.questionSolvedAfterAnswer)
  })

  it('解答例を確認して見てから正解しても少なくする', () => {
    const s = setupPhase3()
    s.exercises.solution(s.user, Q2.id, true)
    s.answer(Q2, true)
    expect(totalXp(s)).toBe(XP_RULES.questionSolvedAfterAnswer)
  })

  it('復習の正解は、同じ問題につき 1 日 1 回だけ', () => {
    const s = setupPhase3()
    s.answer(Q1, true) // 初回正解 +5
    s.answer(Q1, false) // 復習に入る（今日が予定日）
    s.answer(Q1, true) // 復習で正解 +2（段が上がる）
    expect(totalXp(s)).toBe(5 + XP_RULES.reviewCorrect)
    s.answer(Q1, false)
    s.answer(Q1, true) // 同じ日の 2 回目は付与しない
    expect(totalXp(s)).toBe(5 + XP_RULES.reviewCorrect)
  })

  it('初めて正解した提出では、復習の XP を重ねて付けない', () => {
    const s = setupPhase3()
    s.answer(Q1, false)
    s.answer(Q1, true)
    expect(totalXp(s)).toBe(5)
  })

  it('台帳には同じ出どころを 2 回記録できない（一意制約）', () => {
    const s = setupPhase3()
    const repo = new GamificationRepository(s.db)
    const e = {
      userId: s.user.id,
      sourceType: 'lesson' as const,
      sourceId: 'x',
      amount: 10,
      createdAt: '2026-12-07T00:00:00.000Z',
      localDate: '2026-12-07'
    }
    expect(repo.addXp(e)).toBe(true)
    expect(repo.addXp(e)).toBe(false)
    expect(() =>
      s.db
        .prepare(
          "INSERT INTO xp_events (user_id, source_type, source_id, amount, created_at, local_date) VALUES (?, 'lesson', 'x', 10, '', '')"
        )
        .run(s.user.id)
    ).toThrow()
  })

  it('Phase 2 までの記録には、最初に一度だけ XP を付ける（通知しない）', () => {
    const s = setupPhase3(undefined, { gamification: false })
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    s.answer(Q2, true)
    expect(totalXp(s)).toBe(0)
    s.gamification.backfill(s.user)
    expect(totalXp(s)).toBe(10 + 10)
    s.gamification.backfill(s.user)
    expect(totalXp(s)).toBe(20)
    expect(s.gamification.takeRewards(s.user).filter((r) => r.kind === 'xp')).toEqual([])
  })
})

describe('通知', () => {
  it('XP・レベルアップ・実績を一度だけ通知する', () => {
    const s = setupPhase3()
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    const first = s.gamification.takeRewards(s.user)
    expect(first).toContainEqual({ kind: 'xp', amount: 10, reason: 'レッスン「L-a」を完了' })
    expect(first.some((r) => r.kind === 'achievement' && r.id === 'first-lesson')).toBe(true)
    expect(s.gamification.takeRewards(s.user)).toEqual([])

    // 40 XP 追加でレベル 2（50 XP）
    s.answer(Q2, true) // +10
    s.progress.setCompleted(s.user, PY_LESSONS[1]!, true) // +10
    s.submitCode(true) // +20
    const rewards = s.gamification.takeRewards(s.user)
    expect(rewards).toContainEqual({ kind: 'level', level: 2 })
    expect(rewards.some((r) => r.kind === 'achievement' && r.id === 'level-2')).toBe(true)
  })
})

describe('デイリーミッション', () => {
  it('毎日 3 つ。学習目標のミッションは必ず入り、目標は設定の分数', () => {
    const s = setupPhase3(undefined, { dailyGoalMinutes: 20 })
    const { missions } = s.gamification.status(s.user)
    expect(missions).toHaveLength(3)
    expect(missions[0]).toMatchObject({ id: 'study-goal', title: '20 分学習する', target: 20 })
    // 同じ日は何度開いても同じ
    expect(s.gamification.status(s.user).missions.map((m) => m.id)).toEqual(
      missions.map((m) => m.id)
    )
  })

  it('復習する問題がない日は、復習のミッションを出さない。ある日は優先して出す', () => {
    const s = setupPhase3()
    expect(s.gamification.status(s.user).missions.some((m) => m.id === 'review')).toBe(false)

    const t = setupPhase3(new Date(2026, 11, 7, 10))
    t.answer(Q1, false) // 復習に入る（この時点で今日のミッションは決まる）
    t.at(new Date(2026, 11, 8, 10))
    const next = t.gamification.status(t.user).missions
    expect(next[1]).toMatchObject({ id: 'review', target: 1 }) // 残りが 1 問なので目標も 1
  })

  it('残りの数に合わせて目標を減らす', () => {
    const s = setupPhase3()
    const m = s.gamification.status(s.user).missions.find((x) => x.id === 'new')
    if (m) expect(m.target).toBe(3) // 問題は 3 問しかない
  })

  it('達成すると XP を 1 回だけ付け、通知する', () => {
    const s = setupPhase3(undefined, { dailyGoalMinutes: 5 })
    s.gamification.status(s.user)
    s.gamification.takeRewards(s.user)
    for (let i = 0; i < 3; i++) {
      s.at(new Date(2026, 11, 7, 10, i * 3))
      s.study(120)
      s.gamification.evaluate(s.user)
    }
    const goal = s.gamification.status(s.user).missions.find((m) => m.id === 'study-goal')!
    expect(goal).toMatchObject({ progress: 5, completed: true })
    const rewards = s.gamification.takeRewards(s.user)
    expect(rewards).toContainEqual({ kind: 'mission', title: '5 分学習する', xp: 15 })
    s.gamification.evaluate(s.user)
    expect(missionXp(s)).toBe(15)
  })

  it('すべて達成した日は実績の条件に数える', () => {
    const s = setupPhase3(undefined, { dailyGoalMinutes: 5 })
    const missions = s.gamification.status(s.user).missions
    // どのミッションが選ばれても達成できるよう、ひととおり学習する
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    s.answer(Q1, true)
    s.answer(Q2, true)
    s.submitCode(true)
    for (let i = 0; i < 3; i++) {
      s.at(new Date(2026, 11, 7, 10, i * 3))
      s.study(120)
    }
    s.gamification.evaluate(s.user)
    const after = s.gamification.status(s.user)
    expect(after.missions.every((m) => m.completed)).toBe(true)
    expect(after.missions.map((m) => m.id)).toEqual(missions.map((m) => m.id))
    expect(after.achievements.find((a) => a.id === 'mission-day')!.unlockedAt).not.toBeNull()
  })
})

describe('日付の境界', () => {
  it('切り替え時刻（午前 4 時）より前はまだ前日のミッション', () => {
    const s = setupPhase3(new Date(2026, 11, 7, 23, 0))
    expect(s.gamification.status(s.user).today).toBe('2026-12-07')
    s.at(new Date(2026, 11, 8, 3, 59))
    expect(s.gamification.status(s.user).today).toBe('2026-12-07')
    s.at(new Date(2026, 11, 8, 4, 0))
    expect(s.gamification.status(s.user).today).toBe('2026-12-08')
  })

  it('深夜の XP は前日の学習として記録する', () => {
    const s = setupPhase3(new Date(2026, 11, 8, 1, 30))
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    const row = s.db.prepare('SELECT local_date FROM xp_events').get()
    expect(row?.local_date).toBe('2026-12-07')
  })

  it('深夜をまたいでも連続日数が途切れない（実績の判定）', () => {
    const s = setupPhase3(new Date(2026, 11, 7, 22, 0))
    s.study(120) // 12/7
    s.at(new Date(2026, 11, 9, 2, 0)) // 12/9 の 2 時 → 学習日は 12/8
    s.study(120)
    s.gamification.evaluate(s.user)
    const st = s.gamification.status(s.user)
    expect(st.achievements.find((a) => a.id === 'streak-2')!.unlockedAt).not.toBeNull()
  })

  it('最長の連続日数', () => {
    expect(computeBestStreak([])).toBe(0)
    expect(computeBestStreak(['2026-12-01', '2026-12-02', '2026-12-04'])).toBe(2)
    expect(computeBestStreak(['2026-02-28', '2026-03-01', '2026-03-02', '2026-03-05'])).toBe(3)
  })
})

describe('実績', () => {
  it('条件を満たすと獲得し、進み具合を返す', () => {
    const s = setupPhase3()
    let st = s.gamification.status(s.user)
    const unit = () => st.achievements.find((a) => a.id === 'unit')!
    expect(unit()).toMatchObject({ unlockedAt: null, progress: { current: 0, target: 5 } })

    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    s.answer(Q1, true)
    st = s.gamification.status(s.user)
    expect(unit().progress).toEqual({ current: 2, target: 5 })
    expect(st.achievements.find((a) => a.id === 'first-try')!.unlockedAt).not.toBeNull()

    s.progress.setCompleted(s.user, PY_LESSONS[1]!, true)
    s.answer(Q2, true)
    s.submitCode(true)
    st = s.gamification.status(s.user)
    expect(unit().unlockedAt).not.toBeNull()
    expect(unit().progress).toEqual({ current: 5, target: 5 })
    expect(st.achievements.find((a) => a.id === 'first-code')!.unlockedAt).not.toBeNull()
  })

  it('レベルの修了：そのレベルのすべてのレッスンと問題を終えると獲得する', () => {
    const s = setupPhase3()
    const level = () => s.gamification.status(s.user).achievements.find((a) => a.id === 'level')!
    expect(level()).toMatchObject({ unlockedAt: null, progress: { current: 0, target: 5 } })
    for (const id of PY_LESSONS) s.progress.setCompleted(s.user, id, true)
    s.answer(Q1, true)
    s.answer(Q2, true)
    expect(level()).toMatchObject({ unlockedAt: null, progress: { current: 4, target: 5 } })
    s.submitCode(true)
    expect(level().unlockedAt).not.toBeNull()
    // 教材のないレベルは獲得できない
    expect(
      s.gamification.status(s.user).achievements.find((a) => a.id === 'empty-level')
    ).toMatchObject({ unlockedAt: null, progress: { current: 0, target: 1 } })
  })

  it('教材のないユニットの修了は獲得できない', () => {
    const s = setupPhase3()
    const st = s.gamification.status(s.user)
    expect(st.achievements.find((a) => a.id === 'empty-unit')).toMatchObject({
      unlockedAt: null,
      progress: { current: 0, target: 1 }
    })
  })

  it('言語ごとの条件', () => {
    const s = setupPhase3()
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    let st = s.gamification.status(s.user)
    expect(st.achievements.find((a) => a.id === 'java-lesson')!.unlockedAt).toBeNull()
    expect(st.achievements.find((a) => a.id === 'langs-2')!.progress.current).toBe(1)
    s.progress.setCompleted(s.user, JAVA_LESSON, true)
    st = s.gamification.status(s.user)
    expect(st.achievements.find((a) => a.id === 'java-lesson')!.unlockedAt).not.toBeNull()
    expect(st.achievements.find((a) => a.id === 'langs-2')!.unlockedAt).not.toBeNull()
  })

  it('一度獲得した実績は、条件を満たさなくなっても消えない', () => {
    const s = setupPhase3()
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, false)
    const st = s.gamification.status(s.user)
    expect(st.achievements.find((a) => a.id === 'first-lesson')!.unlockedAt).not.toBeNull()
  })

  it('1 回目で正解しても、その前に解答例を見ていたら「一発合格」に数えない', () => {
    const s = setupPhase3()
    s.exercises.solution(s.user, Q1.id, true)
    s.answer(Q1, true)
    const st = s.gamification.status(s.user)
    expect(st.achievements.find((a) => a.id === 'first-try')!.unlockedAt).toBeNull()
  })
})
