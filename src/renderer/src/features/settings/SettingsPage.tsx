import { Check, Download, Monitor, Moon, Plus, Sun, TriangleAlert, Upload, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { Page } from '../../app/Page'
import { Button, Card, cx, PageHeader, Tag } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import {
  useAppInfo,
  useApplyImport,
  useExportBackup,
  useJavaStatus,
  usePickImport,
  useProfiles,
  useSwitchProfile,
  useUpdateProfile
} from '../../lib/queries'
import { ProfileForm } from '../onboarding/ProfileForm'
import { AiSettings } from './AiSettings'
import type { BackupPreview, ThemePreference, UserProfile, UserSettings } from '@shared/types'

export function SettingsPage({ profile }: { profile: UserProfile }) {
  const update = useUpdateProfile()
  const save = (settings: Partial<UserSettings>) => update.mutate({ settings })
  const { hash } = useLocation()
  useEffect(() => {
    // 他の画面から「設定の AI 講師」などへ直接来たとき
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <Page>
      <PageHeader title="設定" description="設定は変更するとすぐに保存されます。" />
      {update.isError && (
        <p role="alert" className="mb-4 rounded-lg bg-raised px-4 py-2.5 text-[14px] text-danger">
          保存できませんでした：{errorMessage(update.error)}
        </p>
      )}
      <div className="max-w-3xl space-y-5">
        <Section title="プロフィール">
          <NameField profile={profile} />
        </Section>

        <Section title="表示">
          <Row label="テーマ" help="長時間の学習には、まぶしさを抑えたダークがおすすめです。">
            <Segmented<ThemePreference>
              name="theme"
              value={profile.settings.theme}
              onChange={(theme) => save({ theme })}
              options={[
                { value: 'dark', label: 'ダーク', icon: <Moon size={15} aria-hidden /> },
                { value: 'light', label: 'ライト', icon: <Sun size={15} aria-hidden /> },
                { value: 'system', label: 'OS に合わせる', icon: <Monitor size={15} aria-hidden /> }
              ]}
            />
          </Row>
        </Section>

        <Section title="エディタ">
          <Row label="文字の大きさ" help="コードエディタの文字の大きさです。">
            <select
              id="editor-font-size"
              value={profile.settings.editorFontSize}
              onChange={(e) => save({ editorFontSize: Number(e.target.value) })}
              className="h-10 rounded-lg border border-line-strong bg-bg px-3 text-[15px] text-text"
            >
              {[12, 13, 14, 15, 16, 18, 20, 22, 24].map((n) => (
                <option key={n} value={n}>
                  {n} px
                </option>
              ))}
            </select>
          </Row>
        </Section>

        <Section title="コードの実行環境">
          <RuntimeInfo />
        </Section>

        <Section title="AI 講師" id="ai">
          <AiSettings />
        </Section>

        <Section title="学習">
          <Row label="1 日の学習目標" help="ホーム画面の「今日の学習時間」の目標になります。">
            <select
              id="daily-goal"
              value={profile.settings.dailyGoalMinutes}
              onChange={(e) => save({ dailyGoalMinutes: Number(e.target.value) })}
              className="h-10 rounded-lg border border-line-strong bg-bg px-3 text-[15px] text-text"
            >
              {[15, 20, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m} 分
                </option>
              ))}
            </select>
          </Row>
          <Row
            label="1 日の切り替え時刻"
            help="この時刻より前の学習は前日の学習として数えます。深夜に学習しても連続記録が途切れません。"
          >
            <select
              id="day-start"
              value={profile.settings.dayStartHour}
              onChange={(e) => save({ dayStartHour: Number(e.target.value) })}
              className="h-10 rounded-lg border border-line-strong bg-bg px-3 text-[15px] text-text"
            >
              {Array.from({ length: 7 }, (_, h) => (
                <option key={h} value={h}>
                  午前 {h} 時
                </option>
              ))}
            </select>
          </Row>
        </Section>

        <Section title="プロフィールの切り替え">
          <ProfileSwitcher active={profile} />
        </Section>

        <Section title="データ">
          <DataInfo />
          <Backup profile={profile} />
        </Section>
      </div>
    </Page>
  )
}

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <Card className="scroll-mt-4 p-5" id={id}>
      <h2 className="mb-4 text-[16px] font-bold text-text">{title}</h2>
      <div className="space-y-5">{children}</div>
    </Card>
  )
}

