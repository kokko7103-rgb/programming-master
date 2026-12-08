/**
 * 標準出力の比較（docs/design.md §6）。
 * 改行コードを統一し（Windows の CRLF 対策）、各行末の空白と最後の空行を無視して比べる。
 * 問題ごとに strict（完全一致）も指定できる。
 */

export function normalizeNewlines(s: string): string {
  return s.replace(/\r\n?/g, '\n')
}

export function normalizeOutput(s: string): string {
  return normalizeNewlines(s)
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n+$/, '')
}

export function outputsMatch(actual: string, expected: string, strict = false): boolean {
  if (strict) return normalizeNewlines(actual) === normalizeNewlines(expected)
  return normalizeOutput(actual) === normalizeOutput(expected)
}

/** 標準入力の文字列を 1 行ずつに分ける（最後の改行の後ろは行として数えない） */
export function splitStdin(stdin: string): string[] {
  const text = normalizeNewlines(stdin)
  if (text === '') return []
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** 出力の量を制限する。超えた分は捨て、超えたかどうかを返す */
export class OutputLimiter {
  private bytes = 0
  private lines = 0
  exceeded = false
  constructor(
    private readonly maxBytes: number,
    private readonly maxLines: number
  ) {}

  /** 受け付けた部分を返す（超えた分は切り捨て） */
  accept(text: string): string {
    if (this.exceeded) return ''
    const encoder = new TextEncoder()
    // ほとんどの場合は上限内なので、まとめて数える
    const size = encoder.encode(text).length
    let newlines = 0
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) newlines++
    if (this.bytes + size <= this.maxBytes && this.lines + newlines <= this.maxLines) {
      this.bytes += size
      this.lines += newlines
      return text
    }
    let accepted = ''
    for (const ch of text) {
      const size = encoder.encode(ch).length
      if (this.bytes + size > this.maxBytes || (ch === '\n' && this.lines + 1 > this.maxLines)) {
        this.exceeded = true
        break
      }
      this.bytes += size
      if (ch === '\n') this.lines++
      accepted += ch
    }
    return accepted
  }
}
