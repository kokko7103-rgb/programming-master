import { Circle, CircleCheck, CircleDot } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from '../../components/ui'
import type { QuestionStatus } from '@shared/types'

const META: Record<QuestionStatus, { label: string; icon: ReactNode; pill: string }> = {
  not_attempted: {
    label: '未挑戦',
    icon: <Circle size={17} className="text-faint" aria-hidden />,
    pill: 'bg-raised text-muted'
  },
  attempted: {
    label: '挑戦中',
    icon: <CircleDot size={17} className="text-warning" aria-hidden />,
    pill: 'bg-warning-soft text-warning'
  },
  solved: {
    label: '正解済み',
    icon: <CircleCheck size={17} className="text-success" aria-hidden />,
    pill: 'bg-success-soft text-success'
  }
}

export function QuestionStatusIcon({ status }: { status: QuestionStatus }) {
  return (
    <span className="inline-flex shrink-0" title={META[status].label}>
      {META[status].icon}
      <span className="sr-only">{META[status].label}</span>
    </span>
  )
}

export function QuestionStatusPill({ status }: { status: QuestionStatus }) {
  return (
    <span
      className={cx(
        'inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-bold',
        META[status].pill
      )}
    >
      {META[status].label}
    </span>
  )
}
