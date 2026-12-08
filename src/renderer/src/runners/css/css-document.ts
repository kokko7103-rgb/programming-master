/**
 * HTML と CSS のファイルから、プレビュー・採点用の 1 枚の HTML を組み立てる。
 *
 * 安全のための処理（docs/design.md §6-3）
 *  - <script> と、外部を読み込む要素（外部 CSS・iframe など）を取り除く
 *  - CSP の meta を先頭に入れ、外部の画像・フォント・CSS を読み込めなくする
 *  - 表示する iframe には sandbox を付け、スクリプトを実行しない（allow-scripts を付けない）
 */
import type { CodeFile } from '@shared/runner-types'

export const PREVIEW_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:"

/** iframe の sandbox 属性。採点のために親から中身を読めるよう allow-same-origin だけ付ける */
export const PREVIEW_SANDBOX = 'allow-same-origin'

const REMOVE = 'script, iframe, frame, frameset, object, embed, base, meta[http-equiv], link'

export function buildCssDocument(files: CodeFile[]): string {
  const html = files.find((f) => f.path.endsWith('.html'))?.content ?? ''
  const stylesheets = files.filter((f) => f.path.endsWith('.css'))
  const doc = new DOMParser().parseFromString(html, 'text/html')

  // <link rel="stylesheet" href="style.css"> の位置に、その CSS を埋め込む（外部の CSS は消す）
  const linked = new Set<string>()
  for (const link of Array.from(doc.querySelectorAll('link'))) {
    const href = link.getAttribute('href') ?? ''
    const file = stylesheets.find((f) => f.path === href.replace(/^\.\//, ''))
    if (file && /stylesheet/i.test(link.getAttribute('rel') ?? '')) {
      const style = doc.createElement('style')
      style.textContent = file.content
      link.replaceWith(style)
      linked.add(file.path)
    }
  }
  for (const el of Array.from(doc.querySelectorAll(REMOVE))) el.remove()
  // on〜 属性（onclick など）も取り除く（sandbox で動かないが、念のため）
  for (const el of Array.from(doc.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      if (/^on/i.test(attr.name)) el.removeAttribute(attr.name)
    }
  }
  // link で読み込まれていない CSS は head の最後に入れる
  for (const f of stylesheets) {
    if (linked.has(f.path)) continue
    const style = doc.createElement('style')
    style.textContent = f.content
    doc.head.append(style)
  }

  const meta = doc.createElement('meta')
  meta.setAttribute('http-equiv', 'Content-Security-Policy')
  meta.setAttribute('content', PREVIEW_CSP)
  doc.head.prepend(meta)
  if (!doc.querySelector('meta[charset]')) {
    const charset = doc.createElement('meta')
    charset.setAttribute('charset', 'utf-8')
    doc.head.prepend(charset)
  }
  return '<!doctype html>\n' + doc.documentElement.outerHTML
}
