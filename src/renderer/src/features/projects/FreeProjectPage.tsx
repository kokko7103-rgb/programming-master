import { ArrowLeft, Check, Download, Pencil, Trash2, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { NotFoundPage } from '../../app/NotFoundPage'
import { Page } from '../../app/Page'
import { Button, ErrorState, LanguageMark, LoadingState } from '../../components/ui'
import { useStudyLanguage } from '../../lib/activity'
import { api, ApiError, errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import { projectKeys, useUserProject } from '../../lib/queries'
import { useCodeRun } from '../../runners'
import { useAiSource } from '../ai/ai-source'
import { AiDock } from '../ai/AiDock'
import { AiPanel } from '../ai/AiPanel'
import { useProjectFiles } from './useProjectFiles'
import type { UserProjectDetail } from '@shared/types'

// コードエディタ（Monaco）は大きいので、開いたときに読み込む
const ProjectWorkspace = lazy(() =>
  import('./ProjectWorkspace').then((m) => ({ default: m.ProjectWorkspace }))
)

export function FreeProjectPage() {
  const { userProjectId = '' } = useParams()
  const query = useUserProject(userProjectId)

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
  const detail = query.data
  if (detail.guided && detail.projectId) {
    return <Navigate to={`/projects/guided/${detail.projectId}`} replace />
  }
  return <FreeProject key={detail.id} initial={detail} />
}

function FreeProject({ initial }: { initial: UserProjectDetail }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [detail, setDetail] = useState(initial)
  const pf = useProjectFiles(initial.id, initial.files)
  const runner = useCodeRun(initial.language)
  const [notice, setNotice] = useState<string | null>(null)
  useStudyLanguage(initial.language)
  const aiSource = useAiSource()
  const files = pf.files
  useEffect(() => aiSource.setFiles(() => files), [aiSource, files])
  useEffect(() => aiSource.setRun(runner.result), [aiSource, runner.result])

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

  const remove = async () => {
    if (
      !window.confirm(
        `「${detail.title}」を削除しますか？ファイルもすべて消え、元に戻せません（書き出したファイルは消えません）。`
      )
    ) {
      return
    }
    try {
      await api.deleteProject(detail.id)
      qc.removeQueries({ queryKey: projectKeys.mine(detail.id) })
      void qc.invalidateQueries({ queryKey: projectKeys.overview })
      void navigate('/projects')
    } catch (e) {
      setNotice(errorMessage(e))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-2.5">
        <Link
          to="/projects"
          className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-text"
          title="プロジェクト一覧"
        >
          <ArrowLeft size={15} aria-hidden /> 一覧
        </Link>
        <LanguageMark language={detail.language} size={30} />
        <Title
          detail={detail}
          onRenamed={(next) => {
            setDetail(next)
            qc.setQueryData(projectKeys.mine(next.id), next)
            void qc.invalidateQueries({ queryKey: projectKeys.overview })
          }}
        />
        <span className="text-[12.5px] text-muted">
          {detail.language === 'css' ? 'HTML / CSS' : LANGUAGE_META[detail.language].label} ・
          自由制作
        </span>
        <div className="ml-auto flex items-center gap-2">
          {notice && (
            <span
              className="max-w-[360px] truncate text-[12.5px] text-muted"
              title={notice}
              role="status"
            >
              {notice}
            </span>
          )}
          <Button variant="secondary" className="h-8" onClick={() => void exportFiles()}>
            <Download size={15} aria-hidden /> フォルダに書き出す
          </Button>
          <Button variant="ghost" className="h-8 px-2.5" onClick={() => void remove()}>
            <Trash2 size={15} aria-hidden /> 削除
          </Button>
        </div>
      </header>
      <div className="min-h-0 flex-1">
        <Suspense fallback={<LoadingState label="エディタを準備しています…" />}>
          <ProjectWorkspace
            scope={detail.id}
            language={detail.language}
            entry={detail.entry}
            pf={pf}
            runner={runner}
            editableFiles
            aiDock={
              <AiDock>
                <AiPanel
                  target={{ type: 'project', userProjectId: detail.id, stepId: null }}
                  source={aiSource}
                  bare
                />
              </AiDock>
            }
          />
        </Suspense>
      </div>
    </div>
  )
}

function Title({
  detail,
  onRenamed
}: {
  detail: UserProjectDetail
  onRenamed: (d: UserProjectDetail) => void
}) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(detail.title)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    const title = value.trim()
    if (!title) {
      setError('名前を入力してください')
      return
    }
    try {
      onRenamed(await api.renameProject(detail.id, title))
      setEditing(false)
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  if (!editing) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <h1 className="truncate text-[16px] font-bold text-text">{detail.title}</h1>
        <button
          type="button"
          onClick={() => {
            setValue(detail.title)
            setEditing(true)
          }}
          className="rounded p-1 text-muted hover:bg-raised hover:text-text"
          title="名前を変える"
        >
          <Pencil size={14} aria-label="名前を変える" />
        </button>
      </div>
    )
  }
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <input
        autoFocus
        value={value}
        maxLength={40}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setEditing(false)
        }}
        aria-label="プロジェクトの名前"
        aria-invalid={!!error}
        className="h-8 w-56 rounded-md border border-line bg-code-bg px-2 text-[14px] text-text outline-none focus:border-accent"
      />
      <Button type="submit" variant="secondary" className="h-8 px-2" title="保存">
        <Check size={15} aria-label="保存" />
      </Button>
      <Button variant="ghost" className="h-8 px-2" onClick={() => setEditing(false)} title="やめる">
        <X size={15} aria-label="やめる" />
      </Button>
      {error && (
        <span role="alert" className="text-[12.5px] text-danger">
          {error}
        </span>
      )}
    </form>
  )
}
