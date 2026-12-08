import { ArrowDown, ArrowUp, Check, GripVertical, RotateCcw, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, cx } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { ResultBanner } from './ResultBanner'
import type { ExerciseState } from './useExerciseState'
import type { QuestionAnswer, QuestionView } from '@shared/types'

type ViewOf<T extends QuestionView['type']> = Extract<QuestionView, { type: T }>

/** 選択式・穴埋め・並び替えの共通部分（採点ボタン・結果） */
function AnswerShell({
  question,
  state,
  answer,
  ready,
  children,
  onReset
}: {
  question: QuestionView
  state: ExerciseState
  answer: () => QuestionAnswer
  ready: boolean
  children: ReactNode
  onReset?: () => void
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setSubmitting(true)
    setError(null)
    try {
      state.accept(await api.submitAnswer({ questionId: question.id, answer: answer() }))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void submit()} disabled={!ready || submitting}>
          <Check size={17} aria-hidden /> 採点する
        </Button>
        {onReset && (
          <Button variant="ghost" onClick={onReset}>
            <RotateCcw size={15} aria-hidden /> 最初の状態に戻す
          </Button>
        )}
        {!ready && <span className="text-[13px] text-muted">答えを選んでから採点しましょう</span>}
      </div>
      {error && (
        <p role="alert" className="text-[13.5px] text-danger">
          {error}
        </p>
      )}
      {state.outcome && <ResultBanner outcome={state.outcome} />}
    </div>
  )
}

// ---------- 選択式 ----------

export function ChoiceForm({
  question,
  state
}: {
  question: ViewOf<'choice'>
  state: ExerciseState
}) {
  const [selected, setSelected] = useState<number[]>([])
  const correct = state.reveal?.choice?.correct
  const toggle = (i: number) => {
    state.clearOutcome()
    setSelected((s) =>
      question.multiple ? (s.includes(i) ? s.filter((x) => x !== i) : [...s, i].sort()) : [i]
    )
  }
  return (
    <AnswerShell
      question={question}
      state={state}
      answer={() => ({ type: 'choice', selected })}
      ready={selected.length > 0}
    >
      <fieldset>
        <legend className="mb-2 text-[13.5px] font-bold text-muted">
          {question.multiple
            ? '正しいものをすべて選んでください（複数選択）'
            : '正しいものを 1 つ選んでください'}
        </legend>
        <div className="space-y-2">
          {question.choices.map((c, i) => {
            const isSelected = selected.includes(i)
            const isCorrect = correct?.includes(i)
            return (
              <label
                key={i}
                className={cx(
                  'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition',
                  isSelected
                    ? 'border-accent bg-accent-soft'
                    : 'border-line bg-card hover:border-line-strong',
                  correct && isCorrect && 'ring-2 ring-success/60'
                )}
              >
                <input
                  type={question.multiple ? 'checkbox' : 'radio'}
                  name="choice"
                  checked={isSelected}
                  onChange={() => toggle(i)}
                  className="mt-1 accent-[var(--accent)]"
                />
                <span
                  className="lesson-prose min-w-0 flex-1 text-[15px]"
                  dangerouslySetInnerHTML={{ __html: c.html }}
                />
                {correct && isCorrect && (
                  <span className="shrink-0 text-[12px] font-bold text-success">正解</span>
                )}
              </label>
            )
          })}
        </div>
      </fieldset>
    </AnswerShell>
  )
}

// ---------- 穴埋め ----------