function Row({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-[200px] flex-1">
        <div className="text-[14.5px] font-bold text-text">{label}</div>
        {help && <p className="text-[13px] text-muted">{help}</p>}
      </div>
      {children}
    </div>
  )
}

function Segmented<T extends string>({
  name,
  value,
  onChange,
  options
}: {
  name: string
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; icon?: ReactNode }[]
}) {
  return (
    <div
      role="radiogroup"
      aria-label={name}
      className="inline-flex rounded-lg border border-line-strong p-1"
    >
      {options.map((o) => (
        <label
          key={o.value}
          className={cx(
            'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-[14px] transition',
            value === o.value ? 'bg-accent font-bold text-accent-ink' : 'text-body hover:text-text'
          )}
        >
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="sr-only"
          />
          {o.icon}
          {o.label}
        </label>
      ))}
    </div>
  )
}

function NameField({ profile }: { profile: UserProfile }) {
  const update = useUpdateProfile()
  const [name, setName] = useState(profile.username)
  const trimmed = name.trim()
  const invalid = trimmed === '' || trimmed.length > 20
  const dirty = trimmed !== profile.username
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!invalid && dirty) update.mutate({ username: trimmed })
      }}
    >
      <div className="min-w-[220px] flex-1">
        <label htmlFor="settings-name" className="text-[14.5px] font-bold text-text">
          名前
        </label>
        <input
          id="settings-name"
          value={name}
          maxLength={20}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={invalid}
          className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-bg px-3 text-[16px] text-text focus:border-accent focus:outline-none"
        />
      </div>
      <Button type="submit" variant="secondary" disabled={invalid || !dirty || update.isPending}>
        {update.isSuccess && !dirty ? (
          <>
            <Check size={16} aria-hidden /> 保存しました
          </>
        ) : (
          '名前を保存'
        )}
      </Button>
    </form>
  )
}

function ProfileSwitcher({ active }: { active: UserProfile }) {
  const profiles = useProfiles()
  const switchProfile = useSwitchProfile()
  const [adding, setAdding] = useState(false)
  return (
    <div>
      <p className="mb-3 text-[13px] text-muted">
        1 台の PC を複数人で使うときは、人ごとにプロフィールを作ると進捗を別々に記録できます。
      </p>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {(profiles.data ?? []).map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
            <span
              className="grid size-8 place-items-center rounded-full bg-raised font-bold text-text"
              aria-hidden
            >
              {p.username.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-bold text-text">{p.username}</div>
              <div className="text-[12.5px] text-muted">
                最初に選んだ言語：{LANGUAGE_META[p.primaryLanguage].label}
              </div>
            </div>
            {p.id === active.id ? (
              <Tag tone="accent">使用中</Tag>
            ) : (
              <Button
                variant="secondary"
                className="h-9"
                onClick={() => switchProfile.mutate(p.id)}
                disabled={switchProfile.isPending}
              >
                切り替える
              </Button>
            )}
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="mt-4 rounded-xl border border-line p-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-bold text-text">新しいプロフィール</h3>
            <button
              type="button"
              onClick={() => setAdding(false)}
              aria-label="閉じる"
              className="rounded-md p-1 text-muted hover:bg-raised hover:text-text"
            >
              <X size={18} aria-hidden />
            </button>
          </div>
          <ProfileForm submitLabel="作成して切り替える" onDone={() => setAdding(false)} />
        </div>
      ) : (
        <Button variant="ghost" className="mt-3" onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden /> プロフィールを追加
        </Button>
      )}
    </div>
  )
}

