/**
 * 経験値（XP）とレベルの規則（docs/design.md §7-7）。数値はこのファイルで調整する。
 *
 * 方針：XP は「理解したこと」にだけ付与し、同じ問題を繰り返して稼げないようにする。
 *  - 同じ出どころ（レッスン・問題・復習・ミッション）には 1 回しか付与しない（DB の一意制約で保証）
 *  - 答え（解答例・正解）を見てから正解した問題は、少しだけにする
 */
import type { MissionTemplate } from './types'

export const XP_RULES = {
  /** レッスンを初めて完了した（完了を取り消して付け直しても、もう一度は付与しない） */
  lessonCompleted: 10,
  /** 問題に初めて正解した（難易度 1〜3 ごと） */
  questionFirstSolve: { 1: 5, 2: 10, 3: 20 } as Record<number, number>,
  /** 答えを見てから初めて正解した */
  questionSolvedAfterAnswer: 2,
  /** 復習の予定日以降に正解した（同じ問題は 1 日 1 回まで） */
  reviewCorrect: 2,
  /** デイリーミッションを達成した */
  missionCompleted: 15,
  /** 教材のプロジェクトを完成させた（Phase 4。やり直して完成させても、もう一度は付与しない） */
  projectCompleted: 100,
  /** 完成例を見てから完成させた */
  projectCompletedAfterSolution: 20
} as const

/** プロジェクトを完成させたときの XP */
export function projectXp(solutionViewedBefore: boolean): number {
  return solutionViewedBefore ? XP_RULES.projectCompletedAfterSolution : XP_RULES.projectCompleted
}

/** 問題に初めて正解したときの XP */
export function questionXp(difficulty: number, answerShownBefore: boolean): number {
  if (answerShownBefore) return XP_RULES.questionSolvedAfterAnswer
  return XP_RULES.questionFirstSolve[difficulty] ?? XP_RULES.questionFirstSolve[1]!
}

/**
 * レベルの曲線。レベル L から L+1 に上がるのに必要な XP は base + step × (L − 1)。
 * 例（base 50・step 25）：Lv2 まで 50、Lv3 まで 125、Lv5 まで 350、Lv10 まで 1350
 */
export const LEVEL_CURVE = { base: 50, step: 25, maxLevel: 99 } as const

/** レベル L に到達するのに必要な累計 XP */
export function xpForLevel(level: number): number {
  const n = Math.max(0, Math.min(level, LEVEL_CURVE.maxLevel) - 1)
  return n * LEVEL_CURVE.base + (LEVEL_CURVE.step * n * (n - 1)) / 2
}

export interface LevelInfo {
  level: number
  totalXp: number
  /** 今のレベルになってから得た XP */
  xpIntoLevel: number
  /** 次のレベルまでに必要な XP（今のレベルの区間の長さ）。最大レベルなら 0 */
  xpForNext: number
}

export function levelInfo(totalXp: number): LevelInfo {
  const xp = Math.max(0, Math.floor(totalXp))
  let level = 1
  while (level < LEVEL_CURVE.maxLevel && xpForLevel(level + 1) <= xp) level++
  const floor = xpForLevel(level)
  const next = level < LEVEL_CURVE.maxLevel ? xpForLevel(level + 1) - floor : 0
  return { level, totalXp: xp, xpIntoLevel: xp - floor, xpForNext: next }
}

/** ミッションの表示文（{target} を数に置き換える） */
export function missionTitle(template: Pick<MissionTemplate, 'title'>, target: number): string {
  return template.title.replaceAll('{target}', String(target))
}

/** 苦手分野・得意分野の判定（docs/design.md §7-7）。画面の説明にも使う */
export const WEAK_RULES = {
  minAttempts: 2,
  weakBelowPercent: 60,
  goodFromPercent: 80,
  recentDays: 14,
  recentWrongAtLeast: 3,
  maxWeak: 3
} as const
