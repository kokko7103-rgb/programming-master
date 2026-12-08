import { useEffect, type RefObject } from 'react'
import { useNavigate } from 'react-router'
import { playgroundLanguageOf } from '../playground/starters'
import type { PlaygroundLocationState } from '../playground/PlaygroundPage'

/** 教材のコード例の「試す」ボタン：「コードを試す」画面にコードを読み込む（イベント委譲） */
export function useTryCode(containerRef: RefObject<HTMLElement | null>, lessonTitle: string): void {
  const navigate = useNavigate()
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onClick = (e: MouseEvent) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button.try-code')
      if (!button) return
      const figure = button.closest<HTMLElement>('figure')
      const codeLang = figure?.dataset['lang'] ?? ''
      const language = playgroundLanguageOf(codeLang)
      const code = figure?.querySelector('pre code')?.textContent ?? ''
      if (!language) return
      const state: PlaygroundLocationState = { lessonCode: { codeLang, code, lessonTitle } }
      void navigate(`/playground/${language}`, { state })
    }
    el.addEventListener('click', onClick)
    return () => el.removeEventListener('click', onClick)
  }, [containerRef, navigate, lessonTitle])
}
