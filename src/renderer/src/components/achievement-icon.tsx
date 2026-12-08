import {
  BookOpen,
  Bug,
  CalendarCheck,
  Clock,
  Code,
  Flame,
  Footprints,
  GraduationCap,
  Hammer,
  Languages,
  ListChecks,
  Medal,
  RotateCcw,
  Sparkles,
  Star,
  Target,
  Trophy,
  type LucideIcon
} from 'lucide-react'
import type { AchievementIcon as IconName } from '@shared/types'

/** content/achievements.yaml の icon 名と、lucide のアイコンの対応 */
const ICONS: Record<IconName, LucideIcon> = {
  footprints: Footprints,
  'book-open': BookOpen,
  languages: Languages,
  code: Code,
  bug: Bug,
  'list-checks': ListChecks,
  target: Target,
  'rotate-ccw': RotateCcw,
  'graduation-cap': GraduationCap,
  flame: Flame,
  medal: Medal,
  clock: Clock,
  'calendar-check': CalendarCheck,
  star: Star,
  trophy: Trophy,
  sparkles: Sparkles,
  hammer: Hammer
}

export function AchievementIcon({
  name,
  size = 20,
  className
}: {
  name: IconName
  size?: number
  className?: string
}) {
  const Icon = ICONS[name] ?? Sparkles
  return <Icon size={size} className={className} aria-hidden />
}
