import { CircleCheck, Clock, FolderOpen, Hammer, Plus, Signal } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Page } from '../../app/Page'
import {
  Button,
  Card,
  CardTitle,
  cx,
  ErrorState,
  LanguageMark,
  LoadingState,
  PageHeader,
  ProgressBar,
  Tag
} from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { formatRelative, LANGUAGE_META } from '../../lib/format'
import { projectKeys, useProjectsOverview } from '../../lib/queries'
import { PROJECT_FILE_RULES } from '@shared/projects'
import {
  LANGUAGES,
  type GuidedProjectEntry,
  type Language,
  type UserProjectSummary
} from '@shared/types'

export function ProjectsPage() {
  const overview = useProjectsOverview()

  return (
    <Page>
      <PageHeader
        title="プロジェクト"
        description="学んだことを組み合わせて、1 つの作品を作りましょう。手順ごとにコードを確かめながら進められます。"
      />
      {overview.isPending && <LoadingState />}
      {overview.isError && (
        <ErrorState
          message={errorMessage(overview.error)}
          onRetry={() => void overview.refetch()}
        />
      )}
      {overview.data && (
        <div className="space-y-10">
          <section aria-labelledby="guided-heading">
            <h2 id="guided-heading" className="mb-3 text-[17px] font-bold text-text">
              教材のプロジェクト
            </h2>
            {overview.data.guided.length === 0 ? (
              <p className="text-[14px] text-muted">プロジェクトの教材はまだありません。</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {overview.data.guided.map((p) => (
                  <GuidedCard key={p.id} project={p} />
                ))}
              </div>
            )}
          </section>
          <FreeProjects projects={overview.data.free} />
        </div>
      )}
    </Page>
  )
}

const STATUS_LABEL: Record<GuidedProjectEntry['status'], string> = {
  not_started: '未着手',
  in_progress: '制作中',
  completed: '完成'
}

function GuidedCard({ project: p }: { project: GuidedProjectEntry }) {
  return (
    <Link
      to={`/projects/guided/${p.id}`}
      className="group block rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
      data-testid="guided-project"
    >
      <Card
        as="article"
        className="flex h-full flex-col gap-3 p-5 transition group-hover:border-line-strong"
      >
        <div className="flex items-start gap-3">
          <LanguageMark language={p.language} size={40} />
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] text-muted">{LANGUAGE_META[p.language].label}</div>
            <h3 className="text-[16px] leading-snug font-bold text-text">{p.title}</h3>
          </div>
          {p.status === 'completed' ? (
            <span className="inline-flex items-center gap-1 text-[12.5px] font-bold text-success">
              <CircleCheck size={15} aria-hidden /> 完成
            </span>
          ) : (
            <Tag tone={p.status === 'in_progress' ? 'accent' : 'neutral'}>
              {STATUS_LABEL[p.status]}
            </Tag>
          )}
        </div>
        <p className="flex-1 text-[14px] text-body">{p.summary}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted">
          <span className="inline-flex items-center gap-1">
            <Signal size={13} aria-hidden /> 難しさ {p.difficulty} / 5
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock size={13} aria-hidden /> 約 {p.estimatedMinutes} 分
          </span>
        </div>
        <div>
          <div className="mb-1 flex justify-between text-[12.5px] text-muted tabular-nums">
            <span>確かめた手順</span>
            <span>
              {p.stepsPassed} / {p.stepCount}
            </span>
          </div>
          <ProgressBar
            value={p.stepsPassed}
            max={p.stepCount}
            color={p.status === 'completed' ? 'var(--success)' : undefined}
            label={`${p.title} の確かめた手順`}
          />
        </div>
      </Card>
    </Link>
  )
}

function FreeProjects({ projects }: { projects: UserProjectSummary[] }) {
  const [creating, setCreating] = useState(false)
  return (
    <section aria-labelledby="free-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="free-heading" className="text-[17px] font-bold text-text">
            自由制作
          </h2>
          <p className="mt-0.5 text-[13.5px] text-muted">
            自分で考えたものを自由に作れます。作ったファイルはフォルダに書き出せます。
          </p>
        </div>
        {!creating && (
          <Button onClick={() => setCreating(true)}>
            <Plus size={16} aria-hidden /> 新しく作る
          </Button>
        )}
      </div>
      {creating && <CreateForm onCancel={() => setCreating(false)} />}
      {projects.length === 0 && !creating ? (
        <Card className="flex flex-col items-center gap-2 p-8 text-center">
          <Hammer size={28} className="text-faint" aria-hidden />
          <p className="text-[14px] text-muted">まだ自由制作のプロジェクトはありません。</p>
        </Card>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {projects.map((p) => (
            <li key={p.id}>
              <Link
                to={`/projects/mine/${p.id}`}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-card-hover"
                data-testid="free-project"
              >
                <LanguageMark language={p.language} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14.5px] font-bold text-text">{p.title}</div>
                  <div className="text-[12.5px] text-muted">
                    {LANGUAGE_META[p.language].label} ・ ファイル {p.fileCount} 個
                    {p.projectId && ' ・ 教材から削除されたプロジェクト'}
                  </div>
                </div>
                <span className="text-[12.5px] whitespace-nowrap text-muted">
                  {formatRelative(p.updatedAt)} に更新
                </span>
                <FolderOpen size={16} className="text-faint" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function CreateForm({ onCancel }: { onCancel: () => void }) {
  const [title, setTitle] = useState('')
  const [language, setLanguage] = useState<Language>('python')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const qc = useQueryClient()

  const submit = async () => {
    if (!title.trim()) {
      setError('名前を入力してください')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const created = await api.createFreeProject({ title: title.trim(), language })
      qc.setQueryData(projectKeys.mine(created.id), created)
      void qc.invalidateQueries({ queryKey: projectKeys.overview })
      void navigate(`/projects/mine/${created.id}`)
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <Card className="mb-4 p-5">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        className="space-y-4"
      >
        <CardTitle>新しいプロジェクト</CardTitle>
        <label className="block">
          <span className="text-[13.5px] font-bold text-text">名前</span>
          <input
            autoFocus
            value={title}
            maxLength={40}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例：数当てゲーム"
            className="mt-1 block h-10 w-full max-w-md rounded-lg border border-line bg-code-bg px-3 text-[14px] text-text outline-none focus:border-accent"
          />
        </label>
        <fieldset>
          <legend className="text-[13.5px] font-bold text-text">言語</legend>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {LANGUAGES.map((lang) => (
              <label
                key={lang}
                className={cx(
                  'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-[14px]',
                  language === lang
                    ? 'border-accent bg-accent-soft text-text'
                    : 'border-line text-body hover:bg-raised'
                )}
              >
                <input
                  type="radio"
                  name="language"
                  value={lang}
                  checked={language === lang}
                  onChange={() => setLanguage(lang)}
                  className="sr-only"
                />
                <LanguageMark language={lang} size={24} />
                {lang === 'css' ? 'HTML / CSS' : LANGUAGE_META[lang].label}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-[12.5px] text-muted">
            {language === 'python' &&
              `${PROJECT_FILE_RULES.python.entry} の 1 ファイルで作ります。`}
            {language === 'java' &&
              `${PROJECT_FILE_RULES.java.entry} から始め、クラスごとにファイルを追加できます。`}
            {language === 'css' &&
              'index.html と style.css から始め、CSS のファイルを追加できます。'}
          </p>
        </fieldset>
        {error && (
          <p role="alert" className="text-[13.5px] text-danger">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            作る
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            やめる
          </Button>
        </div>
      </form>
    </Card>
  )
}
