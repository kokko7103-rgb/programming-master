import { HashRouter, Route, Routes } from 'react-router'
import { ErrorState, LoadingState } from '../components/ui'
import { ActivityTracker } from '../lib/activity'
import { errorMessage } from '../lib/api'
import { useActiveProfile } from '../lib/queries'
import { useApplyTheme } from '../lib/theme'
import { ComingSoonPage } from '../features/coming-soon/ComingSoonPage'
import { CourseDetailPage } from '../features/courses/CourseDetailPage'
import { CoursesPage } from '../features/courses/CoursesPage'
import { HomePage } from '../features/home/HomePage'
import { LessonPage } from '../features/lesson/LessonPage'
import { OnboardingPage } from '../features/onboarding/OnboardingPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { NotFoundPage } from './NotFoundPage'
import { Sidebar } from './Sidebar'

export function App() {
  const profile = useActiveProfile()
  useApplyTheme(profile.data?.settings.theme ?? 'dark')

  if (profile.isPending) return <LoadingState label="CODE QUEST を準備しています…" />
  if (profile.isError) {
    return (
      <div className="mx-auto max-w-xl p-10">
        <ErrorState message={errorMessage(profile.error)} onRetry={() => void profile.refetch()} />
      </div>
    )
  }
  if (!profile.data) return <OnboardingPage />

  return (
    <HashRouter>
      <ActivityTracker enabled>
        <div className="flex h-full">
          <Sidebar profile={profile.data} />
          <main className="min-w-0 flex-1 overflow-y-auto" id="main">
            <Routes>
              <Route path="/" element={<HomePage profile={profile.data} />} />
              <Route path="/courses" element={<CoursesPage />} />
              <Route path="/courses/:courseId" element={<CourseDetailPage />} />
              <Route path="/lessons/:lessonId" element={<LessonPage />} />
              <Route path="/exercises" element={<ComingSoonPage feature="exercises" />} />
              <Route path="/projects" element={<ComingSoonPage feature="projects" />} />
              <Route path="/progress" element={<ComingSoonPage feature="progressAnalytics" />} />
              <Route path="/achievements" element={<ComingSoonPage feature="achievements" />} />
              <Route path="/settings" element={<SettingsPage profile={profile.data} />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </main>
        </div>
      </ActivityTracker>
    </HashRouter>
  )
}
