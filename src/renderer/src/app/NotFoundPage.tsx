import { ButtonLink } from '../components/ui'

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-8 py-16">
      <h1 className="text-[24px] font-bold text-text">ページが見つかりません</h1>
      <p className="mt-2 text-muted">リンクが古いか、まだ公開されていない教材かもしれません。</p>
      <ButtonLink to="/" className="mt-6">
        ホームへ戻る
      </ButtonLink>
    </div>
  )
}
