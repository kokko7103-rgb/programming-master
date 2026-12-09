import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  CircleCheck,
  CircleX,
  Clock,
  Copy,
  Download,
  Eye,
  Lightbulb,
  PartyPopper,
  Play,
  RotateCcw,
  Signal
} from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { NotFoundPage } from '../../app/NotFoundPage'
import { Page } from '../../app/Page'
import { Button, Card, cx, ErrorState, LanguageMark, LoadingState, Tag } from '../../components/ui'
import { OutputPanel } from '../../components/workbench/OutputPanel'
import { TestResultList } from '../../components/workbench/TestResultList'
import { useStudyLanguage } from '../../lib/activity'
import { api, ApiError, errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import { invalidateLearningStats, projectKeys, useGuidedProject } from '../../lib/queries'
import { pullRewards } from '../../lib/rewards'
import { useCodeRun, type CodeRunState } from '../../runners'
import { useAiSource } from '../ai/ai-source'
import { AiPanel } from '../ai/AiPanel'
import { useProjectFiles, type ProjectFiles } from './useProjectFiles'
import type { ProjectTab } from './ProjectWorkspace'
import { XP_RULES } from '@shared/gamification'
import type { CodeFile, RunResult, TestResult } from '@shared/runner-types'
import type { ProjectCheckOutcome, ProjectView, UserProjectDetail } from '@shared/types'

// コードエディタ（Monaco）は大きいので、作業を始めたときに読み込む
const ProjectWorkspace = lazy(() =>
  import('./ProjectWorkspace').then((m) => ({ default: m.ProjectWorkspace }))
)

export function GuidedProjectPage() {
  const { projectId = '' } = useParams()
  const query = useGuidedProject(projectId)

  if (query.isPending) return <LoadingState />
  if (query.isError) {
    if (
      query.error instanceof ApiError &&
      (query.error.code === 'NOT_FOUND' || query.error.code === 'INVALID_INPUT')
    ) {
      return <NotFoundPage />
    }
    return (
      <Page>
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Page>
    )
  }
  const { project, record } = query.data
  if (!record) return <ProjectIntro project={project} />
  return <GuidedProject key={record.id} project={project} initial={record} />
}

// ---------- 始める前：概要 ----------

function ProjectIntro({ project }: { project: ProjectView }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useStudyLanguage(project.language)

  const start = async () => {
    setBusy(true)
    setError(null)
    try {
      const record = await api.startProject(project.id)
      qc.setQueryData(projectKeys.guided(project.id), { project, record })
      void qc.invalidateQueries({ queryKey: projectKeys.overview })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <Page>
      <div className="mx-auto max-w-[780px] space-y-6">
        <BackLink />
        <header className="flex items-start gap-4">
          <LanguageMark language={project.language} size={52} />
          <div className="min-w-0">
            <div className="text-[13px] text-muted">
              {LANGUAGE_META[project.language].label} のプロジェクト
            </div>
            <h1 className="text-[26px] leading-tight font-bold text-text">{project.title}</h1>
            <p className="mt-1 text-[14.5px] text-body">{project.summary}</p>
            <ProjectMeta project={project} />
          </div>
        </header>

        <Card className="p-6">
          {/* 教材（ビルド時に検証済み）の HTML */}
          <div
            className="lesson-prose"
            dangerouslySetInnerHTML={{ __html: project.overviewHtml }}
          />
        </Card>

        <Requires project={project} />

        <Card className="p-6">
          <h2 className="text-[15px] font-bold text-text">作り方の手順</h2>
          <ol className="mt-3 space-y-2">
            {project.steps.map((s, i) => (
              <li key={s.id} className="flex items-center gap-3 text-[14.5px] text-body">
                <StepNumber n={i + 1} />
                {s.title}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-[13.5px] text-muted">
            手順ごとに「確かめる」を押すと、そこまでのコードをテストで確かめます。最後の手順まで合格したら完成です（
            {XP_RULES.projectCompleted} XP）。
          </p>
        </Card>

        {error && (
          <p role="alert" className="text-[14px] text-danger">
            {error}
          </p>
        )}
        <Button onClick={() => void start()} disabled={busy} className="h-11 px-6">
          <Play size={16} aria-hidden /> このプロジェクトを始める
        </Button>
      </div>
    </Page>
  )
}

function BackLink() {
  return (
    <Link
      to="/projects"
      className="inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-text"
    >
      <ArrowLeft size={15} aria-hidden /> プロジェクト一覧
    </Link>
  )
}

function ProjectMeta({ project }: { project: ProjectView }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
      <span className="inline-flex items-center gap-1">
        <Signal size={14} aria-hidden /> 難しさ {project.difficulty} / 5
      </span>
      <span className="inline-flex items-center gap-1">
        <Clock size={14} aria-hidden /> 約 {project.estimatedMinutes} 分
      </span>
      <span>手順 {project.stepCount} つ</span>
    </div>
  )
}

function Requires({ project, compact = false }: { project: ProjectView; compact?: boolean }) {
  if (project.requires.length === 0) return null
  const list = (
    <ul className={cx('space-y-1.5', compact ? 'mt-2' : 'mt-3')}>
      {project.requires.map((l) => (
        <li key={l.id}>
          <Link
            to={`/lessons/${l.id}`}
            className="inline-flex items-center gap-2 text-[14px] text-accent hover:underline"
          >
            <BookOpen size={15} aria-hidden /> {l.title}
          </Link>
        </li>
      ))}
    </ul>
  )
  if (compact) {
    return (
      <div>
        <h3 className="text-[13.5px] font-bold text-text">必要な知識</h3>
        {list}
      </div>
    )
  }
  return (
    <Card className="p-6">
      <h2 className="text-[15px] font-bold text-text">必要な知識</h2>
      <p className="mt-1 text-[13.5px] text-muted">
        分からないところがあれば、作りながらこれらのレッスンを見直しましょう。
      </p>
      {list}
    </Card>
  )
}

function StepNumber({ n, passed = false }: { n: number; passed?: boolean }) {
  if (passed) return <CircleCheck size={24} className="shrink-0 text-success" aria-label="合格" />
  return (
    <span
      className="grid size-6 shrink-0 place-items-center rounded-full border border-line-strong font-mono text-[12.5px] font-bold text-muted"
      aria-hidden
    >
      {n}
    </span>
  )
}

// ---------- 制作中 ----------

interface LastCheck {
  stepId: string
  tests: TestResult[]
  steps: ProjectCheckOutcome['steps']
  completedNow: boolean
}

function GuidedProject({ project, initial }: { project: ProjectView; initial: UserProjectDetail }) {
  const qc = useQueryClient()
  const [detail, setDetail] = useState(initial)
  const pf = useProjectFiles(initial.id, initial.files)
  const runner = useCodeRun(project.language)
  const [tab, setTab] = useState<ProjectTab>('check')
  const [checking, setChecking] = useState<string | null>(null)
  const [lastCheck, setLastCheck] = useState<LastCheck | null>(null)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  useStudyLanguage(project.language)
  const aiSource = useAiSource()
  const files = pf.files
  useEffect(() => aiSource.setFiles(() => files), [aiSource, files])
  useEffect(() => aiSource.setRun(runner.result), [aiSource, runner.result])
  // AI 講師には、まだ合格していない最初の手順について聞く（すべて合格したら手順は指定しない）
  const aiStepId = project.steps.find((s) => !detail.steps[s.id])?.id ?? null

  const readonlyPaths = project.files.filter((f) => f.readonly).map((f) => f.path)

  const apply = useCallback(
    (next: UserProjectDetail) => {
      setDetail(next)
      qc.setQueryData(projectKeys.guided(project.id), { project, record: next })
      void qc.invalidateQueries({ queryKey: projectKeys.overview })
    },
    [qc, project]
  )

  const check = async (stepId: string) => {
    if (runner.running) return
    setTab('check')
    setChecking(stepId)
    setCheckError(null)
    setLastCheck(null)
    setNotice(null)
    const files = pf.files
    const index = project.steps.findIndex((s) => s.id === stepId)
    try {
      let result: RunResult
      let outcome: ProjectCheckOutcome | null = null
      if (project.language === 'java') {
        const box: { outcome: ProjectCheckOutcome | null } = { outcome: null }
        result = await runner.track(async () => {
          const r = await api.checkJavaProject(detail.id, stepId, files)
          box.outcome = r.outcome
          return r.result
        })
        outcome = box.outcome
      } else {
        result = await runner.run({
          language: project.language,
          files,
          entry: project.entry,
          stdin: project.stdin,
          tests: project.steps.slice(0, index + 1).flatMap((s) => s.tests)
        })
        if (result.status !== 'unavailable' && result.status !== 'internal_error') {
          outcome = await api.recordProjectCheck({
            userProjectId: detail.id,
            stepId,
            files,
            result: {
              status: result.status,
              tests: (result.tests ?? []).map((t) => ({ id: t.id, passed: t.passed })),
              durationMs: Math.round(result.durationMs)
            }
          })
        }
      }
      if (!outcome) {
        // 実行環境の問題は、結果として記録しない
        setCheckError(result.notice ?? '実行環境を準備できなかったため、確かめられませんでした。')
        return
      }
      apply(outcome.project)
      setLastCheck({
        stepId,
        tests: result.tests ?? [],
        steps: outcome.steps,
        completedNow: outcome.completedNow
      })
      if (outcome.completedNow) {
        invalidateLearningStats(qc)
        void pullRewards()
      }
    } catch (e) {
      setCheckError(errorMessage(e))
    } finally {
      setChecking(null)
    }
  }

  const reset = async () => {
    if (
      !window.confirm(
        '最初のコードに戻して、確かめた結果も消しますか？書いたコードは消えます（完成の記録と XP はそのまま残ります）。'
      )
    ) {
      return
    }
    try {
      await pf.flush()
      const next = await api.resetProject(detail.id)
      pf.load(next.files)
      apply(next)
      setLastCheck(null)
      setCheckError(null)
      runner.clear()
    } catch (e) {
      setNotice(errorMessage(e))
    }
  }

  const exportFiles = async () => {
    setNotice(null)
    try {
      await pf.flush()
      const r = await api.exportProject(detail.id)
      if (r) setNotice(`書き出しました：${r.path}`)
    } catch (e) {
      setNotice(errorMessage(e))
    }
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(340px,38%)_minmax(0,1fr)]">
      <aside
        className="min-h-0 overflow-y-auto border-r border-line"
        aria-label="プロジェクトの手順"
      >
        <StepsPanel
          project={project}
          detail={detail}
          pf={pf}
          checking={checking}
          busy={runner.running}
          lastCheck={lastCheck}
          onCheck={(id) => void check(id)}
          onDetail={apply}
        />
        <div className="px-5 pb-5">
          <AiPanel
            target={{ type: 'project', userProjectId: detail.id, stepId: aiStepId }}
            source={aiSource}
          />
        </div>
      </aside>
      <Suspense fallback={<LoadingState label="エディタを準備しています…" />}>
        <ProjectWorkspace
          scope={detail.id}
          language={project.language}
          entry={project.entry}
          pf={pf}
          runner={runner}
          readonlyPaths={readonlyPaths}
          initialStdin={project.stdin}
          toolbar={
            <>
              {notice && (
                <span
                  className="max-w-[320px] truncate text-[12.5px] text-muted"
                  title={notice}
                  role="status"
                >
                  {notice}
                </span>
              )}
              <Button variant="ghost" className="h-8 px-2.5" onClick={() => void reset()}>
                <RotateCcw size={15} aria-hidden /> やり直す
              </Button>
              <Button
                variant="ghost"
                className="h-8 px-2.5"
                onClick={() => void exportFiles()}
                title="フォルダに書き出す"
              >
                <Download size={15} aria-hidden /> 書き出す
              </Button>
            </>
          }
          check={{
            tab,
            onTab: setTab,
            content: (
              <CheckResults
                project={project}
                runner={runner}
                checking={checking}
                lastCheck={lastCheck}
                error={checkError}
              />
            )
          }}
        />
      </Suspense>
    </div>
  )
}

function StepsPanel({
  project,
  detail,
  pf,
  checking,
  busy,
  lastCheck,
  onCheck,
  onDetail
}: {
  project: ProjectView
  detail: UserProjectDetail
  pf: ProjectFiles
  checking: string | null
  busy: boolean
  lastCheck: LastCheck | null
  onCheck: (stepId: string) => void
  onDetail: (d: UserProjectDetail) => void
}) {
  const passed = project.steps.filter((s) => detail.steps[s.id]).length
  const firstOpen = project.steps.find((s) => !detail.steps[s.id])?.id ?? null
  const [open, setOpen] = useState<string | null>(firstOpen)
  const completed = detail.status === 'completed'

  return (
    <div className="space-y-5 p-5">
      <div className="space-y-3">
        <BackLink />
        <div className="flex items-start gap-3">
          <LanguageMark language={project.language} size={40} />
          <div className="min-w-0 flex-1">
            <h1 className="text-[19px] leading-snug font-bold text-text">{project.title}</h1>
            <p className="text-[13px] text-muted tabular-nums">
              確かめた手順 {passed} / {project.steps.length}
            </p>
          </div>
          {completed && (
            <Tag tone="accent">
              <CircleCheck size={13} className="mr-1" aria-hidden /> 完成
            </Tag>
          )}
        </div>
      </div>

      {lastCheck?.completedNow && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-success/40 bg-success-soft p-4"
          data-testid="project-completed"
        >
          <PartyPopper size={22} className="shrink-0 text-success" aria-hidden />
          <div>
            <p className="font-bold text-success">完成しました！</p>
            <p className="mt-0.5 text-[13.5px] text-body">
              すべての手順のテストに合格しました。下の「自分で確かめる」も見直して、作品を仕上げましょう。
            </p>
          </div>
        </div>
      )}

      <details className="group rounded-xl border border-line bg-card">
        <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-[14px] font-bold text-text">
          プロジェクトの概要
          <ChevronDown size={16} className="transition group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-4 border-t border-line px-4 py-4">
          <div
            className="lesson-prose text-[14px]"
            dangerouslySetInnerHTML={{ __html: project.overviewHtml }}
          />
          <Requires project={project} compact />
        </div>
      </details>

      <ol className="space-y-3" aria-label="手順">
        {project.steps.map((step, i) => {
          const isOpen = open === step.id
          const ok = detail.steps[step.id] === true
          const failedNow = lastCheck?.steps.find((s) => s.id === step.id)?.passed === false
          return (
            <li key={step.id}>
              <Card className={cx('overflow-hidden', isOpen && 'border-line-strong')}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : step.id)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left"
                  data-testid={`step-${step.id}`}
                >
                  <StepNumber n={i + 1} passed={ok} />
                  <span className="min-w-0 flex-1 text-[14.5px] font-bold text-text">
                    {step.title}
                  </span>
                  {failedNow && <CircleX size={16} className="text-danger" aria-label="不合格" />}
                  <ChevronDown
                    size={16}
                    className={cx('text-muted transition', isOpen && 'rotate-180')}
                    aria-hidden
                  />
                </button>
                {isOpen && (
                  <div className="space-y-4 border-t border-line px-4 py-4">
                    <div
                      className="lesson-prose text-[14px]"
                      dangerouslySetInnerHTML={{ __html: step.bodyHtml }}
                    />
                    <Hints hints={step.hintsHtml} />
                    <Button
                      onClick={() => onCheck(step.id)}
                      disabled={busy}
                      className="w-full"
                      data-testid="check-step"
                    >
                      {checking === step.id ? (
                        '確かめています…'
                      ) : (
                        <>
                          <CircleCheck size={16} aria-hidden />
                          {i === 0 ? 'この手順を確かめる' : `手順 1〜${i + 1} を確かめる`}
                        </>
                      )}
                    </Button>
                  </div>
                )}
              </Card>
            </li>
          )
        })}
      </ol>

      <SelfCheck project={project} detail={detail} onDetail={onDetail} />
      <Solution project={project} detail={detail} pf={pf} onDetail={onDetail} />
    </div>
  )
}

function Hints({ hints }: { hints: string[] }) {
  const [shown, setShown] = useState(0)
  if (hints.length === 0) return null
  return (
    <div className="space-y-2">
      {hints.slice(0, shown).map((h, i) => (
        <div key={i} className="flex gap-2 rounded-lg bg-raised px-3 py-2.5">
          <Lightbulb size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />
          <div className="lesson-prose text-[13.5px]" dangerouslySetInnerHTML={{ __html: h }} />
        </div>
      ))}
      {shown < hints.length && (
        <Button variant="ghost" className="h-8 px-2.5" onClick={() => setShown(shown + 1)}>
          <Lightbulb size={15} aria-hidden /> ヒント {shown + 1} を見る
        </Button>
      )}
    </div>
  )
}

function SelfCheck({
  project,
  detail,
  onDetail
}: {
  project: ProjectView
  detail: UserProjectDetail
  onDetail: (d: UserProjectDetail) => void
}) {
  const [error, setError] = useState<string | null>(null)
  if (project.checklist.length === 0) return null
  const toggle = async (index: number, checked: boolean) => {
    setError(null)
    try {
      onDetail(await api.setProjectSelfCheck(detail.id, index, checked))
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  return (
    <Card className="p-4">
      <h2 className="text-[14px] font-bold text-text">自分で確かめる</h2>
      <p className="mt-0.5 text-[12.5px] text-muted">
        テストでは確かめられないことです。できたらチェックしましょう（完成の判定には使いません）。
      </p>
      <ul className="mt-3 space-y-2">
        {project.checklist.map((item, i) => (
          <li key={i}>
            <label className="flex cursor-pointer items-start gap-2.5 text-[14px] text-body">
              <input
                type="checkbox"
                checked={detail.selfChecks[i] === true}
                onChange={(e) => void toggle(i, e.target.checked)}
                className="mt-1 size-4 accent-[var(--accent)]"
              />
              {/* 教材（ビルド時に検証済み）の HTML */}
              <span dangerouslySetInnerHTML={{ __html: item }} />
            </label>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </Card>
  )
}

function Solution({
  project,
  detail,
  pf,
  onDetail
}: {
  project: ProjectView
  detail: UserProjectDetail
  pf: ProjectFiles
  onDetail: (d: UserProjectDetail) => void
}) {
  const [files, setFiles] = useState<CodeFile[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const readonly = new Set(project.files.filter((f) => f.readonly).map((f) => f.path))

  const show = async () => {
    if (
      detail.status !== 'completed' &&
      !detail.solutionViewed &&
      !window.confirm(
        `完成する前に完成例を見ると、完成したときにもらえる XP が ${XP_RULES.projectCompleted} から ${XP_RULES.projectCompletedAfterSolution} に減ります。完成例を見ますか？`
      )
    ) {
      return
    }
    setError(null)
    try {
      const r = await api.getProjectSolution(detail.id)
      setFiles(r.files)
      if (!detail.solutionViewed && detail.status !== 'completed') {
        onDetail({ ...detail, solutionViewed: true })
      }
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Card className="p-4">
      <h2 className="text-[14px] font-bold text-text">完成例</h2>
      {!files ? (
        <>
          <p className="mt-0.5 text-[12.5px] text-muted">
            どうしても進めないときや、完成した後に自分のコードと比べたいときに見ましょう。
          </p>
          <Button variant="secondary" className="mt-3 h-9" onClick={() => void show()}>
            <Eye size={15} aria-hidden /> 完成例を見る
          </Button>
        </>
      ) : (
        <div className="mt-3 space-y-3" data-testid="project-solution">
          {files.map((f) => (
            <div key={f.path}>
              <div className="mb-1 flex items-center gap-2 font-mono text-[12.5px] text-muted">
                {f.path}
                {!readonly.has(f.path) && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded border border-line px-1.5 py-0.5 font-sans text-[12px] hover:bg-raised"
                    onClick={() => {
                      if (
                        window.confirm(
                          '完成例のコードをエディタに入れますか？今のコードは置き換わります。'
                        )
                      ) {
                        void pf.replace(
                          pf.files.map((x) =>
                            x.path === f.path ? { ...x, content: f.content } : x
                          )
                        )
                      }
                    }}
                  >
                    <Copy size={12} aria-hidden /> エディタに入れる
                  </button>
                )}
              </div>
              <pre className="max-h-80 overflow-auto rounded-lg bg-code-bg p-3 font-mono text-[12.5px] text-text">
                {f.content}
              </pre>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </Card>
  )
}

function CheckResults({
  project,
  runner,
  checking,
  lastCheck,
  error
}: {
  project: ProjectView
  runner: CodeRunState
  checking: string | null
  lastCheck: LastCheck | null
  error: string | null
}) {
  if (checking) {
    return (
      <p className="p-3 text-[13.5px] text-muted" role="status">
        確かめています…
      </p>
    )
  }
  if (error) {
    return (
      <p role="alert" className="p-3 text-[13.5px] text-danger">
        {error}
      </p>
    )
  }
  if (!lastCheck) {
    return (
      <p className="p-3 text-[13.5px] text-muted">
        左の手順の「確かめる」を押すと、その手順までのコードをテストで確かめます。
      </p>
    )
  }
  const result = runner.result
  return (
    <div className="space-y-4 p-3" data-testid="check-results">
      {/* テストまで進めなかったとき（コンパイルエラーなど）は、その内容を出す */}
      {result && result.status !== 'ok' && result.diagnostics.length > 0 && (
        <OutputPanel
          running={false}
          live={{ stdout: '', stderr: '' }}
          result={result}
          className="max-h-72 rounded-lg border border-line"
        />
      )}
      {lastCheck.steps.map((s) => {
        const step = project.steps.find((x) => x.id === s.id)
        const tests = lastCheck.tests.filter((t) => t.id.startsWith(`${s.id}.`))
        return (
          <section key={s.id} aria-label={step?.title}>
            <h3
              className={cx(
                'mb-2 flex items-center gap-1.5 text-[13.5px] font-bold',
                s.passed ? 'text-success' : 'text-danger'
              )}
            >
              {s.passed ? <CircleCheck size={15} aria-hidden /> : <CircleX size={15} aria-hidden />}
              手順 {project.steps.findIndex((x) => x.id === s.id) + 1}：{step?.title}
            </h3>
            {tests.length > 0 ? (
              <TestResultList tests={tests} />
            ) : (
              <p className="text-[13px] text-muted">テストを実行できませんでした。</p>
            )}
          </section>
        )
      })}
    </div>
  )
}
