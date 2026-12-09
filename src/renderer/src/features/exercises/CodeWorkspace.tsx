import { Check, Copy, Play, RotateCcw, Square } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CodeEditor } from '../../components/editor/CodeEditor'
import { Button, cx, LoadingState } from '../../components/ui'
import { CssPreview } from '../../components/workbench/CssPreview'
import { FileTabs } from '../../components/workbench/FileTabs'
import { OutputPanel } from '../../components/workbench/OutputPanel'
import { SaveIndicator } from '../../components/workbench/SaveIndicator'
import { TestResultList } from '../../components/workbench/TestResultList'
import { useWorkspace } from '../../components/workbench/useWorkspace'
import { api } from '../../lib/api'
import { useActiveProfile, useJavaStatus } from '../../lib/queries'
import { useCodeRun, usePythonRunnerState } from '../../runners'
import type { AiSource } from '../ai/ai-source'
import { ResultBanner } from './ResultBanner'
import type { ExerciseState } from './useExerciseState'
import type { CodeFile, RunResult, TestCase } from '@shared/runner-types'
import type { QuestionView } from '@shared/types'

type CodeView = Extract<QuestionView, { type: 'code' | 'fix' | 'practical' }>
type BottomTab = 'output' | 'tests' | 'cases'

/** コード記述・エラー修正・実践課題のエディタと実行・採点 */
export function CodeWorkspace({
  question,
  state,
  aiSource
}: {
  question: CodeView
  state: ExerciseState
  /** AI 講師に今のコードと実行結果を渡す */
  aiSource?: AiSource
}) {
  const readonlyPaths = useMemo(
    () => question.files.filter((f) => f.readonly).map((f) => f.path),
    [question.files]
  )
  const initial = useMemo(
    () => question.files.map((f) => ({ path: f.path, content: f.starter })),
    [question.files]
  )
  const ws = useWorkspace(question.id, initial, { readonlyPaths })

  if (!ws.files) return <LoadingState />
  return (
    <Workspace
      question={question}
      state={state}
      ws={{ ...ws, files: ws.files }}
      readonlyPaths={readonlyPaths}
      aiSource={aiSource}
    />
  )
}

