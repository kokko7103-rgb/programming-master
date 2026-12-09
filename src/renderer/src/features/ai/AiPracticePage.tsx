import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Check,
  CircleCheck,
  Eye,
  Lightbulb,
  Play,
  RotateCcw,
  Sparkles,
  Square
} from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router'
import { NotFoundPage } from '../../app/NotFoundPage'
import { Page } from '../../app/Page'
import { CodeEditor } from '../../components/editor/CodeEditor'
import { Button, cx, ErrorState, LanguageMark, LoadingState, Tag } from '../../components/ui'
import { OutputPanel } from '../../components/workbench/OutputPanel'
import { SaveIndicator } from '../../components/workbench/SaveIndicator'
import { TestResultList } from '../../components/workbench/TestResultList'
import { useWorkspace } from '../../components/workbench/useWorkspace'
import { useStudyLanguage } from '../../lib/activity'
import { api, ApiError, errorMessage } from '../../lib/api'
import { keys, useActiveProfile, useAiQuestion, useJavaStatus } from '../../lib/queries'
import { useCodeRun, usePythonRunnerState } from '../../runners'
import { Markdown } from './Markdown'
import type { AiPracticeSolution, AiPracticeView } from '@shared/ai'
import type { RunResult } from '@shared/runner-types'

/** AI が作った練習問題を解く画面（XP は付かない） */
export function AiPracticePage() {
  const { id = '' } = useParams()
  const query = useAiQuestion(id)
  if (query.isPending) return <LoadingState />
  if (query.isError) {
    if (
      query.error instanceof ApiError &&
      (query.error.code === 'NOT_FOUND' || query.error.code === 'INVALID_INPUT')
    ) {
      return <NotFoundPage />
    }
    return (
      <Page>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Page>
    )
  }
  return <Practice key={query.data.id} view={query.data} />
}

type Tab = 'cases' | 'tests' | 'output'

