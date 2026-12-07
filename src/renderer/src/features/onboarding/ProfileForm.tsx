import { useState, type FormEvent } from 'react'
import { Button, LanguageMark, cx } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { LANGUAGE_META } from '../../lib/format'
import { useCatalog, useCreateProfile } from '../../lib/queries'
import { LANGUAGES, type Language } from '@shared/types'

const GOALS = [15, 30, 60, 90]

/** プロフィール作成フォーム（初回起動と、設定画面の「プロフィールを追加」で使う） */
export function ProfileForm({ submitLabel, onDone }: { submitLabel: string; onDone?: () => void }) {
  const catalog = useCatalog()
  const create = useCreateProfile()
  const [username, setUsername] = useState('')
  const [language, setLanguage] = useState<Language>('python')
  const [goal, setGoal] = useState(30)
  const [touched, setTouched] = useState(false)

  const nameError =
    username.trim() === ''
      ? '名前を入力してください'
      : username.trim().length > 20
        ? '名前は 20 文字以内にしてください'
        : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (nameError) return
    create.mutate(
      { username: username.trim(), primaryLanguage: language, dailyGoalMinutes: goal },
      { onSuccess: () => onDone?.() }
    )
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <div>
        <label htmlFor="username" className="block text-[14px] font-bold text-text">
          名前（ニックネーム）
        </label>
        <input
          id="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onBlur={() => setTouched(true)}
          maxLength={20}
          autoFocus
          autoComplete="off"
          placeholder="例：たろう"
          aria-invalid={touched && !!nameError}
          aria-describedby="username-help"
          className="mt-2 h-11 w-full rounded-lg border border-line-strong bg-bg px-3 text-[16px] text-text placeholder:text-faint focus:border-accent focus:outline-none"
        />
        <p
          id="username-help"
          className={cx('mt-1.5 text-[13px]', touched && nameError ? 'text-danger' : 'text-muted')}
        >
          {touched && nameError ? nameError : 'この PC の中にだけ保存されます。'}
        </p>
      </div>

      <fieldset>
        <legend className="text-[14px] font-bold text-text">最初に学ぶ言語</legend>
        <p className="mt-1 text-[13px] text-muted">あとからいつでも他の言語に切り替えられます。</p>
        <div className="mt-3 grid grid-cols-3 gap-3">
          {LANGUAGES.map((lang) => {
            const course = catalog.data?.courses.find((c) => c.id === lang)
            const selected = language === lang
            return (
              <label
                key={lang}
                className={cx(
                  'flex cursor-pointer flex-col gap-2 rounded-xl border p-3.5 transition',
                  selected ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong'
                )}
              >
                <input
                  type="radio"
                  name="language"
                  value={lang}
                  checked={selected}
                  onChange={() => setLanguage(lang)}
                  className="sr-only"
                />
                <span className="flex items-center gap-2.5">
                  <LanguageMark language={lang} size={32} />
                  <span className="font-bold text-text">{LANGUAGE_META[lang].label}</span>
                </span>
                <span className="text-[12.5px] leading-snug text-muted">
                  {course?.tagline ?? ''}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-[14px] font-bold text-text">1 日の学習目標</legend>
        <div className="mt-3 inline-flex rounded-lg border border-line-strong p-1">
          {GOALS.map((g) => (
            <label
              key={g}
              className={cx(
                'cursor-pointer rounded-md px-4 py-1.5 text-[14px] transition',
                goal === g ? 'bg-accent font-bold text-accent-ink' : 'text-body hover:text-text'
              )}
            >
              <input
                type="radio"
                name="goal"
                value={g}
                checked={goal === g}
                onChange={() => setGoal(g)}
                className="sr-only"
              />
              {g} 分
            </label>
          ))}
        </div>
      </fieldset>

      {create.isError && (
        <p role="alert" className="text-[14px] text-danger">
          {errorMessage(create.error)}
        </p>
      )}
      <Button type="submit" disabled={create.isPending} className="h-11 w-full">
        {create.isPending ? '作成しています…' : submitLabel}
      </Button>
    </form>
  )
}