function DataInfo() {
  const info = useAppInfo()
  if (!info.data) return null
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-[14px]">
      <dt className="text-muted">保存場所</dt>
      <dd className="font-mono text-[13px] break-all text-text">{info.data.dataPath}</dd>
      <dt className="text-muted">アプリ</dt>
      <dd className="text-text tabular-nums">バージョン {info.data.version}</dd>
      <dt className="text-muted">教材</dt>
      <dd className="font-mono text-[13px] text-text">{info.data.contentVersion}</dd>
    </dl>
  )
}

/** 各言語のコードをどこで・どう安全に実行しているか（できていないことも正直に表示する） */
function RuntimeInfo() {
  const java = useJavaStatus()
  return (
    <dl className="space-y-3 text-[14px]">
      <div>
        <dt className="font-bold text-text">Python</dt>
        <dd className="text-muted">
          Python
          3.14（Pyodide）。アプリの中の隔離された環境で実行し、ファイルやネットワークには触れません。
        </dd>
      </div>
      <div>
        <dt className="flex items-center gap-2 font-bold text-text">
          Java
          {java.data &&
            (java.data.available ? (
              <Tag tone="accent">利用できます</Tag>
            ) : (
              <Tag tone="warning">利用できません</Tag>
            ))}
        </dt>
        <dd className="text-muted" data-testid="java-status">
          {java.isPending && '確認しています…（初回は数秒かかります）'}
          {java.isError && `確認できませんでした：${errorMessage(java.error)}`}
          {java.data && !java.data.available && java.data.reason}
          {java.data?.available && (
            <>
              Java 25（アプリに同梱）。実行のたびに新しい JVM
              を起動し、時間・メモリ・出力量を制限しています。 ファイル・ネットワークなどを操作する
              API は、実行する前に検査して止めます。
              <br />
              隔離のレベル：<span className="font-bold text-body">{java.data.sandboxLabel}</span>
            </>
          )}
        </dd>
      </div>
      <div>
        <dt className="font-bold text-text">HTML / CSS</dt>
        <dd className="text-muted">
          スクリプトを動かさないプレビュー（iframe の
          sandbox）に表示し、外部のファイルは読み込みません。
        </dd>
      </div>
    </dl>
  )
}

/** 学習データの書き出しと読み込み（バックアップ・別の PC への移行） */
function Backup({ profile }: { profile: UserProfile }) {
  const exporter = useExportBackup()
  const picker = usePickImport()
  const applier = useApplyImport()
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [imported, setImported] = useState<string | null>(null)

  const pick = () => {
    setImported(null)
    applier.reset()
    picker.mutate(undefined, { onSuccess: (p) => setPreview(p) })
  }
  const apply = (mode: 'overwrite' | 'copy') => {
    if (!preview) return
    applier.mutate(
      { token: preview.token, mode },
      {
        onSuccess: (p) => {
          setPreview(null)
          setImported(p.username)
        }
      }
    )
  }

  return (
    <div className="space-y-4 border-t border-line pt-5" data-testid="backup">
      <Row
        label="学習データを書き出す"
        help={`「${profile.username}」の進捗・解答・実績などを 1 つのファイルに保存します。別の PC への移行やバックアップに使えます。`}
      >
        <Button variant="secondary" onClick={() => exporter.mutate()} disabled={exporter.isPending}>
          <Download size={16} aria-hidden /> 書き出す
        </Button>
      </Row>
      {exporter.data && (
        <p role="status" className="text-[13px] text-success">
          <Check size={14} className="mr-1 inline" aria-hidden />
          保存しました：<span className="font-mono break-all">{exporter.data.path}</span>
        </p>
      )}
      {exporter.isError && (
        <p role="alert" className="text-[13px] text-danger">
          {errorMessage(exporter.error)}
        </p>
      )}

      <Row
        label="学習データを読み込む"
        help="書き出したファイルから学習データを読み込みます。読み込む前に内容を確認できます。"
      >
        <Button variant="secondary" onClick={pick} disabled={picker.isPending || applier.isPending}>
          <Upload size={16} aria-hidden /> ファイルを選ぶ
        </Button>
      </Row>
      {picker.isError && (
        <p role="alert" className="text-[13px] text-danger">
          {errorMessage(picker.error)}
        </p>
      )}
      {imported && (
        <p role="status" className="text-[13px] text-success">
          <Check size={14} className="mr-1 inline" aria-hidden />
          読み込みました。プロフィール「{imported}」に切り替えました。
        </p>
      )}
      {preview && (
        <ImportPreview
          preview={preview}
          busy={applier.isPending}
          error={applier.isError ? errorMessage(applier.error) : null}
          onApply={apply}
          onCancel={() => {
            setPreview(null)
            applier.reset()
          }}
        />
      )}
    </div>
  )
}