function Practice({ view }: { view: AiPracticeView }) {
  const qc = useQueryClient()
  const profile = useActiveProfile()
  const fontSize = profile.data?.settings.editorFontSize ?? 15
  const language = view.language
  const ws = useWorkspace(`ai.${view.id}`, [
    { path: view.entry, content: view.lastCode ?? view.starter }
  ])
  const runner = useCodeRun(language)
  usePythonRunnerState(language === 'python')
  const javaStatus = useJavaStatus(language === 'java')
  const javaUnavailable = language === 'java' && javaStatus.data && !javaStatus.data.available
  const [tab, setTab] = useState<Tab>('cases')
  const [stdin, setStdin] = useState('')
  const [tests, setTests] = useState<RunResult['tests']>(undefined)
  const [passed, setPassed] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hints, setHints] = useState(0)
  const [solution, setSolution] = useState<AiPracticeSolution | null>(null)
  useStudyLanguage(language)

  const accept = useCallback(
    (next: AiPracticeView) => {
      qc.setQueryData(keys.aiQuestion(next.id), next)
      void qc.invalidateQueries({ queryKey: keys.aiQuestions })
    },
    [qc]
  )

  const files = ws.files
  const { run, track } = runner
  const busy = runner.running

  const execute = useCallback(() => {
    if (!files || busy || javaUnavailable) return
    setTab('output')
    void run({ language, files, entry: view.entry, stdin })
  }, [files, busy, javaUnavailable, run, language, view.entry, stdin])

  const grade = useCallback(async () => {
    if (!files || busy || javaUnavailable) return
    setTab('tests')
    setError(null)
    setPassed(null)
    try {
      if (language === 'java') {
        const r = await track(async () => {
          const { result, view: next } = await api.gradeAiJava(view.id, files)
          accept(next)
          return result
        })
        setTests(r.tests)
        setPassed(!!r.tests?.length && r.tests.every((t) => t.passed))
        return
      }
      const r = await run({ language, files, entry: view.entry, stdin: '', tests: view.tests })
      setTests(r.tests)
      if (r.status === 'unavailable' || r.status === 'internal_error') {
        setError(r.notice ?? '実行環境を準備できなかったため、採点しませんでした。')
        return
      }
      const ok = (r.tests ?? []).length === view.tests.length && r.tests!.every((t) => t.passed)
      setPassed(ok)
      accept(await api.recordAiAttempt({ id: view.id, files, passed: ok }))
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [files, busy, javaUnavailable, language, track, view, accept, run])

  const openSolution = async () => {
    let confirm = false
    if (!view.canViewSolution) {
      confirm = window.confirm(
        'まだ 2 回採点していません。自分で考える時間が学習になります。それでも解答例を見ますか？'
      )
      if (!confirm) return
    }
    try {
      setSolution(await api.getAiQuestionSolution(view.id, confirm))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const publicCases = view.tests.filter((t) => !t.hidden)

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(340px,38%)_minmax(0,1fr)]">
      <aside
        className="min-h-0 space-y-5 overflow-y-auto border-r border-line p-5"
        aria-label="問題"
      >
        <Link
          to="/exercises"
          className="inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-text"
        >
          <ArrowLeft size={13} aria-hidden /> 問題演習
        </Link>
        <header>
          <div className="flex flex-wrap items-center gap-2">
            <LanguageMark language={language} size={22} />
            <Tag tone="accent">
              <Sparkles size={12} className="mr-1" aria-hidden />
              AI が作った練習問題
            </Tag>
            {view.solvedAt && (
              <span className="inline-flex items-center gap-1 text-[12.5px] font-bold text-success">
                <CircleCheck size={14} aria-hidden /> 正解済み
              </span>
            )}
          </div>
          <h1 className="mt-2 text-[22px] leading-snug font-bold text-text">{view.title}</h1>
          {view.sourceTitle && (
            <p className="mt-1 text-[12.5px] text-muted">
              元の問題：
              <Link to={`/exercises/${view.sourceQuestionId}`} className="underline">
                {view.sourceTitle}
              </Link>
            </p>
          )}
        </header>

        <Markdown text={view.promptMarkdown} className="lesson-prose ai-prose" />

        {view.hints.length > 0 && (
          <section aria-label="ヒント" className="space-y-2">
            {view.hints.slice(0, hints).map((h, i) => (
              <div key={i} className="rounded-lg border border-warning/30 bg-warning-soft p-3">
                <div className="mb-1 flex items-center gap-1.5 text-[13px] font-bold text-warning">
                  <Lightbulb size={14} aria-hidden /> ヒント {i + 1}
                </div>
                <Markdown text={h} className="lesson-prose ai-prose" />
              </div>
            ))}
            {hints < view.hints.length && (
              <Button variant="secondary" className="h-9" onClick={() => setHints(hints + 1)}>
                <Lightbulb size={15} aria-hidden />
                {hints === 0 ? 'ヒントを見る' : '次のヒントを見る'}
              </Button>
            )}
          </section>
        )}

        <section aria-label="解答例と解説">
          {solution ? (
            <div
              className="space-y-3 rounded-xl border border-line bg-card p-4"
              data-testid="ai-solution"
            >
              <h2 className="font-bold text-text">解答例</h2>
              <pre className="overflow-x-auto rounded-lg bg-code-bg p-3 font-mono text-[13px] text-text">
                {solution.solution}
              </pre>
              <h2 className="font-bold text-text">解説</h2>
              <Markdown text={solution.explanationMarkdown} className="lesson-prose ai-prose" />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="ghost" className="h-9 px-2.5" onClick={() => void openSolution()}>
                <Eye size={15} aria-hidden /> 解答例と解説を見る
              </Button>
              {!view.canViewSolution && (
                <span className="text-[12.5px] text-faint">2 回採点すると確認なしで見られます</span>
              )}
            </div>
          )}
        </section>

        <p className="text-[12px] text-faint">
          AI
          が作った問題です。完成例がテストに合格することは確かめてありますが、問題文に分かりにくいところがあるかもしれません。採点した回数は
          {view.attempts} 回です。
        </p>
      </aside>

      <div className="flex h-full min-h-0 flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-line py-1.5 pr-2 pl-4">
          <span className="font-mono text-[13px] text-muted">{view.entry}</span>
          <div className="ml-auto flex items-center gap-2">
            <SaveIndicator state={ws.saveState} />
            <Button
              variant="ghost"
              className="h-8 px-2.5"
              onClick={() => {
                if (window.confirm('最初のコードに戻しますか？書いたコードは消えます。')) ws.reset()
              }}
            >
              <RotateCcw size={15} aria-hidden /> リセット
            </Button>
            {busy ? (
              <Button variant="secondary" className="h-8" onClick={runner.stop}>
                <Square size={14} aria-hidden /> 停止
              </Button>
            ) : (
              <>
                <Button
                  variant="secondary"
                  className="h-8"
                  onClick={execute}
                  disabled={!!javaUnavailable}
                >
                  <Play size={15} aria-hidden /> 実行
                </Button>
                <Button className="h-8" onClick={() => void grade()} disabled={!!javaUnavailable}>
                  <Check size={16} aria-hidden /> 採点する
                </Button>
              </>
            )}
          </div>
        </div>
        {javaUnavailable && (
          <p
            role="alert"
            className="shrink-0 border-b border-line bg-warning-soft px-4 py-2 text-[13px] text-warning"
          >
            {javaStatus.data?.reason ?? 'Java を使えません。'}
          </p>
        )}
        {files ? (
          <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,3fr)_minmax(0,2fr)]">
            <CodeEditor
              scope={`ai-${view.id}`}
              files={files}
              activePath={view.entry}
              onChange={ws.update}
              diagnostics={runner.result?.diagnostics}
              fontSize={fontSize}
              onRun={execute}
              onGrade={() => void grade()}
              className="min-h-0"
            />
            <section className="flex min-h-0 flex-col border-t border-line" aria-label="結果">
              <div role="tablist" className="flex shrink-0 gap-1 border-b border-line px-2">
                {(
                  [
                    ['cases', 'テストケース'],
                    ['tests', '採点結果'],
                    ['output', '実行結果']
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={cx(
                      'h-9 border-b-2 px-3 text-[13px] font-bold',
                      tab === key
                        ? 'border-accent text-text'
                        : 'border-transparent text-muted hover:text-text'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                {tab === 'cases' && (
                  <ul className="space-y-2 p-3">
                    {publicCases.map((c) => (
                      <li key={c.id} className="rounded-lg border border-line p-2.5 text-[13.5px]">
                        <div className="font-bold text-text">{c.name}</div>
                        <div className="mt-1.5 grid gap-2 md:grid-cols-2">
                          {c.kind === 'output' ? (
                            <>
                              {c.stdin !== '' && <Block label="入力" value={c.stdin} />}
                              <Block label="期待する出力" value={c.expected} />
                            </>
                          ) : (
                            <>
                              <Block label="式" value={c.expr} />
                              <Block label="期待する値" value={c.expected} />
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                    <li className="text-[12.5px] text-muted">
                      ほかに隠しテストが{' '}
                      {view.language === 'java'
                        ? 'あります'
                        : `${view.tests.length - publicCases.length} 件あります`}
                      。
                    </li>
                  </ul>
                )}
                {tab === 'tests' && (
                  <div className="space-y-3 p-3">
                    {busy && (
                      <p className="text-[13.5px] text-muted" role="status">
                        採点しています…
                      </p>
                    )}
                    {error && (
                      <p role="alert" className="text-[13.5px] text-danger">
                        {error}
                      </p>
                    )}
                    {passed !== null && !busy && (
                      <p
                        role="status"
                        className={cx(
                          'rounded-lg px-3 py-2 text-[14px] font-bold',
                          passed ? 'bg-success-soft text-success' : 'bg-raised text-text'
                        )}
                      >
                        {passed
                          ? '正解です！すべてのテストに合格しました。'
                          : '不合格のテストがあります。'}
                      </p>
                    )}
                    {runner.result && !busy && runner.result.status !== 'ok' && !tests?.length && (
                      <OutputPanel
                        running={false}
                        live={{ stdout: '', stderr: '' }}
                        result={runner.result}
                        className="max-h-72 rounded-lg border border-line"
                      />
                    )}
                    {tests && !busy && <TestResultList tests={tests} />}
                    {!tests && !busy && !error && (
                      <p className="text-[13.5px] text-muted">
                        「採点する」を押すと、テストケースでコードを確かめます。
                      </p>
                    )}
                  </div>
                )}
                {tab === 'output' && (
                  <div className="flex h-full min-h-0 flex-col">
                    <label className="block shrink-0 border-b border-line px-3 py-2">
                      <span className="text-[12.5px] font-bold text-text">標準入力</span>
                      <textarea
                        value={stdin}
                        onChange={(e) => setStdin(e.target.value)}
                        rows={2}
                        spellCheck={false}
                        className="mt-1 block w-full resize-y rounded-md border border-line bg-code-bg px-2 py-1 font-mono text-[13px] text-text outline-none focus:border-accent"
                      />
                    </label>
                    <OutputPanel
                      running={runner.running}
                      live={runner.live}
                      result={runner.result}
                      placeholder="「実行」を押すと、ここに結果が表示されます（採点はされません）。"
                      className="min-h-0 flex-1"
                    />
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : (
          <LoadingState />
        )}
      </div>
    </div>
  )
}

function Block({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[12px] text-muted">{label}</div>
      <pre className="mt-0.5 overflow-x-auto rounded-md bg-code-bg px-2.5 py-1.5 font-mono text-[13px] whitespace-pre-wrap text-text">
        {value === '' ? '（なし）' : value}
      </pre>
    </div>
  )
}
