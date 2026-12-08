import { useEffect, useRef } from 'react'
import { useResolvedTheme } from '../../lib/theme'
import { baseOptions, monaco } from './monaco'
import type { CodeFile, Diagnostic } from '@shared/runner-types'

export type EditorLanguage = 'python' | 'java' | 'css' | 'html' | 'plaintext'

export function languageOfPath(path: string): EditorLanguage {
  if (path.endsWith('.py')) return 'python'
  if (path.endsWith('.java')) return 'java'
  if (path.endsWith('.css')) return 'css'
  if (path.endsWith('.html')) return 'html'
  return 'plaintext'
}

export interface CodeEditorProps {
  /** モデルの名前空間（問題 ID など）。別の問題のファイルと混ざらないようにする */
  scope: string
  files: CodeFile[]
  activePath: string
  onChange: (path: string, content: string) => void
  diagnostics?: Diagnostic[]
  readOnlyPaths?: string[]
  fontSize: number
  /** Ctrl/⌘ + Enter */
  onRun?: () => void
  /** Ctrl/⌘ + Shift + Enter */
  onGrade?: () => void
  className?: string
}

/**
 * コードエディタ（Monaco）。ファイルごとにモデルを持ち、タブを切り替えても元に戻す履歴とカーソル位置を保つ。
 */
export function CodeEditor(props: CodeEditorProps) {
  const { scope, files, activePath, diagnostics, readOnlyPaths, fontSize, className } = props
  const container = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const models = useRef(new Map<string, monaco.editor.ITextModel>())
  const viewStates = useRef(new Map<string, monaco.editor.ICodeEditorViewState | null>())
  const currentPath = useRef<string | null>(null)
  const callbacks = useRef({ onChange: props.onChange, onRun: props.onRun, onGrade: props.onGrade })
  const theme = useResolvedTheme()

  useEffect(() => {
    callbacks.current = { onChange: props.onChange, onRun: props.onRun, onGrade: props.onGrade }
  })

  // エディタ本体は 1 度だけ作る
  useEffect(() => {
    const el = container.current
    if (!el) return
    const editor = monaco.editor.create(el, { ...baseOptions(fontSize), model: null })
    editorRef.current = editor
    editor.addAction({
      id: 'cq.run',
      label: '実行',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
      run: () => callbacks.current.onRun?.()
    })
    editor.addAction({
      id: 'cq.grade',
      label: '採点',
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter],
      run: () => callbacks.current.onGrade?.()
    })
    // 同梱フォントの読み込みが終わってから文字幅を測り直す（全角 = 半角 2 文字分を正しく扱うため）
    void document.fonts.ready.then(() => monaco.editor.remeasureFonts())
    const modelMap = models.current
    return () => {
      editor.dispose()
      for (const m of modelMap.values()) m.dispose()
      modelMap.clear()
      editorRef.current = null
      currentPath.current = null
    }
    // fontSize の変更は下の effect で反映する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ファイル → モデル。外から内容が変わったとき（リセットなど）だけ書き換える
  useEffect(() => {
    const map = models.current
    const paths = new Set(files.map((f) => f.path))
    for (const [path, model] of map) {
      if (!paths.has(path)) {
        model.dispose()
        map.delete(path)
      }
    }
    for (const file of files) {
      let model = map.get(file.path)
      if (!model) {
        const uri = monaco.Uri.parse(`file:///${encodeURIComponent(scope)}/${file.path}`)
        monaco.editor.getModel(uri)?.dispose()
        model = monaco.editor.createModel(file.content, languageOfPath(file.path), uri)
        model.updateOptions({
          tabSize: file.path.endsWith('.py') || file.path.endsWith('.java') ? 4 : 2
        })
        const path = file.path
        const m = model
        m.onDidChangeContent(() => callbacks.current.onChange(path, m.getValue()))
        map.set(file.path, model)
      } else if (model.getValue() !== file.content) {
        // 元に戻す（Ctrl+Z）でリセット前に戻れるよう、履歴に残る形で置き換える
        model.pushEditOperations(
          [],
          [{ range: model.getFullModelRange(), text: file.content }],
          () => null
        )
      }
    }
  }, [files, scope])

  // 表示するファイルの切り替え
  useEffect(() => {
    const editor = editorRef.current
    const model = models.current.get(activePath)
    if (!editor || !model) return
    if (currentPath.current !== activePath) {
      if (currentPath.current) viewStates.current.set(currentPath.current, editor.saveViewState())
      editor.setModel(model)
      const state = viewStates.current.get(activePath)
      if (state) editor.restoreViewState(state)
      currentPath.current = activePath
    }
    editor.updateOptions({ readOnly: readOnlyPaths?.includes(activePath) ?? false })
  }, [activePath, files, readOnlyPaths])

  // エラー位置をエディタ上に波線で表示する
  useEffect(() => {
    for (const [path, model] of models.current) {
      const markers = (diagnostics ?? [])
        .filter((d) => (d.file ?? activePath) === path)
        .map((d) => {
          const line = Math.min(Math.max(1, d.line), model.getLineCount())
          const startColumn = d.column
            ? Math.max(1, d.column)
            : model.getLineFirstNonWhitespaceColumn(line) || 1
          return {
            severity:
              d.severity === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
            message: d.message,
            startLineNumber: line,
            startColumn,
            endLineNumber: line,
            endColumn: d.column ? startColumn + 1 : model.getLineMaxColumn(line)
          }
        })
      monaco.editor.setModelMarkers(model, 'codequest', markers)
    }
  }, [diagnostics, files, activePath])

  useEffect(() => {
    editorRef.current?.updateOptions({ fontSize, lineHeight: Math.round(fontSize * 1.6) })
  }, [fontSize])

  useEffect(() => {
    monaco.editor.setTheme(theme === 'dark' ? 'cq-dark' : 'cq-light')
  }, [theme])

  return <div ref={container} className={className} data-testid="code-editor" />
}
