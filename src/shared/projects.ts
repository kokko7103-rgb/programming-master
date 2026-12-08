/**
 * プロジェクト制作（Phase 4）のファイルの規則。main（保存時の検証）と renderer（ファイルの追加）で共通に使う。
 */
import type { CodeFile } from './runner-types'
import type { Language } from './types'

export const MAX_PROJECT_FILES = 10
/** 自由制作のプロジェクトの数の上限（プロフィールごと） */
export const MAX_FREE_PROJECTS = 100

export const PROJECT_FILE_RULES: Record<
  Language,
  {
    extensions: string[]
    entry: string
    newFileExample: string
    /**
     * ファイルを増やせるか。Python の実行は main.py だけを読み込む（ほかの .py を import できない）ので、
     * 1 ファイルにしている
     */
    multiFile: boolean
  }
> = {
  python: { extensions: ['.py'], entry: 'main.py', newFileExample: 'game.py', multiFile: false },
  java: { extensions: ['.java'], entry: 'Main.java', newFileExample: 'Book.java', multiFile: true },
  css: {
    extensions: ['.html', '.css'],
    entry: 'index.html',
    newFileExample: 'layout.css',
    multiFile: true
  }
}

const FILE_NAME = /^[A-Za-z_][A-Za-z0-9_-]*\.(py|java|css|html)$/

/** 自由制作に追加するファイル名を確かめる。問題があれば、その理由を返す */
export function projectFileNameError(
  language: Language,
  path: string,
  existing: readonly string[]
): string | null {
  const rules = PROJECT_FILE_RULES[language]
  if (!rules.multiFile && existing.length > 0) {
    return `このプロジェクトは ${rules.entry} の 1 ファイルで作ります（ほかのファイルからの読み込みには対応していません）`
  }
  if (!FILE_NAME.test(path)) {
    return `ファイル名は英字で始め、英数字・アンダースコア（_）・ハイフン（-）と拡張子だけにしてください（例: ${rules.newFileExample}）`
  }
  if (!rules.extensions.some((ext) => path.endsWith(ext))) {
    return `このプロジェクトで使えるのは ${rules.extensions.join('・')} のファイルです`
  }
  if (existing.some((p) => p.toLowerCase() === path.toLowerCase())) {
    return '同じ名前のファイルがあります'
  }
  if (language === 'css' && path.endsWith('.html') && existing.some((p) => p.endsWith('.html'))) {
    // プレビューに表示できる HTML は 1 つだけ
    return `HTML ファイルは ${rules.entry} の 1 つだけです。追加できるのは .css のファイルです`
  }
  if (existing.length >= MAX_PROJECT_FILES) {
    return `ファイルは ${MAX_PROJECT_FILES} 個までです`
  }
  return null
}

/** 自由制作の最初のファイル */
export function freeProjectTemplate(language: Language, title: string): CodeFile[] {
  switch (language) {
    case 'python':
      return [{ path: 'main.py', content: `# ${title}\n\nprint("こんにちは！")\n` }]
    case 'java':
      return [
        {
          path: 'Main.java',
          content: `// ${title}\n\nvoid main() {\n    IO.println("こんにちは！");\n}\n`
        }
      ]
    case 'css': {
      const safe = title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
      return [
        {
          path: 'index.html',
          content: `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <title>${safe}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>${safe}</h1>
  <p>ここにページの内容を書きましょう。</p>
</body>
</html>
`
        },
        {
          path: 'style.css',
          content: `body {\n  font-family: sans-serif;\n  padding: 24px;\n}\n`
        }
      ]
    }
  }
}
