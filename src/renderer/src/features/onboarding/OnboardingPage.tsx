import { ProfileForm } from './ProfileForm'

export function OnboardingPage() {
  return (
    <div className="grid min-h-full place-items-center overflow-y-auto px-6 py-10">
      <div className="w-full max-w-[560px]">
        <div className="mb-7 flex items-center gap-3">
          <svg width="36" height="36" viewBox="0 0 26 26" aria-hidden>
            <rect width="26" height="26" rx="7" fill="var(--accent)" />
            <path
              d="M9.5 8 5.5 13l4 5M16.5 8l4 5-4 5"
              fill="none"
              stroke="var(--accent-ink)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div>
            <h1 className="text-[26px] leading-tight font-bold text-text">CODE QUEST へようこそ</h1>
            <p className="text-[14px] text-muted">
              Python・Java・CSS を、読んで・書いて・動かして身につけよう
            </p>
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-card p-7 shadow-[var(--shadow)]">
          <ProfileForm submitLabel="学習をはじめる" />
        </div>
      </div>
    </div>
  )
}
