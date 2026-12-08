import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import { invalidateLearningStats, keys } from './queries'
import { pullRewards } from './rewards'
import type { Language } from '@shared/types'

/**
 * 学習時間（アクティブ時間）の計測。
 * ウィンドウが表示・選択されていて、直近 3 分以内に操作があった時間だけを数え、1 分ごとに main へ送る。
 */
const TICK_MS = 15_000
const IDLE_MS = 3 * 60_000
const FLUSH_MS = 60_000

const StudyLanguageContext = createContext<(lang: Language | null) => void>(() => {})

/** 画面が「どの言語を学んでいるか」を計測に伝える（レッスン画面で使う） */
export function useStudyLanguage(lang: Language | null): void {
  const set = useContext(StudyLanguageContext)
  useEffect(() => {
    set(lang)
    return () => set(null)
  }, [lang, set])
}

export function ActivityTracker({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const qc = useQueryClient()
  const pending = useRef(0)
  const lastInput = useRef(0)
  const languageRef = useRef<Language | null>(null)

  const flush = useCallback(() => {
    const seconds = Math.min(Math.round(pending.current), 300)
    pending.current = 0
    if (!enabled || seconds < 1) return
    api
      .recordActivity({ seconds, language: languageRef.current })
      .then((summary) => {
        qc.setQueryData(keys.activity, summary)
        // 学習時間のミッションや、連続学習の実績が進むことがある
        invalidateLearningStats(qc)
        void pullRewards()
      })
      .catch((e: unknown) => console.warn('学習時間を記録できませんでした', e))
  }, [enabled, qc])

  // 言語が変わる前に、それまでの時間を前の言語として送る
  const changeLanguage = useCallback(
    (lang: Language | null) => {
      if (languageRef.current === lang) return
      flush()
      languageRef.current = lang
    },
    [flush]
  )

  useEffect(() => {
    if (!enabled) return
    lastInput.current = Date.now()
    const onInput = () => {
      lastInput.current = Date.now()
    }
    const events = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'scroll'] as const
    for (const e of events) window.addEventListener(e, onInput, { passive: true, capture: true })

    const tick = window.setInterval(() => {
      const active =
        document.visibilityState === 'visible' &&
        document.hasFocus() &&
        Date.now() - lastInput.current < IDLE_MS
      if (active) pending.current += TICK_MS / 1000
    }, TICK_MS)
    const flusher = window.setInterval(flush, FLUSH_MS)
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', flush)

    return () => {
      for (const e of events) window.removeEventListener(e, onInput, { capture: true })
      window.clearInterval(tick)
      window.clearInterval(flusher)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [enabled, flush])

  return (
    <StudyLanguageContext.Provider value={changeLanguage}>{children}</StudyLanguageContext.Provider>
  )
}
