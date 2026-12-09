import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BookOpenCheck,
  Bug,
  Lightbulb,
  Loader2,
  MessageCircleQuestion,
  ScanSearch,
  Sparkles,
  Square,
  WifiOff
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button, cx, Tag } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { keys, useAiStatus } from '../../lib/queries'
import { hasProblem, useAiLastRun, type AiSource } from './ai-source'
import { Markdown } from './Markdown'
import { useAiConversation } from './useAiConversation'
import { useOnline } from './useOnline'
import {
  MAX_AI_CODE_CHARS,
  MAX_AI_QUESTION_LENGTH,
  MAX_HINT_LEVEL,
  type AiAskKind,
  type AiTarget
} from '@shared/ai'

const HINT_LABEL = ['考え方', '問題の箇所', '手順'] as const

/**
 * AI 講師の欄（問題・プロジェクト・コードを試す画面で使う）。
 * ヒントは段階 1 から順に。正解のコードは、解答例を見られる問題で「解答例を解説」を選んだときだけ扱う。
 */
export function AiPanel({
  target,
  source,
  onSolutionViewed,
  bare = false
}: {
  target: AiTarget
  source: AiSource
  /** 「解答例を解説」で解答例を見たことになったとき */
  onSolutionViewed?: () => void
  /** 枠と見出しを付けない（AiDock の中に置くとき） */
  bare?: boolean
}) {
  const qc = useQueryClient()
  const status = useAiStatus()
  const online = useOnline()
  const lastRun = useAiLastRun(source)
  const targetKey = JSON.stringify(target)
  const state = useQuery({
    queryKey: keys.aiTarget(targetKey),
    queryFn: () => api.getAiTargetState(target)
  })
  const [question, setQuestion] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const convo = useAiConversation((s) => {
    qc.setQueryData(keys.aiTarget(targetKey), s)
    void qc.invalidateQueries({ queryKey: keys.aiStatus })
  })

  const ready = status.data?.consented && status.data.hasKey
  const blocked = !ready || !online
  const kinds = state.data?.kinds ?? []
  const hintLevel = state.data?.hintLevel ?? 0
  const busy = convo.busy

  const ask = (
    kind: AiAskKind,
    label: string,
    extra: { level?: number; message?: string } = {}
  ) => {
    setLocalError(null)
    const files = source.files()
    const size = files.reduce((n, f) => n + f.content.length, 0)
    if (size > MAX_AI_CODE_CHARS) {
      setLocalError(
        `コードが長すぎるため AI に送れません（${MAX_AI_CODE_CHARS.toLocaleString()} 文字まで）。`
      )
      return
    }
    if (files.length === 0) {
      setLocalError('コードを読み込めませんでした。少し待ってから試してください。')
      return
    }
    void convo.ask(label, {
      target,
      kind,
      files,
      run: source.lastRun(),
      ...extra
    })
    if (kind === 'answer') onSolutionViewed?.()
  }

  return (
    <section
      aria-label="AI 講師"
      data-testid="ai-panel"
      className={cx(!bare && 'rounded-xl border border-line bg-card p-4')}
    >
      <div className="flex flex-wrap items-center gap-2">
        {!bare && (
          <>
            <Sparkles size={16} className="text-accent" aria-hidden />
            <h2 className="font-bold text-text">AI 講師</h2>
          </>
        )}
        {status.data?.fake && <Tag tone="warning">テスト用の仮の AI</Tag>}
        {hintLevel > 0 && (
          <span className="ml-auto text-[12px] text-muted tabular-nums">
            AI ヒント：段階 {hintLevel} まで見ました
          </span>
        )}
      </div>

      {status.data && !ready && (
        <p className="mt-2 text-[13.5px] text-muted">
          AI 講師を使うには、送る内容の確認と API キーの登録が必要です。
          <Link to="/settings#ai" className="ml-1 font-bold text-accent underline">
            設定を開く
          </Link>
        </p>
      )}
      {ready && !online && (
        <p className="mt-2 flex items-center gap-1.5 text-[13.5px] text-warning" role="status">
          <WifiOff size={15} aria-hidden />
          インターネットに接続されていないため、AI 講師は使えません。
        </p>
      )}
      {state.isError && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {errorMessage(state.error)}
        </p>
      )}

      {kinds.includes('hint') && (
        <div className="mt-3">
          <div className="mb-1.5 text-[12.5px] font-bold text-muted">
            ヒント（段階 1 から順に見られます）
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: MAX_HINT_LEVEL }, (_, i) => i + 1).map((level) => {
              const locked = level > hintLevel + 1
              return (
                <Button
                  key={level}
                  variant="secondary"
                  className="h-8 px-2.5 text-[13px]"
                  disabled={blocked || busy || locked}
                  title={locked ? `先に段階 ${level - 1} のヒントを見てください` : undefined}
                  onClick={() =>
                    ask('hint', `ヒント（段階 ${level}：${HINT_LABEL[level - 1]}）`, { level })
                  }
                >
                  <Lightbulb size={14} aria-hidden />
                  {level} {HINT_LABEL[level - 1]}
                </Button>
              )
            })}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {kinds.includes('error') && (
          <Button
            variant="secondary"
            className="h-8 px-2.5 text-[13px]"
            disabled={blocked || busy || !hasProblem(lastRun)}
            title={
              hasProblem(lastRun) ? undefined : '実行や採点でエラー・不合格が出たときに使えます'
            }
            onClick={() => ask('error', 'エラーの説明')}
          >
            <Bug size={14} aria-hidden /> エラーを説明
          </Button>
        )}
        {kinds.includes('explain') && (
          <Button
            variant="secondary"
            className="h-8 px-2.5 text-[13px]"
            disabled={blocked || busy}
            onClick={() => ask('explain', 'コードの解説')}
          >
            <ScanSearch size={14} aria-hidden /> コードを解説
          </Button>
        )}
        {kinds.includes('answer') && (
          <Button
            variant="secondary"
            className="h-8 px-2.5 text-[13px]"
            disabled={blocked || busy || !!state.data?.answerLockedReason}
            title={state.data?.answerLockedReason ?? undefined}
            onClick={() => ask('answer', '解答例の解説')}
          >
            <BookOpenCheck size={14} aria-hidden /> 解答例を解説
          </Button>
        )}
      </div>
      {kinds.includes('answer') && state.data?.answerLockedReason && (
        <p className="mt-1 text-[12px] text-faint">{state.data.answerLockedReason}</p>
      )}

      {kinds.includes('ask') && (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault()
            const q = question.trim()
            if (!q || blocked || busy) return
            ask('ask', `質問：${q}`, { message: q })
            setQuestion('')
          }}
        >
          <label htmlFor="ai-question" className="text-[12.5px] font-bold text-muted">
            質問する
          </label>
          <div className="mt-1 flex gap-1.5">
            <textarea
              id="ai-question"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={MAX_AI_QUESTION_LENGTH}
              rows={2}
              disabled={blocked}
              placeholder="例：for 文の range(1, 4) は何回くり返しますか？"
              className="min-w-0 flex-1 resize-y rounded-lg border border-line-strong bg-bg px-2.5 py-1.5 text-[13.5px] text-text outline-none focus:border-accent disabled:opacity-50"
            />
            <Button
              type="submit"
              className="h-auto self-stretch px-3 text-[13px]"
              disabled={blocked || busy || !question.trim()}
            >
              <MessageCircleQuestion size={15} aria-hidden /> 送る
            </Button>
          </div>
        </form>
      )}

      {localError && (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {localError}
        </p>
      )}

      {convo.turn && (
        <div className="mt-4 border-t border-line pt-3" data-testid="ai-answer" aria-busy={busy}>
          <div className="mb-1.5 flex items-center gap-2">
            <span className="text-[12.5px] font-bold text-accent">{convo.turn.label}</span>
            {busy && (
              <Button
                variant="ghost"
                className="ml-auto h-7 px-2 text-[12.5px]"
                onClick={convo.stop}
              >
                <Square size={12} aria-hidden /> 止める
              </Button>
            )}
          </div>
          {convo.turn.phase === 'waiting' && (
            <p className="flex items-center gap-1.5 text-[13.5px] text-muted" role="status">
              <Loader2 size={14} className="animate-spin" aria-hidden /> 考えています…
            </p>
          )}
          {convo.turn.text && <Markdown text={convo.turn.text} className="lesson-prose ai-prose" />}
          {convo.turn.phase === 'done' && convo.turn.stopReason === 'max_tokens' && (
            <p className="mt-2 text-[12.5px] text-warning">
              回答が長くなりすぎたため、途中で終わりました。
            </p>
          )}
          {convo.turn.phase === 'done' && convo.turn.stopReason === 'canceled' && (
            <p className="mt-2 text-[12.5px] text-muted">止めました。</p>
          )}
          {convo.turn.phase === 'error' && (
            <p role="alert" className="text-[13.5px] text-danger">
              {convo.turn.error}
            </p>
          )}
        </div>
      )}

      <p className="mt-3 text-[11.5px] text-faint">
        AI の回答は間違うことがあります。おかしいと思ったら、レッスンや解説も確かめましょう。
      </p>
    </section>
  )
}
