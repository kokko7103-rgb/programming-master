import { useEffect } from 'react'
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
