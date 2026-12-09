import { Play, RotateCcw, Square, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { CodeEditor } from '../../components/editor/CodeEditor'
import { cx, Button, LoadingState } from '../../components/ui'
import { CssPreview } from '../../components/workbench/CssPreview'
import { FileTabs } from '../../components/workbench/FileTabs'
import { OutputPanel } from '../../components/workbench/OutputPanel'
import { SaveIndicator } from '../../components/workbench/SaveIndicator'
import { useWorkspace } from '../../components/workbench/useWorkspace'
import { useStudyLanguage } from '../../lib/activity'
import { LANGUAGE_META } from '../../lib/format'
import { useActiveProfile, useJavaStatus } from '../../lib/queries'
import { useCodeRun, usePythonRunnerState } from '../../runners'
import { useAiSource } from '../ai/ai-source'
import { AiDock } from '../ai/AiDock'
import { AiPanel } from '../ai/AiPanel'
import { filesFromLessonCode, PLAYGROUND_STARTERS } from './starters'
import type { CodeFile } from '@shared/runner-types'
import { LANGUAGES, type Language } from '@shared/types'

/** レッスンの「試す」ボタンから渡されるデータ */
export interface PlaygroundLocationState {
  lessonCode?: { codeLang: string; code: string; lessonTitle: string }
}

const TAB_LABEL: Record<Language, string> = { python: 'Python', java: 'Java', css: 'HTML / CSS' }

export function PlaygroundPage() {
  const { language = '' } = useParams()
  if (!(LANGUAGES as readonly string[]).includes(language))
    return <Navigate to="/playground/python" replace />
  return <Playground key={language} language={language as Language} />
}

function Playground({ language }: { language: Language }) {
  const starter = PLAYGROUND_STARTERS[language]
  const location = useLocation()
  const navigate = useNavigate()
  // レッスンの「試す」から来たときは、そのコードを読み込む（読み込む前のコードには戻せる）
  const [lessonCode] = useState(
    () => (location.state as PlaygroundLocationState | null)?.lessonCode ?? null
  )
  const ws = useWorkspace(`playground.${language}`, starter.files, {
    override: lessonCode
      ? filesFromLessonCode(language, lessonCode.codeLang, lessonCode.code)
      : null
  })
  useStudyLanguage(language)

  // 戻る・進むで同じコードをもう一度読み込まないよう、渡されたデータを消しておく
  useEffect(() => {
    if (lessonCode) void navigate('.', { replace: true, state: null })
  }, [lessonCode, navigate])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-6 pt-4">
        <div className="pb-3">
          <h1 className="text-[20px] font-bold text-text">コードを試す</h1>
          <p className="text-[13px] text-muted">
            自由にコードを書いて実行できます。採点はされません。
          </p>
        </div>
        <nav aria-label="言語" className="flex gap-1 self-end">
          {LANGUAGES.map((l) => (
            <Link
              key={l}
              to={`/playground/${l}`}
              aria-current={l === language ? 'page' : undefined}
              className={cx(
                'border-b-2 px-3 pb-2.5 text-[14px] font-bold',
                l === language ? 'text-text' : 'border-transparent text-muted hover:text-text'
              )}
              style={l === language ? { borderColor: LANGUAGE_META[l].color } : undefined}
            >
              {TAB_LABEL[l]}
            </Link>
          ))}
        </nav>
      </header>
      {ws.previous && lessonCode && (
        <div className="flex shrink-0 items-center gap-3 border-b border-line bg-accent-soft px-6 py-2 text-[13.5px]">
          <span className="flex-1 text-body">
            「{lessonCode.lessonTitle}」のコード例を読み込みました。
          </span>
          <Button variant="ghost" className="h-8" onClick={ws.restorePrevious}>
            <Undo2 size={15} aria-hidden /> 読み込む前のコードに戻す
          </Button>
        </div>
      )}
      {ws.loadError && (
        <p
          role="alert"
          className="shrink-0 border-b border-line bg-warning-soft px-6 py-2 text-[13.5px] text-warning"
        >
          {ws.loadError}
        </p>
      )}
      {ws.files ? (
        <Workbench
          language={language}
          files={ws.files}
          entry={starter.entry}
          onChange={ws.update}
          onReset={() => {
            if (window.confirm('最初のコードに戻しますか？書いたコードは消えます。')) ws.reset()
          }}
          saveIndicator={<SaveIndicator state={ws.saveState} />}
        />
      ) : (
        <LoadingState />
      )}
    </div>
  )
}

