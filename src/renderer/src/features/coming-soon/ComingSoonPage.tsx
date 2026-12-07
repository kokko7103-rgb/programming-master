import { Page } from '../../app/Page'
import { ButtonLink, PageHeader, PlannedNotice } from '../../components/ui'
import { FEATURES, type FeatureKey } from '@shared/feature-flags'

/** 未実装の機能の画面。何がいつできるようになるかを正直に表示する */
export function ComingSoonPage({ feature }: { feature: FeatureKey }) {
  const f = FEATURES[feature]
  return (
    <Page>
      <PageHeader title={f.title} description="この機能はまだ利用できません。" />
      <div className="max-w-2xl space-y-6">
        <PlannedNotice phase={f.phase} title="できるようになること" items={f.plannedSummary} />
        <p className="text-[14px] text-muted">
          それまでは、学習コースのレッスンで基礎を学んでおきましょう。
        </p>
        <ButtonLink to="/courses" variant="secondary">
          学習コースへ
        </ButtonLink>
      </div>
    </Page>
  )
}
