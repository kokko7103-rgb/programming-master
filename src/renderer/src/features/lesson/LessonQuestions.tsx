import { Card } from '../../components/ui'
import { useExerciseOverview } from '../../lib/queries'
import { QuestionRow } from '../exercises/ExercisesPage'
import { CODE_QUESTION_TYPES, type LessonDetail, type QuestionSummary } from '@shared/types'

/** レッスンに関連する問題（理解度チェック：選択・穴埋め・並び替え／実践問題：コードを書く問題） */
export function LessonQuestions({ lesson }: { lesson: LessonDetail }) {
  const overview = useExerciseOverview()
  const statuses = overview.data?.statuses ?? {}
  const check = lesson.questions.filter((q) => !CODE_QUESTION_TYPES.includes(q.type))
  const practice = lesson.questions.filter((q) => CODE_QUESTION_TYPES.includes(q.type))

  return (
    <>
      <QuestionSection
        id="check"
        title="理解度チェック"
        description="選択式・穴埋め・並び替えの問題で、読んだ内容を確かめましょう。"
        questions={check}
        statuses={statuses}
      />
      <QuestionSection
        id="practice"
        title="実践問題"
        description="実際にコードを書いて、テストケースで採点します。"
        questions={practice}
        statuses={statuses}
      />
    </>
  )
}

function QuestionSection({
  id,
  title,
  description,
  questions,
  statuses
}: {
  id: string
  title: string
  description: string
  questions: QuestionSummary[]
  statuses: Record<string, 'not_attempted' | 'attempted' | 'solved'>
}) {
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="mb-1 scroll-mt-6 text-[20px] font-bold text-text">
        {title}
      </h2>
      <p className="mb-3 text-[14px] text-muted">{description}</p>
      {questions.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong p-4 text-[14px] text-muted">
          このレッスンの{title}の問題はまだありません。
        </p>
      ) : (
        <Card className="p-2">
          <ul className="divide-y divide-line">
            {questions.map((q) => (
              <QuestionRow key={q.id} q={q} status={statuses[q.id] ?? 'not_attempted'} />
            ))}
          </ul>
        </Card>
      )}
    </section>
  )
}
