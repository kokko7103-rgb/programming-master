import { useCallback, useState } from 'react'
import { api } from '../../lib/api'
import { useInvalidateAfterSubmit } from '../../lib/queries'
import type { QuestionReveal, SubmissionOutcome } from '@shared/types'

/** 1 問分の採点結果と、表示中の解答例 */
export function useExerciseState(questionId: string) {
  const [outcome, setOutcome] = useState<SubmissionOutcome | null>(null)
  const [reveal, setReveal] = useState<QuestionReveal | null>(null)
  const invalidate = useInvalidateAfterSubmit()

  const accept = useCallback(
    (o: SubmissionOutcome) => {
      setOutcome(o)
      if (o.reveal) setReveal(o.reveal)
      invalidate(questionId)
    },
    [invalidate, questionId]
  )

  const showSolution = useCallback(
    async (confirm: boolean) => {
      const r = await api.getSolution(questionId, confirm)
      setReveal(r)
      invalidate(questionId)
      return r
    },
    [invalidate, questionId]
  )

  return { outcome, reveal, accept, showSolution, clearOutcome: () => setOutcome(null) }
}

export type ExerciseState = ReturnType<typeof useExerciseState>
