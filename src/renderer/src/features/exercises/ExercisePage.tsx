import { lazy, Suspense, useEffect } from 'react'
import { useParams } from 'react-router'
import { NotFoundPage } from '../../app/NotFoundPage'
import { Page } from '../../app/Page'
import { ErrorState, LoadingState } from '../../components/ui'
import { useStudyLanguage } from '../../lib/activity'
import { ApiError, errorMessage } from '../../lib/api'
import { useInvalidateAfterSubmit, useQuestion, useQuestionProgress } from '../../lib/queries'
import { useAiSource } from '../ai/ai-source'
import { AiPanel } from '../ai/AiPanel'
import { AiPracticeMaker } from '../ai/AiPracticeMaker'
import { ChoiceForm, FillForm, OrderForm } from './AnswerForms'
import { QuestionNav, QuestionPanel } from './QuestionPanel'
import { useExerciseState } from './useExerciseState'
import type { QuestionView } from '@shared/types'

// コードエディタ（Monaco）は大きいので、コードを書く問題を開いたときに読み込む
const CodeWorkspace = lazy(() =>
  import('./CodeWorkspace').then((m) => ({ default: m.CodeWorkspace }))
)

export function ExercisePage() {
  const { questionId = '' } = useParams()
  const question = useQuestion(questionId)

  if (question.isPending) return <LoadingState />
  if (question.isError) {
    if (
      question.error instanceof ApiError &&
      (question.error.code === 'NOT_FOUND' || question.error.code === 'INVALID_INPUT')
    ) {
      return <NotFoundPage />
    }
    return (
      <Page>
        <ErrorState
          message={errorMessage(question.error)}
          onRetry={() => void question.refetch()}
        />
      </Page>
    )
  }
  // 問題が変わったら状態（選んだ答え・結果）をすべて作り直す
  return <Exercise key={question.data.id} question={question.data} />
}

function Exercise({ question }: { question: QuestionView }) {
  const progress = useQuestionProgress(question.id)
  const state = useExerciseState(question.id)
  const aiSource = useAiSource()
  const invalidate = useInvalidateAfterSubmit()
  useStudyLanguage(question.language)

  useEffect(() => {
    document.getElementById('main')?.scrollTo({ top: 0 })
  }, [question.id])

  if (question.type === 'code' || question.type === 'fix' || question.type === 'practical') {
    return (
      <div className="grid h-full min-h-0 grid-cols-[minmax(340px,38%)_minmax(0,1fr)]">
        <aside className="min-h-0 overflow-y-auto border-r border-line" aria-label="問題">
          <QuestionPanel question={question} progress={progress.data} state={state} compact />
          <div className="space-y-4 px-5 pb-5">
            <AiPanel
              target={{ type: 'question', questionId: question.id }}
              source={aiSource}
              onSolutionViewed={() => invalidate(question.id)}
            />
            {question.language !== 'css' && <AiPracticeMaker questionId={question.id} />}
            <QuestionNav question={question} />
          </div>
        </aside>
        <Suspense fallback={<LoadingState label="エディタを準備しています…" />}>
          <CodeWorkspace question={question} state={state} aiSource={aiSource} />
        </Suspense>
      </div>
    )
  }

  return (
    <Page>
      <div className="mx-auto max-w-[780px] space-y-6">
        <QuestionPanel question={question} progress={progress.data} state={state}>
          {question.type === 'choice' && <ChoiceForm question={question} state={state} />}
          {question.type === 'fill' && <FillForm question={question} state={state} />}
          {question.type === 'order' && <OrderForm question={question} state={state} />}
        </QuestionPanel>
      </div>
    </Page>
  )
}
