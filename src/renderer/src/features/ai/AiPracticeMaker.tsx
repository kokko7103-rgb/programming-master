import { useQueryClient } from '@tanstack/react-query'
import { Loader2, WandSparkles } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { keys, useAiStatus } from '../../lib/queries'
import { runCode } from '../../runners'
import { useOnline } from './useOnline'
import type { AiPracticeCandidate } from '@shared/ai'

type Phase =
  { kind: 'idle' } | { kind: 'working'; message: string } | { kind: 'error'; message: string }

/**
 * 「似た問題を AI に作ってもらう」。作った問題は、学習者に見せる前に実際に実行して確かめる
 * （完成例が全テストに合格し、初期コードが少なくとも 1 つ落ちること）。だめなら 1 回だけ作り直す。
 */
export function AiPracticeMaker({ questionId }: { questionId: string }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const status = useAiStatus()
  const online = useOnline()
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const ready = status.data?.consented && status.data.hasKey
  const working = phase.kind === 'working'

  const make = async () => {
    try {
      let rejected: string | null = null
      for (const retry of [false, true]) {
        setPhase({
          kind: 'working',
          message: retry
            ? `作った問題が確かめで不合格だったため（${rejected}）、作り直しています…`
            : 'AI が問題を作っています…（30 秒ほどかかることがあります）'
        })
        let candidate = await api.generateAiQuestion(questionId, retry)
        if (candidate.check) {
          setPhase({ kind: 'working', message: '作った問題を実行して確かめています…' })
          candidate = await api.confirmAiQuestion({
            id: candidate.id,
            ...(await verify(candidate))
          })
        }
        if (candidate.status === 'ready') {
          void qc.invalidateQueries({ queryKey: keys.aiQuestions })
          void qc.invalidateQueries({ queryKey: keys.aiStatus })
          setPhase({ kind: 'idle' })
          void navigate(`/exercises/ai/${candidate.id}`)
          return
        }
        rejected = candidate.rejectedReason ?? '理由不明'
      }
      setPhase({
        kind: 'error',
        message: `うまく作れませんでした（${rejected}）。時間をおいて、もう一度試してください。`
      })
    } catch (e) {
      setPhase({ kind: 'error', message: e instanceof Error ? e.message : errorMessage(e) })
    }
  }

  return (
    <section className="rounded-xl border border-line p-4" aria-label="類似問題">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[180px] flex-1">
          <h2 className="font-bold text-text">似た問題で練習する</h2>
          <p className="text-[12.5px] text-muted">
            AI がこの問題に似た練習問題を作ります（XP は付きません）。
          </p>
        </div>
        <Button
          variant="secondary"
          className="h-9"
          disabled={!ready || !online || working}
          onClick={() => void make()}
        >
          {working ? (
            <Loader2 size={15} className="animate-spin" aria-hidden />
          ) : (
            <WandSparkles size={15} aria-hidden />
          )}
          似た問題を作る
        </Button>
      </div>
      {status.data && !ready && (
        <p className="mt-2 text-[12.5px] text-muted">
          使うには
          <Link to="/settings#ai" className="mx-1 font-bold text-accent underline">
            設定
          </Link>
          で AI 講師を有効にしてください。
        </p>
      )}
      {ready && !online && (
        <p className="mt-2 text-[12.5px] text-warning">
          インターネットに接続されていないため使えません。
        </p>
      )}
      {phase.kind === 'working' && (
        <p className="mt-2 text-[13px] text-muted" role="status">
          {phase.message}
        </p>
      )}
      {phase.kind === 'error' && (
        <p className="mt-2 text-[13px] text-danger" role="alert">
          {phase.message}
        </p>
      )}
    </section>
  )
}

/** Python の練習問題を、画面の Python（Pyodide）で実行して確かめる */
async function verify(
  c: AiPracticeCandidate
): Promise<{ solutionPassed: boolean; starterFailed: boolean }> {
  const check = c.check!
  const run = (content: string) =>
    runCode({
      language: 'python',
      files: [{ path: check.entry, content }],
      entry: check.entry,
      stdin: '',
      tests: check.tests
    })
  const solution = await run(check.solution)
  if (solution.status === 'unavailable' || solution.status === 'internal_error') {
    throw new Error(
      solution.notice ?? 'Python を準備できなかったため、問題を確かめられませんでした。'
    )
  }
  const allPassed = (r: Awaited<ReturnType<typeof run>>) =>
    (r.tests ?? []).length === check.tests.length && (r.tests ?? []).every((t) => t.passed)
  const starter = await run(check.starter)
  return { solutionPassed: allPassed(solution), starterFailed: !allPassed(starter) }
}
