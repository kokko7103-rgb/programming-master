import type { ReactNode } from 'react'

/**
 * AI の回答（Markdown）を表示する。HTML として埋め込まず、React の要素として組み立てるので、
 * 回答にタグやスクリプトが含まれていても文字として表示される。
 * 対応するのは、段落・箇条書き・番号付きリスト・コードブロック・`コード`・**強調** だけ。
 */
export function Markdown({ text, className }: { text: string; className?: string }) {
  return <div className={className}>{parseBlocks(text)}</div>
}

type Block =
  | { type: 'code'; lang: string; code: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'para'; lines: string[] }

export function splitBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let para: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  const flush = () => {
    if (para.length) blocks.push({ type: 'para', lines: para })
    if (list) blocks.push({ type: 'list', ...list })
    para = []
    list = null
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const fence = /^\s*```\s*([\w+#-]*)\s*$/.exec(line)
    if (fence) {
      flush()
      const code: string[] = []
      i++
      // 回答の途中（閉じる ``` がまだ届いていない）でも、コードとして表示する
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i]!)) code.push(lines[i++]!)
      blocks.push({ type: 'code', lang: fence[1] ?? '', code: code.join('\n') })
      continue
    }
    if (line.trim() === '') {
      flush()
      continue
    }
    const bullet = /^\s*[-*・]\s+(.*)$/.exec(line)
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (bullet || numbered) {
      const ordered = !!numbered
      if (para.length || (list && list.ordered !== ordered)) flush()
      list ??= { ordered, items: [] }
      list.items.push((bullet ?? numbered)![1]!)
      continue
    }
    if (list) {
      // 箇条書きの続きの行
      const last = list.items.length - 1
      list.items[last] = `${list.items[last]} ${line.trim()}`
      continue
    }
    // 見出しは強調した段落にする
    const heading = /^#{1,6}\s+(.*)$/.exec(line)
    para.push(heading ? `**${heading[1]}**` : line)
  }
  flush()
  return blocks
}

function parseBlocks(text: string): ReactNode[] {
  return splitBlocks(text).map((b, i) => {
    if (b.type === 'code') {
      return (
        <pre key={i} data-lang={b.lang || undefined}>
          <code>{b.code}</code>
        </pre>
      )
    }
    if (b.type === 'list') {
      const items = b.items.map((item, j) => <li key={j}>{inline(item)}</li>)
      return b.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>
    }
    return (
      <p key={i}>
        {b.lines.map((l, j) => (
          <span key={j}>
            {j > 0 && <br />}
            {inline(l)}
          </span>
        ))}
      </p>
    )
  })
}

/** `コード` と **強調** */
export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /`([^`]+)`|\*\*([^*]+)\*\*/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    out.push(
      m[1] !== undefined ? <code key={m.index}>{m[1]}</code> : <strong key={m.index}>{m[2]}</strong>
    )
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}
