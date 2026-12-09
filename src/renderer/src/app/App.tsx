import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { ErrorState, LoadingState } from '../components/ui'
import { ActivityTracker } from '../lib/activity'
import { errorMessage } from '../lib/api'
import { useActiveProfile } from '../lib/queries'
import { useApplyTheme } from '../lib/theme'
import { AchievementsPage } from '../features/achievements/AchievementsPage'
import { CourseDetailPage } from '../features/courses/CourseDetailPage'
import { CoursesPage } from '../features/courses/CoursesPage'
import { HomePage } from '../features/home/HomePage'
import { LessonPage } from '../features/lesson/LessonPage'
import { ExercisePage } from '../features/exercises/ExercisePage'
import { ExercisesPage } from '../features/exercises/ExercisesPage'
import { OnboardingPage } from '../features/onboarding/OnboardingPage'
import { ProgressPage } from '../features/progress/ProgressPage'
import { FreeProjectPage } from '../features/projects/FreeProjectPage'
import { GuidedProjectPage } from '../features/projects/GuidedProjectPage'
import { ProjectsPage } from '../features/projects/ProjectsPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { NotFoundPage } from './NotFoundPage'
import { RewardToasts } from './RewardToasts'
import { Sidebar } from './Sidebar'

// コードエディタ（Monaco）は大きいので、使う画面を開いたときに読み込む
const PlaygroundPage = lazy(() =>
  import('../features/playground/PlaygroundPage').then((m) => ({ default: m.PlaygroundPage }))
)
const AiPracticePage = lazy(() =>
  import('../features/ai/AiPracticePage').then((m) => ({ default: m.AiPracticePage }))
)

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
            <Suspense fallback={<LoadingState />}>
              <Routes>
                <Route path="/" element={<HomePage profile={profile.data} />} />
                <Route path="/courses" element={<CoursesPage />} />
                <Route path="/courses/:courseId" element={<CourseDetailPage />} />
                <Route path="/lessons/:lessonId" element={<LessonPage />} />
                <Route path="/playground" element={<Navigate to="/playground/python" replace />} />
                <Route path="/playground/:language" element={<PlaygroundPage />} />
                <Route path="/exercises" element={<ExercisesPage />} />
                <Route path="/exercises/:questionId" element={<ExercisePage />} />
                <Route path="/exercises/ai/:id" element={<AiPracticePage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/projects/guided/:projectId" element={<GuidedProjectPage />} />
                <Route path="/projects/mine/:userProjectId" element={<FreeProjectPage />} />
                <Route path="/progress" element={<ProgressPage profile={profile.data} />} />
                <Route path="/achievements" element={<AchievementsPage profile={profile.data} />} />
                <Route path="/settings" element={<SettingsPage profile={profile.data} />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </main>
        </div>
        <RewardToasts />
      </ActivityTracker>
    </HashRouter>
  )
}
