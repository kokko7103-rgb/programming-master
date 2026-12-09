import { useMutation, useQueryClient } from '@tanstack/react-query'
import { BookOpen, ListChecks, Loader2, Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import { Button, Card, CardTitle } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatRelative } from '../../lib/format'
import { keys, useAiAdvice, useAiStatus } from '../../lib/queries'
import { useOnline } from './useOnline'

/** AI の学習アドバイス（学習の記録の集計を AI に渡し、次に取り組むものを選んでもらう） */
export function AiAdviceCard() {
  const qc = useQueryClient()
  const status = useAiStatus()
  const advice = useAiAdvice()
  const online = useOnline()
  const create = useMutation({
    mutationFn: api.createAiAdvice,
    onSuccess: (a) => {
      qc.setQueryData(keys.aiAdvice, a)
      void qc.invalidateQueries({ queryKey: keys.aiStatus })
    }
  })
  const ready = status.data?.consented && status.data.hasKey
  const a = advice.data

  return (
    <Card className="p-5" as="section">
      <CardTitle
        action={
          <Button
            variant="secondary"
            className="h-8 px-3 text-[13px]"
            disabled={!ready || !online || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? (
              <Loader2 size={14} className="animate-spin" aria-hidden />
            ) : (
              <Sparkles size={14} aria-hidden />
            )}
            {a ? '新しいアドバイスをもらう' : 'アドバイスをもらう'}
          </Button>
        }
      >
        AI の学習アドバイス
      </CardTitle>
      {status.data && !ready && (
        <p className="text-[13px] text-muted">
          使うには
          <Link to="/settings#ai" className="mx-1 font-bold text-accent underline">
            設定
          </Link>
          で AI 講師を有効にしてください。正答率などの集計だけを送ります（コードは送りません）。
        </p>
      )}
      {ready && !online && (
        <p className="text-[13px] text-warning">インターネットに接続されていないため使えません。</p>
      )}
      {create.isPending && (
        <p className="text-[13px] text-muted" role="status">
          学習の記録を読んでいます…
        </p>
      )}
      {create.isError && (
        <p role="alert" className="text-[13px] text-danger">
          {errorMessage(create.error)}
        </p>
      )}
      {a ? (
        <div className="space-y-3" data-testid="ai-advice">
          <p className="text-[14.5px] leading-relaxed text-body">{a.summaryMarkdown}</p>
          {a.items.length > 0 && (
            <ul className="space-y-2">
              {a.items.map((item) => (
                <li key={`${item.kind}:${item.id}`}>
                  <Link
                    to={item.kind === 'lesson' ? `/lessons/${item.id}` : `/exercises/${item.id}`}
                    className="group flex items-start gap-2.5 rounded-lg border border-line p-3 hover:bg-raised"
                  >
                    {item.kind === 'lesson' ? (
                      <BookOpen size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                    ) : (
                      <ListChecks size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
                    )}
                    <span className="min-w-0">
                      <span className="block font-bold text-text group-hover:text-accent">
                        {item.kind === 'lesson' ? 'レッスン' : '問題'}：{item.title}
                      </span>
                      <span className="block text-[12.5px] text-muted">{item.reason}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11.5px] text-faint">
            {formatRelative(a.createdAt)}に作成。AI のアドバイスは参考として使ってください。
          </p>
        </div>
      ) : (
        ready &&
        !create.isPending && (
          <p className="text-[13px] text-muted">
            これまでの学習の記録から、次に取り組むとよいレッスンや問題を AI が選びます。
          </p>
        )
      )}
    </Card>
  )
}
