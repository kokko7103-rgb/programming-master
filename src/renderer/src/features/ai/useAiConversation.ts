import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '../../lib/api'
import type { AiAskInput, AiStreamEvent, AiTargetState } from '@shared/ai'

export interface AiTurn {
  /** 何を聞いたか（画面に出す） */
  label: string
  text: string
  phase: 'waiting' | 'streaming' | 'done' | 'error'
  stopReason?: 'end' | 'max_tokens' | 'canceled'
  error?: string
}

/**
 * AI 講師への 1 回の問い合わせと、少しずつ届く回答。
 * 新しく聞くと前の回答は止まる（main でも止める）。画面を離れたら止める。
 */
export function useAiConversation(onDone?: (state: AiTargetState) => void) {
  const [turn, setTurn] = useState<AiTurn | null>(null)
  const requestId = useRef<string | null>(null)
  const active = useRef(false)
  /** ai:ask の応答より先に届いた通知（ID が分かるまで取っておく） */
  const early = useRef<AiStreamEvent[]>([])
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  const apply = useCallback((e: AiStreamEvent) => {
    switch (e.type) {
      case 'delta':
        setTurn((t) => t && { ...t, text: t.text + e.text, phase: 'streaming' })
        break
      case 'reset':
        setTurn((t) => t && { ...t, text: '' })
        break
      case 'done':
        active.current = false
        setTurn((t) => t && { ...t, phase: 'done', stopReason: e.stopReason })
        doneRef.current?.(e.state)
        break
      case 'error':
        active.current = false
        setTurn((t) => t && { ...t, phase: 'error', error: e.message })
        break
    }
  }, [])

  useEffect(() => {
    const off = api.onAiEvent((e) => {
      if (requestId.current === null) {
        if (active.current) early.current.push(e)
        return
      }
      if (e.requestId === requestId.current) apply(e)
    })
    return () => {
      off()
      if (active.current && requestId.current) void api.cancelAi(requestId.current).catch(() => {})
    }
  }, [apply])

  const ask = useCallback(
    async (label: string, input: AiAskInput) => {
      requestId.current = null
      early.current = []
      active.current = true
      setTurn({ label, text: '', phase: 'waiting' })
      try {
        const r = await api.askAi(input)
        requestId.current = r.requestId
        const pending = early.current.filter((e) => e.requestId === r.requestId)
        early.current = []
        pending.forEach(apply)
      } catch (e) {
        active.current = false
        setTurn((t) => t && { ...t, phase: 'error', error: errorMessage(e) })
      }
    },
    [apply]
  )

  const stop = useCallback(() => {
    if (requestId.current && active.current) void api.cancelAi(requestId.current).catch(() => {})
  }, [])

  const busy = turn?.phase === 'waiting' || turn?.phase === 'streaming'
  return { turn, ask, stop, busy, clear: () => setTurn(null) }
}