function ImportPreview({
  preview,
  busy,
  error,
  onApply,
  onCancel
}: {
  preview: BackupPreview
  busy: boolean
  error: string | null
  onApply: (mode: 'overwrite' | 'copy') => void
  onCancel: () => void
}) {
  const [mode, setMode] = useState<'overwrite' | 'copy'>('copy')
  const c = preview.counts
  const exported = new Date(preview.exportedAt)
  return (
    <div className="rounded-xl border border-line-strong p-4" data-testid="import-preview">
      <h3 className="font-bold text-text">読み込む内容の確認</h3>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1 text-[13.5px]">
        <dt className="text-muted">プロフィール</dt>
        <dd className="font-bold text-text">{preview.username}</dd>
        <dt className="text-muted">書き出した日時</dt>
        <dd className="text-text">
          {Number.isNaN(exported.getTime())
            ? preview.exportedAt
            : exported.toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' })}
          <span className="ml-2 text-muted">（アプリ {preview.appVersion}）</span>
        </dd>
        <dt className="text-muted">内容</dt>
        <dd className="text-text tabular-nums">
          完了したレッスン {c.lessons}・解答 {c.submissions} 回・学習した日 {c.studyDays} 日・実績{' '}
          {c.achievements}
        </dd>
      </dl>

      {preview.sameProfileExists ? (
        <fieldset className="mt-3 space-y-2">
          <legend className="mb-1 text-[13.5px] text-body">
            この PC にも「{preview.username}」のプロフィールがあります。どちらにしますか？
          </legend>
          <label className="flex cursor-pointer items-start gap-2 text-[13.5px]">
            <input
              type="radio"
              name="import-mode"
              checked={mode === 'copy'}
              onChange={() => setMode('copy')}
              className="mt-1"
            />
            <span>
              <span className="font-bold text-text">別のプロフィールとして読み込む</span>
              <span className="block text-muted">今のデータはそのまま残ります。</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 text-[13.5px]">
            <input
              type="radio"
              name="import-mode"
              checked={mode === 'overwrite'}
              onChange={() => setMode('overwrite')}
              className="mt-1"
            />
            <span>
              <span className="font-bold text-text">上書きする</span>
              <span className="block text-muted">
                この PC の「{preview.username}」の学習データが、ファイルの内容に置き換わります。
              </span>
            </span>
          </label>
          {mode === 'overwrite' && (
            <p className="flex items-start gap-1.5 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-warning">
              <TriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden />
              上書きすると元に戻せません。心配なときは、先に今のデータを書き出しておきましょう。
            </p>
          )}
        </fieldset>
      ) : (
        <p className="mt-3 text-[13px] text-muted">
          新しいプロフィール「{preview.username}
          」として読み込み、切り替えます。今のプロフィールはそのまま残ります。
        </p>
      )}

      {error && (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <Button
          onClick={() => onApply(preview.sameProfileExists ? mode : 'overwrite')}
          disabled={busy}
        >
          {preview.sameProfileExists && mode === 'overwrite' ? '上書きして読み込む' : '読み込む'}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          やめる
        </Button>
      </div>
    </div>
  )
}
