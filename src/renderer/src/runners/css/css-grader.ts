/**
 * CSS の採点（docs/design.md §6-3）。
 * 画面に見えない iframe に HTML を読み込み、計算済みスタイルと要素の位置関係を検査する。
 * ピクセル単位の画像比較はしない（フォントや OS の違いで不安定になるため）。
 */
import {
  emptyResult,
  type CssAssertion,
  type CssCheck,
  type RunRequest,
  type RunResult,
  type TestResult
} from '@shared/runner-types'
import { buildCssDocument, PREVIEW_SANDBOX } from './css-document'

const TOLERANCE = 2
const DEFAULT_VIEWPORT = 1280

function loadFrame(srcdoc: string, width: number): Promise<HTMLIFrameElement> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', PREVIEW_SANDBOX)
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;height:900px;border:0;visibility:hidden;pointer-events:none`
    const timer = setTimeout(() => {
      frame.remove()
      reject(new Error('プレビューの読み込みが終わりませんでした'))
    }, 5000)
    frame.addEventListener('load', () => {
      clearTimeout(timer)
      resolve(frame)
    })
    frame.srcdoc = srcdoc
    document.body.append(frame)
  })
}

/** 期待値を、同じ文書の中で計算済みの値に変換する（例: red → rgb(255, 0, 0)、1rem → 16px） */
function computedExpected(doc: Document, property: string, value: string): string {
  const probe = doc.createElement('div')
  // 線の太さは、線の種類が none のままだと 0px と計算されるので、種類を付けておく
  const line = /^(border(?:-(?:top|right|bottom|left))?|outline|column-rule)-width$/.exec(property)
  if (line) probe.style.setProperty(`${line[1]}-style`, 'solid')
  probe.style.setProperty(property, value)
  if (!probe.style.getPropertyValue(property)) return value.trim()
  probe.style.position = 'absolute'
  probe.style.visibility = 'hidden'
  doc.body.append(probe)
  const v = doc.defaultView!.getComputedStyle(probe).getPropertyValue(property)
  probe.remove()
  return v.trim()
}

function describe(selector: string): string {
  return `「${selector}」`
}

function check(doc: Document, c: CssCheck): { passed: boolean; actual?: string; message?: string } {
  let elements: Element[]
  try {
    elements = Array.from(doc.querySelectorAll(c.selector))
  } catch {
    return { passed: false, message: `教材のセレクタが正しくありません: ${c.selector}` }
  }
  const a: CssAssertion = c.assert
  if (a.type === 'count') {
    return elements.length === a.equals
      ? { passed: true }
      : {
          passed: false,
          actual: `${elements.length} 個`,
          message: `${describe(c.selector)} に当てはまる要素が ${a.equals} 個必要です（現在 ${elements.length} 個）`
        }
  }
  if (elements.length === 0) {
    return { passed: false, message: `${describe(c.selector)} に当てはまる要素がありません` }
  }
  const win = doc.defaultView!
  switch (a.type) {
    case 'exists':
      return { passed: true }
    case 'text': {
      const bad = elements.find((el) => (el.textContent ?? '').trim() !== a.equals)
      return bad
        ? {
            passed: false,
            actual: (bad.textContent ?? '').trim(),
            message: `${describe(c.selector)} の文字が「${a.equals}」ではありません`
          }
        : { passed: true }
    }
    case 'size': {
      for (const el of elements) {
        const r = el.getBoundingClientRect()
        const parts: [string, number | undefined, number][] = [
          ['幅', a.width, r.width],
          ['高さ', a.height, r.height]
        ]
        for (const [label, want, got] of parts) {
          if (want !== undefined && Math.abs(got - want) > TOLERANCE) {
            return {
              passed: false,
              actual: `${label} ${Math.round(got)}px`,
              message: `${describe(c.selector)} の全体の${label}が ${want}px になっていません（現在: ${Math.round(got)}px）`
            }
          }
        }
      }
      return { passed: true }
    }
    case 'style': {
      const expected = computedExpected(doc, a.property, a.equals)
      for (const el of elements) {
        const actual = win.getComputedStyle(el).getPropertyValue(a.property).trim()
        if (actual !== expected) {
          return {
            passed: false,
            actual,
            message: `${describe(c.selector)} の ${a.property} が ${a.equals} になっていません（現在: ${actual || '指定なし'}）`
          }
        }
      }
      return { passed: true }
    }
    case 'layout': {
      const rects = elements.map((el) => el.getBoundingClientRect())
      if (a.relation === 'row' || a.relation === 'column') {
        if (rects.length < 2) {
          return { passed: false, message: `${describe(c.selector)} の要素が 2 つ以上必要です` }
        }
        const ok = rects.every((r, i) => {
          if (i === 0) return true
          const prev = rects[i - 1]!
          return a.relation === 'row'
            ? Math.abs(r.top - prev.top) <= TOLERANCE && r.left > prev.left
            : Math.abs(r.left - prev.left) <= TOLERANCE && r.top > prev.top
        })
        return ok
          ? { passed: true }
          : {
              passed: false,
              message:
                a.relation === 'row'
                  ? `${describe(c.selector)} が横一列に並んでいません`
                  : `${describe(c.selector)} が縦一列に並んでいません`
            }
      }
      for (const el of elements) {
        const parent = el.parentElement
        if (!parent) continue
        const r = el.getBoundingClientRect()
        const p = parent.getBoundingClientRect()
        const ps = win.getComputedStyle(parent)
        if (a.relation === 'centered-x') {
          const left = p.left + parseFloat(ps.paddingLeft) + parseFloat(ps.borderLeftWidth)
          const right = p.right - parseFloat(ps.paddingRight) - parseFloat(ps.borderRightWidth)
          const diff = Math.abs(r.left + r.width / 2 - (left + right) / 2)
          if (diff > TOLERANCE) {
            return {
              passed: false,
              actual: `中心から ${Math.round(diff)}px ずれています`,
              message: `${describe(c.selector)} が左右の中央にありません`
            }
          }
        } else {
          const top = p.top + parseFloat(ps.paddingTop) + parseFloat(ps.borderTopWidth)
          const bottom = p.bottom - parseFloat(ps.paddingBottom) - parseFloat(ps.borderBottomWidth)
          const diff = Math.abs(r.top + r.height / 2 - (top + bottom) / 2)
          if (diff > TOLERANCE) {
            return {
              passed: false,
              actual: `中心から ${Math.round(diff)}px ずれています`,
              message: `${describe(c.selector)} が上下の中央にありません`
            }
          }
        }
      }
      return { passed: true }
    }
  }
}

/** CSS の採点。tests が無いときはプレビュー用に組み立てられるかだけを確かめる */
export async function gradeCss(req: RunRequest): Promise<RunResult> {
  const started = performance.now()
  const srcdoc = buildCssDocument(req.files)
  const checks = (req.tests ?? []).filter((t): t is CssCheck => t.kind === 'css')
  if (checks.length === 0) return emptyResult('ok', { durationMs: 0 })

  const byViewport = new Map<number, CssCheck[]>()
  for (const c of checks) {
    const w = c.viewport || DEFAULT_VIEWPORT
    byViewport.set(w, [...(byViewport.get(w) ?? []), c])
  }
  const results = new Map<string, TestResult>()
  for (const [width, list] of byViewport) {
    const frame = await loadFrame(srcdoc, width)
    try {
      const doc = frame.contentDocument
      if (!doc) throw new Error('プレビューを検査できませんでした')
      for (const c of list) {
        const r = check(doc, c)
        results.set(c.id, {
          id: c.id,
          name: c.name,
          passed: r.passed,
          hidden: c.hidden,
          ...(r.actual !== undefined ? { actual: r.actual } : {}),
          ...(r.message ? { message: r.message } : {})
        })
      }
    } finally {
      frame.remove()
    }
  }
  return {
    ...emptyResult('ok'),
    tests: checks.map((c) => results.get(c.id)!),
    durationMs: Math.round(performance.now() - started)
  }
}
