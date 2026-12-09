/** AI 講師（Phase 5）：AI の回答（Markdown）を、HTML として埋め込まずに表示する */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { inline, Markdown, splitBlocks } from '../../../src/renderer/src/features/ai/Markdown'

describe('AI の回答（Markdown）の表示', () => {
  it('段落・箇条書き・番号付き・コードブロック・見出しに分ける', () => {
    const blocks = splitBlocks(
      '## 見出し\n本文\n続き\n\n- 一\n  続きの行\n- 二\n1. A\n2) B\n\n```python\nprint(1)\n```\n最後'
    )
    expect(blocks).toEqual([
      { type: 'para', lines: ['**見出し**', '本文', '続き'] },
      { type: 'list', ordered: false, items: ['一 続きの行', '二'] },
      { type: 'list', ordered: true, items: ['A', 'B'] },
      { type: 'code', lang: 'python', code: 'print(1)' },
      { type: 'para', lines: ['最後'] }
    ])
  })

  it('閉じていないコードブロック（回答の途中）もコードとして扱う', () => {
    expect(splitBlocks('説明\n```java\nint a = 1;')).toEqual([
      { type: 'para', lines: ['説明'] },
      { type: 'code', lang: 'java', code: 'int a = 1;' }
    ])
  })

  it('`コード` と **強調** を見分ける', () => {
    const nodes = inline('a `x` b **y** c')
    expect(nodes).toHaveLength(5)
    expect(renderToStaticMarkup(createElement('p', null, nodes))).toBe(
      '<p>a <code>x</code> b <strong>y</strong> c</p>'
    )
  })

  it('回答にタグが含まれていても、HTML として埋め込まない', () => {
    const html = renderToStaticMarkup(
      createElement(Markdown, {
        text: '<img src=x onerror=alert(1)>\n\n```html\n<script>alert(1)</script>\n```'
      })
    )
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('<pre data-lang="html"><code>&lt;script&gt;')
  })
})
