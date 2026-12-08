/**
 * 選択式・穴埋め・並び替えの採点（副作用のない純粋関数）。docs/design.md §7-5
 * コードの問題はランナーでテストを実行して採点する（runner-types.ts）。
 */
import type {
  ChoiceAnswer,
  ChoiceQuestionContent,
  FillAnswer,
  FillQuestionContent,
  OrderAnswer,
  OrderQuestionContent
} from './types'

export interface GradeResult {
  correct: boolean
  /** 0〜1 */
  score: number
  feedback: string[]
  blankResults?: boolean[]
}

export function gradeChoice(q: ChoiceQuestionContent, answer: ChoiceAnswer): GradeResult {
  const selected = new Set(answer.selected.filter((i) => i >= 0 && i < q.choices.length))
  const correctSet = new Set(q.choices.flatMap((c, i) => (c.correct ? [i] : [])))
  const correct = selected.size === correctSet.size && [...selected].every((i) => correctSet.has(i))
  const feedback = correct
    ? []
    : [...selected]
        .filter((i) => !correctSet.has(i))
        .map((i) => q.choices[i]!.feedbackHtml)
        .filter((f): f is string => !!f)
  if (
    !correct &&
    q.multiple &&
    [...selected].every((i) => correctSet.has(i)) &&
    selected.size > 0
  ) {
    feedback.push('選んだものは合っていますが、正しい選択肢がほかにもあります。')
  }
  const hits = [...selected].filter((i) => correctSet.has(i)).length
  const misses = selected.size - hits
  return {
    correct,
    score: correct ? 1 : Math.max(0, (hits - misses) / correctSet.size),
    feedback
  }
}

const FULL_WIDTH = /[（）｛｝［］：；，．＝＋－＊／”’“‘＜＞　！？＃％＆｜]/

/** 穴埋めの比較用の正規化：前後の空白を除き、連続する空白を 1 つにする */
export function normalizeBlank(value: string, ignoreQuoteStyle: boolean): string {
  let v = value.trim().replace(/\s+/g, ' ')
  if (ignoreQuoteStyle) v = v.replace(/'/g, '"')
  return v
}

export function gradeFill(q: FillQuestionContent, answer: FillAnswer): GradeResult {
  const blankResults = q.blanks.map((b, i) => {
    const v = normalizeBlank(answer.values[i] ?? '', q.ignoreQuoteStyle)
    return b.answers.some((a) => normalizeBlank(a, q.ignoreQuoteStyle) === v)
  })
  const correct = blankResults.every(Boolean)
  const feedback: string[] = []
  if (!correct && answer.values.some((v) => FULL_WIDTH.test(v))) {
    feedback.push('全角の記号が混ざっています。コードの記号は半角で入力しましょう。')
  }
  if (!correct && answer.values.some((v, i) => blankResults[i] === false && v.trim() === '')) {
    feedback.push('空欄のままの所があります。')
  }
  return {
    correct,
    score: blankResults.filter(Boolean).length / q.blanks.length,
    feedback,
    blankResults
  }
}

export function gradeOrder(q: OrderQuestionContent, answer: OrderAnswer): GradeResult {
  const correct =
    answer.lines.length === q.lines.length && answer.lines.every((l, i) => l === q.lines[i])
  const inPlace = q.lines.filter((l, i) => answer.lines[i] === l).length
  return {
    correct,
    score: inPlace / q.lines.length,
    feedback: correct ? [] : [`${q.lines.length} 行のうち ${inPlace} 行が正しい位置にあります。`]
  }
}