export function FillForm({ question, state }: { question: ViewOf<'fill'>; state: ExerciseState }) {
  const [values, setValues] = useState<string[]>(() => question.blankWidths.map(() => ''))
  const results = state.outcome?.blankResults
  const answers = state.reveal?.fill?.answers
  return (
    <AnswerShell
      question={question}
      state={state}
      answer={() => ({ type: 'fill', values })}
      ready={values.some((v) => v.trim() !== '')}
    >
      <div>
        <p className="mb-2 text-[13.5px] font-bold text-muted">空欄に入るコードを書いてください</p>
        <pre className="overflow-x-auto rounded-xl border border-line bg-code-bg p-4 font-mono text-[14.5px] leading-[2.1] text-text">
          {question.segments.map((seg, i) =>
            typeof seg === 'string' ? (
              <span key={i}>{seg}</span>
            ) : (
              <span key={i} className="inline-flex flex-col align-baseline">
                <input
                  value={values[seg.blank]}
                  onChange={(e) => {
                    state.clearOutcome()
                    setValues(values.map((v, j) => (j === seg.blank ? e.target.value : v)))
                  }}
                  aria-label={`空欄 ${seg.blank + 1}`}
                  spellCheck={false}
                  autoComplete="off"
                  className={cx(
                    'mx-0.5 rounded-md border-b-2 bg-raised px-1.5 font-mono text-[14.5px] text-text outline-none focus:border-accent',
                    results?.[seg.blank] === true && 'border-success',
                    results?.[seg.blank] === false && 'border-danger',
                    !results && 'border-line-strong'
                  )}
                  style={{ width: `${Math.max(3, question.blankWidths[seg.blank]! + 2)}ch` }}
                />
              </span>
            )
          )}
        </pre>
        {answers && (
          <p className="mt-2 text-[13.5px] text-body">
            正解：
            {answers.map((a, i) => (
              <code key={i} className="mx-1 rounded bg-raised px-1.5 py-0.5 font-mono">
                {i + 1}. {a[0]}
              </code>
            ))}
          </p>
        )}
      </div>
    </AnswerShell>
  )
}

// ---------- 並び替え ----------

export function OrderForm({
  question,
  state
}: {
  question: ViewOf<'order'>
  state: ExerciseState
}) {
  // 同じ文字の行（"}" など）があっても区別できるよう、番号を付けて持つ
  const initial = () => question.lines.map((text, id) => ({ id, text }))
  const [lines, setLines] = useState(initial)
  const [dragging, setDragging] = useState<number | null>(null)
  const correctLines = state.reveal?.order?.lines

  const move = (from: number, to: number) => {
    if (to < 0 || to >= lines.length || from === to) return
    state.clearOutcome()
    const next = [...lines]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item!)
    setLines(next)
  }

  return (
    <AnswerShell
      question={question}
      state={state}
      answer={() => ({ type: 'order', lines: lines.map((l) => l.text) })}
      ready
      onReset={() => {
        state.clearOutcome()
        setLines(initial())
      }}
    >
      <div>
        <p className="mb-2 text-[13.5px] font-bold text-muted">
          正しく動く順番に並べ替えてください（ドラッグするか、矢印のボタンで移動できます）
        </p>
        <ol className="space-y-1.5" aria-label="並べ替えるコード">
          {lines.map((line, i) => {
            const ok = correctLines ? correctLines[i] === line.text : undefined
            return (
              <li
                key={line.id}
                draggable
                onDragStart={() => setDragging(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragging !== null) move(dragging, i)
                  setDragging(null)
                }}
                onDragEnd={() => setDragging(null)}
                className={cx(
                  'flex items-center gap-2 rounded-lg border bg-card py-1.5 pr-1.5 pl-2',
                  dragging === i ? 'border-accent opacity-60' : 'border-line',
                  ok === false && 'border-danger/60'
                )}
              >
                <GripVertical size={16} className="shrink-0 cursor-grab text-faint" aria-hidden />
                <span className="w-5 shrink-0 text-right text-[12px] text-faint tabular-nums">
                  {i + 1}
                </span>
                <code className="min-w-0 flex-1 overflow-x-auto font-mono text-[14px] whitespace-pre text-text">
                  {line.text}
                </code>
                {ok === false && (
                  <X size={15} className="text-danger" aria-label="位置が違います" />
                )}
                <button
                  type="button"
                  onClick={() => move(i, i - 1)}
                  disabled={i === 0}
                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised disabled:opacity-30"
                  aria-label={`${i + 1} 行目を上へ`}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => move(i, i + 1)}
                  disabled={i === lines.length - 1}
                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-raised disabled:opacity-30"
                  aria-label={`${i + 1} 行目を下へ`}
                >
                  <ArrowDown size={15} />
                </button>
              </li>
            )
          })}
        </ol>
        {correctLines && (
          <div className="mt-3">
            <p className="mb-1 text-[13px] font-bold text-muted">正しい順番</p>
            <pre className="overflow-x-auto rounded-lg border border-line bg-code-bg p-3 font-mono text-[13.5px] text-text">
              {correctLines.join('\n')}
            </pre>
          </div>
        )}
      </div>
    </AnswerShell>
  )
}
