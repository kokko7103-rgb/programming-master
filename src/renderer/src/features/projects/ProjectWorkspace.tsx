import { FilePlus, Play, Square, Trash2, X } from 'lucide-react'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { CodeEditor } from '../../components/editor/CodeEditor'
import { Button, cx } from '../../components/ui'
import { CssPreview } from '../../components/workbench/CssPreview'
import { FileTabs } from '../../components/workbench/FileTabs'
import { OutputPanel } from '../../components/workbench/OutputPanel'
import { SaveIndicator } from '../../components/workbench/SaveIndicator'
import { useActiveProfile, useJavaStatus } from '../../lib/queries'
import { usePythonRunnerState, type CodeRunState } from '../../runners'
import type { ProjectFiles } from './useProjectFiles'
import { PROJECT_FILE_RULES, projectFileNameError } from '@shared/projects'
import type { Language } from '@shared/types'

export type ProjectTab = 'output' | 'check'

export interface ProjectWorkspaceProps {
  /** エディタのモデルの区別に使う（プロジェクトの ID） */
  scope: string
  language: Language
  entry: string
  pf: ProjectFiles
  runner: CodeRunState
  readonlyPaths?: string[]
  /** 自由制作：ファイルを追加・削除できる */
  editableFiles?: boolean
  /** ツールバーの右側に足すボタン（書き出し・やり直しなど） */
  toolbar?: ReactNode
  /** 教材のプロジェクト：確かめた結果のタブ */
  check?: { content: ReactNode; tab: ProjectTab; onTab: (t: ProjectTab) => void }
  /** 実行するときの標準入力の最初の値 */
  initialStdin?: string
  /** 画面の下に置く AI 講師の欄（自由制作） */
  aiDock?: ReactNode
}

/** プロジェクトのエディタ・実行・プレビュー（教材のプロジェクトと自由制作で共通） */
export function ProjectWorkspace({
  scope,
  language,
  entry,
  pf,
  runner,
  readonlyPaths = [],
  editableFiles = false,
  toolbar,
  check,
  initialStdin = '',
  aiDock
}: ProjectWorkspaceProps) {
  const profile = useActiveProfile()
  const fontSize = profile.data?.settings.editorFontSize ?? 15
  const [active, setActive] = useState(entry)
  const [stdin, setStdin] = useState(initialStdin)
  const [ownTab, setOwnTab] = useState<ProjectTab>('output')
  const tab = check ? check.tab : ownTab
  const setTab = check ? check.onTab : setOwnTab
  usePythonRunnerState(language === 'python')
  const javaStatus = useJavaStatus(language === 'java')
  const isCss = language === 'css'
  const javaUnavailable = language === 'java' && javaStatus.data && !javaStatus.data.available
  const paths = useMemo(() => pf.files.map((f) => f.path), [pf.files])
  const activePath = paths.includes(active) ? active : entry
  const busy = runner.running

  const { run } = runner
  const files = pf.files
  const execute = useCallback(() => {
    if (busy || isCss || javaUnavailable) return
    setTab('output')
    void run({ language, files, entry, stdin })
  }, [busy, isCss, javaUnavailable, setTab, run, language, files, entry, stdin])

  const removeActive = () => {
    if (activePath === entry) return
    if (!window.confirm(`${activePath} を削除しますか？このファイルに書いた内容は消えます。`))
      return
    void pf.replace(pf.files.filter((f) => f.path !== activePath))
    setActive(entry)
  }

  const results = (
    <BottomPanel
      tab={tab}
      setTab={setTab}
      showOutput={!isCss}
      stdinHint={language === 'java' ? 'IO.readln()' : 'input()'}
      check={check?.content}
      runner={runner}
      stdin={{ value: stdin, onChange: setStdin }}
    />
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-line pr-2 pl-3">
        <FileTabs
          paths={paths}
          active={activePath}
          onSelect={setActive}
          readonlyPaths={readonlyPaths}
        />
        {editableFiles && (
          <AddFile
            language={language}
            paths={paths}
            onAdd={(path) => {
              void pf.replace([...pf.files, { path, content: newFileContent(path) }])
              setActive(path)
            }}
          />
        )}
        <div className="ml-auto flex items-center gap-2 py-1.5">
          <SaveIndicator state={pf.saveState} />
          {editableFiles && activePath !== entry && (
            <Button
              variant="ghost"
              className="h-8 px-2.5"
              onClick={removeActive}
              title={`${activePath} を削除`}
            >
              <Trash2 size={15} aria-hidden /> ファイルを削除
            </Button>
          )}
          {toolbar}
          {!isCss &&
            (busy ? (
              <Button variant="secondary" className="h-8" onClick={runner.stop}>
                <Square size={14} aria-hidden /> 停止
              </Button>
            ) : (
              <Button
                variant={check ? 'secondary' : 'primary'}
                className="h-8"
                onClick={execute}
                disabled={!!javaUnavailable}
                title="実行（Ctrl + Enter）"
              >
                <Play size={15} aria-hidden /> 実行
              </Button>
            ))}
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

      <div
        className={cx(
          'grid min-h-0 flex-1',
          isCss
            ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'
            : 'grid-rows-[minmax(0,3fr)_minmax(0,2fr)]'
        )}
      >
        <CodeEditor
          scope={scope}
          files={pf.files}
          activePath={activePath}
          onChange={pf.update}
          diagnostics={runner.result?.diagnostics}
          readOnlyPaths={readonlyPaths}
          fontSize={fontSize}
          onRun={execute}
          className={cx('min-h-0', isCss && 'border-r border-line')}
        />
        {isCss ? (
          check ? (
            <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_minmax(0,1fr)]">
              <CssPreview files={pf.files} className="min-h-0 border-b border-line" />
              {results}
            </div>
          ) : (
            <CssPreview files={pf.files} className="min-h-0" />
          )
        ) : (
          results
        )}
      </div>
      {aiDock}
    </div>
  )
}

