import { useMutation } from '@tanstack/react-query'
import { Check, KeyRound, ShieldCheck, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Button, Tag } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { useAiSetting, useAiStatus } from '../../lib/queries'

/** AI 講師の設定。何をどこに送るかを先に示し、同意と API キーの登録があって初めて使えるようにする */
export function AiSettings() {
  const status = useAiStatus()
  const consent = useAiSetting((consented: boolean) => api.setAiConsent(consented))
  const save = useAiSetting((key: string) => api.saveAiKey(key))
  const remove = useAiSetting(() => api.deleteAiKey())
  const test = useMutation({ mutationFn: api.testAiKey })
  const [key, setKey] = useState('')
  // 保存が終わるまでの間も、押した状態を表示する
  const [consentDraft, setConsentDraft] = useState<boolean | null>(null)

  if (status.isPending) return <p className="text-[14px] text-muted">確認しています…</p>
  if (status.isError) {
    return (
      <p role="alert" className="text-[14px] text-danger">
        {errorMessage(status.error)}
      </p>
    )
  }
  const s = status.data
  const error = consent.error ?? save.error ?? remove.error

  return (
    <div className="space-y-5" data-testid="ai-settings">
      <div className="flex flex-wrap items-center gap-2 text-[14px]">
        <span className="text-muted">使う AI：</span>
        <span className="font-bold text-text">{s.provider}</span>
        <span className="font-mono text-[12.5px] text-muted">{s.model}</span>
        {s.fake && <Tag tone="warning">テスト用の仮の AI</Tag>}
        {s.consented && s.hasKey ? <Tag tone="accent">使えます</Tag> : <Tag>まだ使えません</Tag>}
      </div>

      <div className="rounded-lg border border-line p-4 text-[13.5px] leading-relaxed text-body">
        <h3 className="mb-1.5 font-bold text-text">AI に送る内容</h3>
        <p>
          AI 講師のボタンを押したときだけ、次の内容を {s.provider} に送ります。送った内容は、AI
          が回答を作るために使われます。
        </p>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
          <li>問題文・公開されているテストケース（隠しテストの中身は送りません）</li>
          <li>エディタのコード、直前の実行結果とエラー、採点の合否</li>
          <li>書いた質問と、これまでに学んだレッスンの名前と目標</li>
          <li>学習アドバイスでは、正答率などの集計（コードは送りません）</li>
        </ul>
        <p className="mt-1.5">
          名前などのプロフィールは送りません。この PC
          の中では、質問と回答の文章を保存しません（使った回数だけを記録します）。
        </p>
        <p className="mt-1.5">
          利用料金は、登録した API キーの Anthropic のアカウントに請求されます。API キーは Claude
          Console（console.anthropic.com）で作成できます。
        </p>
      </div>

      <label className="flex items-start gap-2.5 text-[14px]">
        <input
          type="checkbox"
          checked={consentDraft ?? s.consented}
          onChange={(e) => {
            setConsentDraft(e.target.checked)
            consent.mutate(e.target.checked, { onSettled: () => setConsentDraft(null) })
          }}
          disabled={consent.isPending}
          className="mt-1 size-4 accent-[var(--accent)]"
        />
        <span>
          <span className="font-bold text-text">上の内容を確認し、AI 講師を使います</span>
          <span className="block text-[12.5px] text-muted">
            この設定と API キーは、この PC のすべてのプロフィールで共通です。
          </span>
        </span>
      </label>

      <div className="space-y-2">
        <div className="flex items-center gap-2 text-[14.5px] font-bold text-text">
          <KeyRound size={16} aria-hidden /> API キー
          {s.hasKey && <Tag tone="accent">登録済み</Tag>}
        </div>
        {s.keyStorage === 'unavailable' && (
          <p role="alert" className="text-[13px] text-danger">
            この PC では API キーを安全に保存できないため、登録できません。
          </p>
        )}
        {s.keyStorage === 'basic' && (
          <p className="flex items-start gap-1.5 text-[13px] text-warning">
            <TriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden />
            この PC では OS
            の鍵の保管の仕組みを使えないため、簡易的な暗号化で保存します。ほかの人と共有している PC
            では登録しないでください。
          </p>
        )}
        {s.hasKey ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => test.mutate()} disabled={test.isPending}>
              <ShieldCheck size={16} aria-hidden />
              {test.isPending ? '確かめています…' : '接続を確かめる'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                if (window.confirm('API キーを削除しますか？')) {
                  test.reset()
                  remove.mutate(undefined)
                }
              }}
              disabled={remove.isPending}
            >
              <Trash2 size={16} aria-hidden /> 削除
            </Button>
            {test.isSuccess && (
              <span role="status" className="text-[13px] text-success">
                <Check size={14} className="mr-1 inline" aria-hidden />
                つながりました
              </span>
            )}
            {test.isError && (
              <span role="alert" className="text-[13px] text-danger">
                {errorMessage(test.error)}
              </span>
            )}
          </div>
        ) : (
          s.keyStorage !== 'unavailable' && (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!key.trim()) return
                save.mutate(key.trim(), { onSuccess: () => setKey('') })
              }}
            >
              <input
                id="ai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="sk-ant-…"
                aria-label="API キー"
                className="h-10 min-w-[260px] flex-1 rounded-lg border border-line-strong bg-bg px-3 font-mono text-[14px] text-text focus:border-accent focus:outline-none"
              />
              <Button type="submit" disabled={!key.trim() || save.isPending}>
                保存
              </Button>
            </form>
          )
        )}
        <p className="text-[12.5px] text-muted">
          API キーは OS の暗号化機能で暗号化して、この PC
          に保存します。学習データの書き出し（バックアップ）には含めません。
        </p>
      </div>

      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {errorMessage(error)}
        </p>
      )}

      <p className="text-[13px] text-muted tabular-nums">
        今月の利用回数（このプロフィール）：{s.usageThisMonth} 回
      </p>
    </div>
  )
}