function Workspace({
  question,
  state,
  ws,
  readonlyPaths,
  aiSource
}: {
  question: CodeView
  state: ExerciseState
  ws: Omit<ReturnType<typeof useWorkspace>, 'files'> & { files: CodeFile[] }
  readonlyPaths: string[]
  aiSource?: AiSource
}) {
  const language = question.language
  const profile = useActiveProfile()
  const fontSize = profile.data?.settings.editorFontSize ?? 15
  const [active, setActive] = useState(question.entry)
  const [tab, setTab] = useState<BottomTab>('cases')
  const [stdin, setStdin] = useState('')
  const [lastTests, setLastTests] = useState<RunResult['tests']>(undefined)
  const [gradeError, setGradeError] = useState<string | null>(null)
  const runner = useCodeRun(language)
  usePythonRunnerState(language === 'python')
  const javaStatus = useJavaStatus(language === 'java')
  const isCss = language === 'css'
  const javaUnavailable = language === 'java' && javaStatus.data && !javaStatus.data.available
  const busy = runner.running
  const paths = useMemo(() => ws.files.map((f) => f.path), [ws.files])
  const publicCases = question.tests.filter((t) => !t.hidden)
  const usesStdin = question.tests.some((t) => t.kind === 'output' && t.stdin !== '')

  const { run, track } = runner
  const files = ws.files
  useEffect(() => aiSource?.setFiles(() => files), [aiSource, files])
  useEffect(() => aiSource?.setRun(runner.result), [aiSource, runner.result])
  const execute = useCallback(() => {
    if (busy || isCss || javaUnavailable) return
    setTab('output')
    void run({ language, files, entry: question.entry, stdin })
  }, [busy, isCss, javaUnavailable, run, language, files, question.entry, stdin])

  const grade = useCallback(async () => {
    if (busy || javaUnavailable) return
    setGradeError(null)
    state.clearOutcome()
    setTab('tests')
    const editable = files.filter((f) => !readonlyPaths.includes(f.path))
    if (language === 'java') {
      const r = await track(async () => {
        const { result, outcome } = await api.gradeJava(question.id, editable)
        state.accept(outcome)
        return result
      })
      setLastTests(r.tests)
      return
    }
    const r = await run({
      language,
      files,
      entry: question.entry,
      stdin: '',
      tests: question.tests
    })
    setLastTests(r.tests)
    if (r.status === 'unavailable' || r.status === 'internal_error') {
      // 実行環境の問題は、学習者の解答として記録しない
      setGradeError(r.notice ?? '実行環境を準備できなかったため、採点しませんでした。')
      setTab('output')
      return
    }
    try {
      state.accept(
        await api.submitCode({
          questionId: question.id,
          files: editable,
          result: {
            status: r.status,
            tests: (r.tests ?? []).map((t) => ({ id: t.id, passed: t.passed })),
            durationMs: Math.round(r.durationMs)
          }
        })
      )
    } catch (e) {
      setGradeError(e instanceof Error ? e.message : '採点結果を保存できませんでした。')
    }
  }, [busy, javaUnavailable, state, files, readonlyPaths, language, track, question, run])

  const solution = state.reveal?.code?.files

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line pr-2 pl-3">
        <FileTabs
          paths={paths}
          active={active}
          onSelect={setActive}
          readonlyPaths={readonlyPaths}
        />
        <div className="ml-auto flex items-center gap-2 py-1.5">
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
            <Button
              variant="secondary"
              className="h-8"
              onClick={runner.stop}
              disabled={language === 'css'}
            >
              <Square size={14} aria-hidden /> 停止
            </Button>
          ) : (
            <>
              {!isCss && (
                <Button
                  variant="secondary"
                  className="h-8"
                  onClick={execute}
                  disabled={!!javaUnavailable}
                  title="実行（Ctrl + Enter）"
                >
                  <Play size={15} aria-hidden /> 実行
                </Button>
              )}
              <Button
                className="h-8"
                onClick={() => void grade()}
                disabled={!!javaUnavailable}
                title="採点（Ctrl + Shift + Enter）"
              >
                <Check size={16} aria-hidden /> 採点する
              </Button>
            </>
          )}
        </div>
      </div>
      {ws.restored && (
        <p className="shrink-0 border-b border-line bg-raised px-4 py-1.5 text-[12.5px] text-muted">
          前回書いたコードを読み込みました。
        </p>
      )}
      {javaUnavailable && (
        <p
          role="alert"
          className="shrink-0 border-b border-line bg-warning-soft px-4 py-2 text-[13px] text-warning"
        >
          {javaStatus.data?.reason ?? 'Java を使えません。'}
        </p>
      )}

      <div
        className={cx(
          'grid min-h-0 flex-1',
          isCss
            ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'
            : 'grid-rows-[minmax(0,3fr)_minmax(0,2fr)]'
        )}
      >
        <CodeEditor
          scope={question.id}
          files={ws.files}
          activePath={active}
          onChange={ws.update}
          diagnostics={runner.result?.diagnostics}
          readOnlyPaths={readonlyPaths}
          fontSize={fontSize}
          onRun={execute}
          onGrade={() => void grade()}
          className={cx('min-h-0', isCss && 'border-r border-line')}
        />
        {isCss ? (
          <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_minmax(0,1fr)]">
            <CssPreview files={ws.files} className="min-h-0 border-b border-line" />
            <BottomPanel
              tab={tab}
              setTab={setTab}
              showOutput={false}
              runner={runner}
              tests={lastTests}
              cases={publicCases}
              state={state}
              gradeError={gradeError}
              stdin={null}
            />
          </div>
        ) : (
          <BottomPanel
            tab={tab}
            setTab={setTab}
            showOutput
            runner={runner}
            tests={lastTests}
            cases={publicCases}
            state={state}
            gradeError={gradeError}
            stdin={usesStdin || tab === 'output' ? { value: stdin, onChange: setStdin } : null}
          />
        )}
      </div>

      {solution && (
        <details
          className="max-h-[40%] shrink-0 overflow-auto border-t border-line bg-card"
          data-testid="solution"
        >
          <summary className="cursor-pointer px-4 py-2 text-[13.5px] font-bold text-text">
            解答例のコード
          </summary>
          <div className="space-y-3 px-4 pb-4">
            {solution.map((f) => (
              <div key={f.path}>
                <div className="mb-1 flex items-center gap-2 font-mono text-[12.5px] text-muted">
                  {f.path}
                  {!readonlyPaths.includes(f.path) && (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded border border-line px-1.5 py-0.5 font-sans text-[12px] hover:bg-raised"
                      onClick={() => {
                        if (
                          window.confirm(
                            '解答例のコードをエディタに入れますか？今のコードは置き換わります。'
                          )
                        ) {
                          ws.replace(
                            ws.files.map((x) =>
                              x.path === f.path ? { ...x, content: f.content } : x
                            )
                          )
                        }
                      }}
                    >
                      <Copy size={12} aria-hidden /> エディタに入れる
                    </button>
                  )}
                </div>
                <pre className="overflow-x-auto rounded-lg bg-code-bg p-3 font-mono text-[13px] text-text">
                  {f.content}
                </pre>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

function BottomPanel({
  tab,
  setTab,
  showOutput,
  runner,
  tests,
  cases,
  state,
  gradeError,
  stdin
}: {
  tab: BottomTab
  setTab: (t: BottomTab) => void
  showOutput: boolean
  runner: ReturnType<typeof useCodeRun>
  tests: RunResult['tests']
  cases: TestCase[]
  state: ExerciseState
  gradeError: string | null
  stdin: { value: string; onChange: (v: string) => void } | null
}) {
  const tabs: { key: BottomTab; label: string }[] = [
    { key: 'cases', label: 'テストケース' },
    { key: 'tests', label: '採点結果' },
    ...(showOutput ? [{ key: 'output' as const, label: '実行結果' }] : [])
  ]
  return (
    <section className="flex min-h-0 flex-col border-t border-line" aria-label="結果">
      <div role="tablist" className="flex shrink-0 gap-1 border-b border-line px-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cx(
              'h-9 border-b-2 px-3 text-[13px] font-bold',
              tab === t.key
                ? 'border-accent text-text'
                : 'border-transparent text-muted hover:text-text'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'cases' && <CaseList cases={cases} />}
        {tab === 'tests' && (
          <div className="space-y-3 p-3">
            {runner.running && (
              <p className="text-[13.5px] text-muted" role="status">
                採点しています…
              </p>
            )}
            {gradeError && (
              <p role="alert" className="text-[13.5px] text-danger">
                {gradeError}
              </p>
            )}
            {state.outcome && !runner.running && <ResultBanner outcome={state.outcome} />}
            {/* テストまで進めなかったとき（コンパイルエラーなど）は、その内容をここに出す */}
            {runner.result &&
              !runner.running &&
              runner.result.status !== 'ok' &&
              (!tests || runner.result.diagnostics.length > 0) && (
                <OutputPanel
                  running={false}
                  live={{ stdout: '', stderr: '' }}
                  result={runner.result}
                  className="max-h-72 rounded-lg border border-line"
                />
              )}
            {tests && !runner.running && <TestResultList tests={tests} />}
            {!tests && !runner.running && !gradeError && !state.outcome && (
              <p className="text-[13.5px] text-muted">
                「採点する」を押すと、テストケースでコードを確かめます。
              </p>
            )}
          </div>
        )}
        {tab === 'output' && (
          <div className="flex h-full min-h-0 flex-col">
            {stdin && (
              <label className="block shrink-0 border-b border-line px-3 py-2">
                <span className="text-[12.5px] font-bold text-text">標準入力</span>
                <textarea
                  value={stdin.value}
                  onChange={(e) => stdin.onChange(e.target.value)}
                  rows={2}
                  spellCheck={false}
                  className="mt-1 block w-full resize-y rounded-md border border-line bg-code-bg px-2 py-1 font-mono text-[13px] text-text outline-none focus:border-accent"
                />
              </label>
            )}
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
  )
}

function CaseList({ cases }: { cases: TestCase[] }) {
  if (cases.length === 0) {
    return (
      <p className="p-3 text-[13.5px] text-muted">
        公開されているテストケースはありません（隠しテストだけで採点します）。
      </p>
    )
  }
  return (
    <ul className="space-y-2 p-3">
      {cases.map((c) => (
        <li key={c.id} className="rounded-lg border border-line p-2.5 text-[13.5px]">
          <div className="font-bold text-text">{c.name}</div>
          {c.kind === 'output' && (
            <div className="mt-1.5 grid gap-2 md:grid-cols-2">
              {c.stdin !== '' && <Block label="入力" value={c.stdin} />}
              <Block
                label={c.contains ? '出力に含まれているべき行' : '期待する出力'}
                value={c.expected}
              />
            </div>
          )}
          {c.kind === 'expr' && (
            <div className="mt-1.5 grid gap-2 md:grid-cols-2">
              <Block label="式" value={c.expr} />
              <Block label="期待する値" value={c.expected} />
            </div>
          )}
          {c.kind === 'css' && (
            <p className="mt-1 font-mono text-[12.5px] text-muted">{c.selector}</p>
          )}
        </li>
      ))}
    </ul>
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