function BottomPanel({
  tab,
  setTab,
  showOutput,
  check,
  runner,
  stdin,
  stdinHint
}: {
  tab: ProjectTab
  setTab: (t: ProjectTab) => void
  showOutput: boolean
  stdinHint: string
  check: ReactNode | undefined
  runner: CodeRunState
  stdin: { value: string; onChange: (v: string) => void }
}) {
  const tabs: { key: ProjectTab; label: string }[] = [
    ...(check !== undefined ? [{ key: 'check' as const, label: '確かめた結果' }] : []),
    ...(showOutput ? [{ key: 'output' as const, label: '実行結果' }] : [])
  ]
  const current = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key
  return (
    <section className="flex min-h-0 flex-col border-t border-line" aria-label="結果">
      {tabs.length > 1 && (
        <div role="tablist" className="flex shrink-0 gap-1 border-b border-line px-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={current === t.key}
              onClick={() => setTab(t.key)}
              className={cx(
                'h-9 border-b-2 px-3 text-[13px] font-bold',
                current === t.key
                  ? 'border-accent text-text'
                  : 'border-transparent text-muted hover:text-text'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        {current === 'check' && check}
        {current === 'output' && (
          <div className="flex h-full min-h-0 flex-col">
            <label className="block shrink-0 border-b border-line px-3 py-2">
              <span className="text-[12.5px] font-bold text-text">標準入力</span>
              <span className="ml-2 text-[12px] text-muted">
                {stdinHint} などで読み込む値を 1 行ずつ書きます
              </span>
              <textarea
                value={stdin.value}
                onChange={(e) => stdin.onChange(e.target.value)}
                rows={2}
                spellCheck={false}
                className="mt-1 block w-full resize-y rounded-md border border-line bg-code-bg px-2 py-1 font-mono text-[13px] text-text outline-none focus:border-accent"
              />
            </label>
            <OutputPanel
              running={runner.running}
              live={runner.live}
              result={runner.result}
              placeholder="「実行」を押すと、ここに結果が表示されます。"
              className="min-h-0 flex-1"
            />
          </div>
        )}
      </div>
    </section>
  )
}

function AddFile({
  language,
  paths,
  onAdd
}: {
  language: Language
  paths: string[]
  onAdd: (path: string) => void
}) {
  const rules = PROJECT_FILE_RULES[language]
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!rules.multiFile) return null

  const submit = () => {
    const path = name.trim()
    const problem = projectFileNameError(language, path, paths)
    if (problem) {
      setError(problem)
      return
    }
    onAdd(path)
    setOpen(false)
    setName('')
    setError(null)
  }

  if (!open) {
    return (
      <Button
        variant="ghost"
        className="h-8 shrink-0 px-2"
        onClick={() => setOpen(true)}
        title="ファイルを追加"
      >
        <FilePlus size={15} aria-hidden /> 追加
      </Button>
    )
  }
  return (
    <form
      className="relative flex shrink-0 items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <input
        autoFocus
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          setError(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
        }}
        placeholder={rules.newFileExample}
        aria-label="追加するファイルの名前"
        aria-invalid={!!error}
        className="h-8 w-40 rounded-md border border-line bg-code-bg px-2 font-mono text-[13px] text-text outline-none focus:border-accent"
      />
      <Button type="submit" variant="secondary" className="h-8 px-2.5">
        追加
      </Button>
      <Button variant="ghost" className="h-8 px-2" onClick={() => setOpen(false)} title="やめる">
        <X size={15} aria-label="やめる" />
      </Button>
      {error && (
        <p
          role="alert"
          className="absolute top-full left-0 z-10 mt-1 w-72 rounded-md border border-danger/30 bg-card px-2.5 py-1.5 text-[12.5px] text-danger shadow-[var(--shadow)]"
        >
          {error}
        </p>
      )}
    </form>
  )
}

/** 追加したファイルの最初の内容 */
function newFileContent(path: string): string {
  if (path.endsWith('.java')) {
    const name = path.replace(/\.java$/, '')
    return `class ${name} {\n}\n`
  }
  return ''
}
