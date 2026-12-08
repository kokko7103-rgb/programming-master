/**
 * Monaco Editor の読み込みと共通設定（アプリに同梱し、CDN からは読み込まない）。
 * 使う言語だけを登録して、バンドルを小さくする。
 * エディタを差し替えられるよう（docs/design.md §9-16）、Monaco を直接使うのはこのフォルダの中だけにする。
 */
import * as monaco from 'monaco-editor/editor/editor.api'
import 'monaco-editor/languages/definitions/python/register'
import 'monaco-editor/languages/definitions/java/register'
import 'monaco-editor/languages/definitions/html/register'
import 'monaco-editor/language/css/monaco.contribution'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import CssWorker from 'monaco-editor/language/css/css.worker?worker'

declare global {
  interface Window {
    MonacoEnvironment?: { getWorker(workerId: string, label: string): Worker }
  }
}

window.MonacoEnvironment = {
  getWorker(_id, label) {
    // CSS の言語サービス（未知のプロパティの警告など）だけ専用の Worker を使う
    if (label === 'css') return new CssWorker()
    return new EditorWorker()
  }
}

// 配色：アプリのテーマ（styles.css）に合わせる
monaco.editor.defineTheme('cq-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6b739c', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'bb9af7' },
    { token: 'string', foreground: '9ece6a' },
    { token: 'number', foreground: 'ff9e64' },
    { token: 'type', foreground: '2ac3de' },
    { token: 'tag', foreground: 'f7768e' },
    { token: 'attribute.name', foreground: 'bb9af7' },
    { token: 'attribute.value', foreground: '9ece6a' }
  ],
  colors: {
    'editor.background': '#16161e',
    'editor.foreground': '#c0caf5',
    'editorLineNumber.foreground': '#3b4261',
    'editorLineNumber.activeForeground': '#737aa2',
    'editor.lineHighlightBackground': '#1e2030',
    'editor.selectionBackground': '#33467c',
    'editorCursor.foreground': '#c0caf5',
    'editorIndentGuide.background1': '#24283b',
    'editorWidget.background': '#1f2133',
    'editorGutter.background': '#16161e'
  }
})

monaco.editor.defineTheme('cq-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6e7781', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'cf222e' },
    { token: 'string', foreground: '0a3069' },
    { token: 'number', foreground: '0550ae' },
    { token: 'type', foreground: '8250df' }
  ],
  colors: {
    'editor.background': '#f7f8fb',
    'editor.lineHighlightBackground': '#eef0f6',
    'editorLineNumber.foreground': '#a0a6be',
    'editorGutter.background': '#f7f8fb'
  }
})

/** 初心者向けの設定：入力補完は初期状態でオフ（答えを補完してしまうため） */
export function baseOptions(fontSize: number): monaco.editor.IStandaloneEditorConstructionOptions {
  return {
    fontFamily: "'M PLUS 1 Code', 'BIZ UDGothic', ui-monospace, monospace",
    fontSize,
    lineHeight: Math.round(fontSize * 1.6),
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    renderLineHighlight: 'line',
    tabSize: 4,
    insertSpaces: true,
    detectIndentation: false,
    quickSuggestions: false,
    suggestOnTriggerCharacters: false,
    wordBasedSuggestions: 'off',
    parameterHints: { enabled: false },
    inlineSuggest: { enabled: false },
    snippetSuggestions: 'none',
    acceptSuggestionOnEnter: 'off',
    tabCompletion: 'off',
    // 全角スペースや、半角と紛らわしい全角記号をコード中で目立たせる（文字列・コメントは対象外）
    unicodeHighlight: {
      invisibleCharacters: true,
      ambiguousCharacters: true,
      nonBasicASCII: false,
      includeComments: false,
      includeStrings: false
    },
    renderWhitespace: 'selection',
    guides: { indentation: true },
    padding: { top: 12, bottom: 12 },
    fixedOverflowWidgets: true,
    contextmenu: true,
    accessibilitySupport: 'auto',
    ariaLabel: 'コードエディタ'
  }
}

export { monaco }