function Workbench({
  language,
  files,
  entry,
  onChange,
  onReset,
  saveIndicator
}: {
  language: Language
  files: CodeFile[]
  entry: string
  onChange: (path: string, content: string) => void
  onReset: () => void
  saveIndicator: ReactNode
}) {
  const profile = useActiveProfile()
  const fontSize = profile.data?.settings.editorFontSize ?? 15
  const [active, setActive] = useState(entry)
  const [stdin, setStdin] = useState('')
  const runner = useCodeRun(language)
  const pythonState = usePythonRunnerState(language === 'python')
  const javaStatus = useJavaStatus(language === 'java')
  const isCss = language === 'css'
  const paths = useMemo(() => files.map((f) => f.path), [files])
  const aiSource = useAiSource()
  useEffect(() => aiSource.setFiles(() => files), [aiSource, files])
  useEffect(() => aiSource.setRun(runner.result), [aiSource, runner.result])

  const javaUnavailable = language === 'java' && javaStatus.data && !javaStatus.data.available
  const canRun = !isCss && !runner.running && !javaUnavailable

  const { run } = runner
  const execute = useCallback(() => {
    if (!canRun) return
    void run({ language, files, entry, stdin })
  }, [canRun, run, language, files, entry, stdin])

  const placeholder =
    language === 'python'
      ? pythonState === 'loading'
        ? 'Python を準備しています…（初回は数秒かかります）'
        : pythonState === 'error'
          ? 'Python を準備できませんでした。もう一度「実行」を押してください。'
          : '「実行」を押すと、ここに結果が表示されます。'
      : language === 'java'
        ? javaStatus.isPending
          ? 'Java を準備しています…'
          : javaUnavailable
            ? (javaStatus.data?.reason ?? 'Java を使えません。')
            : '「実行」を押すと、コンパイルしてから実行します。'
        : ''

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(320px,42%)]">
        <section className="flex min-h-0 flex-col border-r border-line" aria-label="エディタ">
          <div className="flex shrink-0 items-center gap-2 border-b border-line pr-2 pl-3">
            <FileTabs paths={paths} active={active} onSelect={setActive} />
            <div className="ml-auto flex items-center gap-2 py-1.5">
              {saveIndicator}
              <Button
                variant="ghost"
                className="h-8 px-2.5"
                onClick={onReset}
                title="最初のコードに戻す"
              >
                <RotateCcw size={15} aria-hidden /> リセット
              </Button>
              {!isCss &&
                (runner.running ? (
                  <Button variant="secondary" className="h-8" onClick={runner.stop}>
                    <Square size={14} aria-hidden /> 停止
                  </Button>
                ) : (
                  <Button
                    className="h-8"
                    onClick={execute}
                    disabled={!canRun}
                    title="実行（Ctrl + Enter）"
                  >
                    <Play size={15} aria-hidden /> 実行
                  </Button>
                ))}
            </div>
          </div>
          <CodeEditor
            scope={`playground-${language}`}
            files={files}
            activePath={active}
            onChange={onChange}
            diagnostics={runner.result?.diagnostics}
            fontSize={fontSize}
            onRun={execute}
            className="min-h-0 flex-1"
          />
        </section>
        {isCss ? (
          <CssPreview files={files} className="min-h-0" />
        ) : (
          <section className="flex min-h-0 flex-col" aria-label="入力と結果">
            <label className="block shrink-0 border-b border-line p-3">
              <span className="text-[13px] font-bold text-text">標準入力</span>
              <span className="ml-2 text-[12px] text-muted">
                {language === 'python' ? 'input()' : 'IO.readln()'} で読み込む値を 1 行ずつ書きます
              </span>
              <textarea
                value={stdin}
                onChange={(e) => setStdin(e.target.value)}
                rows={3}
                spellCheck={false}
                className="mt-1.5 block w-full resize-y rounded-lg border border-line bg-code-bg px-2.5 py-1.5 font-mono text-[13.5px] text-text outline-none focus:border-accent"
                data-testid="stdin"
              />
            </label>
            <OutputPanel
              running={runner.running}
              live={runner.live}
              result={runner.result}
              placeholder={placeholder}
              className="min-h-0 flex-1"
            />
          </section>
        )}
      </div>
      <AiDock>
        <AiPanel target={{ type: 'playground', language }} source={aiSource} bare />
      </AiDock>
    </div>
  )
}
