import { useEffect, type RefObject } from 'react'

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // クリップボード API が使えない場合の予備手段
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

/** 教材のコードブロックの「コピー」ボタン（イベント委譲で処理する） */
export function useCodeCopy(containerRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const timers = new Set<number>()
    const onClick = (e: MouseEvent) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button.copy-code')
      if (!button) return
      const code = button.closest('figure')?.querySelector('pre code')?.textContent ?? ''
      void copyText(code).then((ok) => {
        button.textContent = ok ? 'コピーしました' : 'コピーできませんでした'
        const t = window.setTimeout(() => {
          button.textContent = 'コピー'
          timers.delete(t)
        }, 1500)
        timers.add(t)
      })
    }
    el.addEventListener('click', onClick)
    return () => {
      el.removeEventListener('click', onClick)
      for (const t of timers) window.clearTimeout(t)
    }
  }, [containerRef])
}
