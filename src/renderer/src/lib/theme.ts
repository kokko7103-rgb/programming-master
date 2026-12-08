import { useEffect, useState } from 'react'
import type { ThemePreference } from '@shared/types'

/** 設定のテーマを <html data-theme> に反映する。「OS に合わせる」は OS の切り替えに追従する */
export function useApplyTheme(pref: ThemePreference): void {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const resolved = pref === 'system' ? (media.matches ? 'dark' : 'light') : pref
      document.documentElement.dataset['theme'] = resolved
    }
    apply()
    if (pref !== 'system') return
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [pref])
}

/** いま表示しているテーマ（<html data-theme> の値）。エディタなど、CSS 変数を使えない部品のため */
export function useResolvedTheme(): 'dark' | 'light' {
  const read = () => (document.documentElement.dataset['theme'] === 'light' ? 'light' : 'dark')
  const [theme, setTheme] = useState<'dark' | 'light'>(read)
  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(read()))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme']
    })
    return () => observer.disconnect()
  }, [])
  return theme
}
