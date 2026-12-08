import type { CodeFile } from '@shared/runner-types'
import type { Language } from '@shared/types'

/** 「コードを試す」画面の最初のコード */
export const PLAYGROUND_STARTERS: Record<Language, { files: CodeFile[]; entry: string }> = {
  python: {
    entry: 'main.py',
    files: [
      {
        path: 'main.py',
        content: `# ここにコードを書いて「実行」を押しましょう（Ctrl + Enter でも実行できます）
print("こんにちは、CODE QUEST！")

# input() で読み込む値は、右の「標準入力」の欄に 1 行ずつ書いておきます
# name = input()
# print(name + "さん、ようこそ")
`
      }
    ]
  },
  java: {
    entry: 'Main.java',
    files: [
      {
        path: 'Main.java',
        content: `// ここにコードを書いて「実行」を押しましょう（Ctrl + Enter でも実行できます）
void main() {
    IO.println("こんにちは、CODE QUEST！");
}
`
      }
    ]
  },
  css: {
    entry: 'index.html',
    files: [
      {
        path: 'index.html',
        content: `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <title>プレビュー</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>こんにちは、CODE QUEST！</h1>
  <p class="lead">HTML と CSS を書くと、右のプレビューがすぐに変わります。</p>
</body>
</html>
`
      },
      {
        path: 'style.css',
        content: `body {
  font-family: sans-serif;
  padding: 24px;
}

h1 {
  color: #2e5bd8;
}

.lead {
  color: #555;
}
`
      }
    ]
  }
}

/**
 * レッスンのコード例を「コードを試す」画面に読み込む形にする。
 * Java の断片（main の中身だけ）は void main() { … } で囲む。
 */
export function filesFromLessonCode(
  language: Language,
  codeLang: string,
  code: string
): CodeFile[] {
  const starter = PLAYGROUND_STARTERS[language].files
  const text = code.endsWith('\n') ? code : code + '\n'
  if (language === 'python') return [{ path: 'main.py', content: text }]
  if (language === 'java') {
    const complete = /\bvoid\s+main\s*\(/.test(code) || /\bclass\s+\w+/.test(code)
    const content = complete
      ? text
      : `void main() {\n${text
          .split('\n')
          .map((l) => (l ? '    ' + l : l))
          .join('\n')
          .trimEnd()}\n}\n`
    return [{ path: 'Main.java', content }]
  }
  // HTML/CSS：書き換えるのはコード例と同じ種類のファイルだけ
  return starter.map((f) =>
    (codeLang === 'html' && f.path === 'index.html') ||
    (codeLang === 'css' && f.path === 'style.css')
      ? { path: f.path, content: text }
      : f
  )
}

export function playgroundLanguageOf(codeLang: string): Language | null {
  if (codeLang === 'python') return 'python'
  if (codeLang === 'java') return 'java'
  if (codeLang === 'css' || codeLang === 'html') return 'css'
  return null
}
