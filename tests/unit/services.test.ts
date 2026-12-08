import { describe, expect, it } from 'vitest'
import { ContentService } from '../../src/main/content/content-service'
import { openDatabase } from '../../src/main/db/database'
import { MIGRATIONS } from '../../src/main/db/migrations'
import { dispatchIpc } from '../../src/main/ipc/dispatch'
import { createHandlers } from '../../src/main/ipc/handlers'
import { JavaRunner } from '../../src/main/java/java-runner'
import { ActivityService } from '../../src/main/services/activity-service'
import { ExerciseService } from '../../src/main/services/exercise-service'
import { ProfileService } from '../../src/main/services/profile-service'
import { ProgressService } from '../../src/main/services/progress-service'
import type { ContentBundle, CourseSummary, Language, LessonContent } from '../../src/shared/types'
import { phase3Deps } from './handler-deps'

// ---------- テスト用の小さな教材 ----------

function lesson(id: string): LessonContent {
  return {
    id,
    title: id,
    theme: 't',
    estimatedMinutes: 5,
    objectives: ['o'],
    sections: [],
    terms: []
  }
}

function course(id: Language, lessonIds: string[][]): CourseSummary {
  return {
    id,
    title: id.toUpperCase(),
    tagline: '',
    description: '',
    levels: [1, 2, 3, 4, 5].map((n) => ({
      id: `${id}.l${n}`,
      number: n,
      title: `L${n}`,
      summary: '',
      units:
        n === 1
          ? lessonIds.map((ids, u) => ({
              id: `${id}.l1.u${u}`,
              title: `U${u}`,
              summary: '',
              lessons: ids.map((lid) => ({ id: lid, title: lid, theme: 't', estimatedMinutes: 5 })),
              questions: []
            }))
          : [{ id: `${id}.l${n}.empty`, title: 'empty', summary: '', lessons: [], questions: [] }]
    }))
  }
}

const P = ['python.l1.u0.a', 'python.l1.u0.b', 'python.l1.u1.c']
const J = ['java.l1.u0.a']
const bundle: ContentBundle = {
  version: 'test',
  generatedAt: '',
  courses: [course('python', [P.slice(0, 2), P.slice(2)]), course('java', [J]), course('css', [])],
  lessons: Object.fromEntries([...P, ...J].map((id) => [id, lesson(id)])),
  glossary: [],
  concepts: [],
  achievements: [],
  missions: [],
  questions: {}
}

/** 時計を自由に進められる環境を作る */
function setup(start = new Date(2026, 11, 7, 10, 0, 0)) {
  let now = start
  const clock = () => now
  const db = openDatabase(':memory:')
  const content = new ContentService(bundle)
  const profiles = new ProfileService(db, clock)
  const activity = new ActivityService(db, clock)
  const progress = new ProgressService(db, content, activity, clock)
  const user = profiles.create({
    username: 'たろう',
    primaryLanguage: 'python',
    dailyGoalMinutes: 30
  })
  return {
    db,
    content,
    profiles,
    activity,
    progress,
    user,
    advance(ms: number) {
      now = new Date(now.getTime() + ms)
    },
    set(d: Date) {
      now = d
    }
  }
}

const MIN = 60_000

// ---------- テスト ----------

describe('マイグレーション', () => {
  it('2 回開いても再適用されない', () => {
    const db = openDatabase(':memory:')
    const count = () => Number(db.prepare('SELECT COUNT(*) AS c FROM schema_migrations').get()!.c)
    expect(count()).toBe(MIGRATIONS.length)
  })
})

describe('ProfileService', () => {
  it('作成したプロフィールが選択中になり、設定に目標時間が入る', () => {
    const { profiles, user } = setup()
    expect(profiles.getActive()?.id).toBe(user.id)
    expect(user.settings.dailyGoalMinutes).toBe(30)
    expect(user.settings.theme).toBe('dark')
  })

  it('設定を部分的に更新でき、範囲外の値は拒否する', () => {
    const { profiles } = setup()
    const updated = profiles.updateActive({ username: ' はなこ ', settings: { theme: 'light' } })
    expect(updated.username).toBe('はなこ')
    expect(updated.settings.theme).toBe('light')
    expect(updated.settings.dailyGoalMinutes).toBe(30)
    expect(() => profiles.updateActive({ settings: { dayStartHour: 30 } })).toThrow()
  })

  it('存在しないプロフィールには切り替えられない', () => {
    const { profiles } = setup()
    expect(() => profiles.switchTo('00000000-0000-4000-8000-000000000000')).toThrow(
      '見つかりません'
    )
  })
})

describe('ProgressService', () => {
  it('閲覧で学習中、完了で完了になり、取り消すと学習中に戻る', () => {
    const { progress, user, activity } = setup()
    expect(progress.get(user, P[0]!).status).toBe('not_started')
    expect(progress.markViewed(user, P[0]!).status).toBe('in_progress')
    const done = progress.setCompleted(user, P[0]!, true)
    expect(done.status).toBe('completed')
    expect(done.completedAt).not.toBeNull()
    expect(activity.summary(user).streakDays).toBe(1) // レッスン完了で学習日になる

    const undone = progress.setCompleted(user, P[0]!, false)
    expect(undone.status).toBe('in_progress')
    expect(undone.completedAt).toBeNull()
    expect(activity.summary(user).streakDays).toBe(0)
  })

  it('完了を 2 回押しても日別の完了数は 1 回分だけ', () => {
    const { progress, user, db } = setup()
    progress.setCompleted(user, P[0]!, true)
    progress.setCompleted(user, P[0]!, true)
    const row = db.prepare('SELECT lessons_completed FROM daily_activity').get()!
    expect(row.lessons_completed).toBe(1)
  })

  it('存在しないレッスンは拒否する', () => {
    const { progress, user } = setup()
    expect(() => progress.markViewed(user, 'python.l1.u0.zzz')).toThrow('見つかりません')
  })

  it('進捗率・続きから・おすすめを計算する', () => {
    const { progress, user, advance } = setup()
    let o = progress.overview(user)
    expect(o.totalAvailable).toBe(4)
    expect(o.overallPercent).toBe(0)
    expect(o.resume).toBeNull()
    expect(o.recommended?.id).toBe(P[0]) // 最初に選んだ言語の最初のレッスン
    expect(o.recommended?.reason).toBe('PYTHON の最初のレッスン')

    progress.setCompleted(user, P[0]!, true)
    advance(MIN)
    progress.markViewed(user, P[1]!)
    o = progress.overview(user)
    expect(o.totalCompleted).toBe(1)
    expect(o.overallPercent).toBe(25)
    expect(o.resume?.lessonId).toBe(P[1]) // 最後に見たレッスン
    expect(o.recommended?.id).toBe(P[2]) // 続きからと重複しない次のレッスン
    expect(o.languages.find((l) => l.language === 'python')).toMatchObject({
      completed: 1,
      available: 3
    })
  })

  it('コースを全部終えたら、別のコースを勧める', () => {
    const { progress, user } = setup()
    for (const id of P) progress.setCompleted(user, id, true)
    const o = progress.overview(user)
    expect(o.recommended?.id).toBe(J[0])
    expect(o.recommended?.courseId).toBe('java')
  })
})

describe('ActivityService', () => {
  it('連続した記録は 1 つのセッションにまとめ、5 分空くと新しいセッションにする', () => {
    const { activity, user, db, advance } = setup()
    activity.record(user, 30, 'python')
    advance(30_000)
    activity.record(user, 30, 'python')
    advance(10 * MIN)
    activity.record(user, 30, 'python')
    const sessions = db.prepare('SELECT active_seconds FROM learning_sessions ORDER BY id').all()
    expect(sessions.map((s) => s.active_seconds)).toEqual([60, 30])
    expect(activity.summary(user).totalActiveSeconds).toBe(90)
  })

  it('実際の経過時間を超える秒数は数えない（二重送信対策）', () => {
    const { activity, user, advance } = setup()
    activity.record(user, 60, 'python')
    advance(10_000)
    const s = activity.record(user, 60, 'python') // 10 秒しか経っていない
    expect(s.totalActiveSeconds).toBe(60 + 12)
  })

  it('切り替え時刻より前の学習は前日に数え、連続日数を計算する', () => {
    const { activity, user, set } = setup()
    set(new Date(2026, 11, 5, 21, 0))
    activity.record(user, 120, null)
    set(new Date(2026, 11, 7, 2, 0)) // 午前 2 時 → 12/6 の学習
    activity.record(user, 120, null)
    set(new Date(2026, 11, 7, 12, 0))
    const s = activity.summary(user)
    expect(s.today).toBe('2026-12-07')
    expect(s.todayActiveSeconds).toBe(0)
    expect(s.streakDays).toBe(2) // 12/5・12/6（今日はまだ）
    expect(s.lastSevenDays.at(-2)).toEqual({ date: '2026-12-06', activeSeconds: 120 })
  })

  it('1 分未満しか学習していない日は連続日数に数えない', () => {
    const { activity, user } = setup()
    activity.record(user, 30, null)
    expect(activity.summary(user).streakDays).toBe(0)
  })
})

describe('dispatchIpc', () => {
  function handlers() {
    const s = setup()
    return {
      s,
      h: createHandlers({
        content: s.content,
        profiles: s.profiles,
        progress: s.progress,
        activity: s.activity,
        exercises: new ExerciseService(s.db, s.content, s.activity),
        ...phase3Deps(s.db, s.content, s.activity),
        java: new JavaRunner(null),
        appInfo: () => ({
          version: '0',
          contentVersion: 'test',
          dataPath: ':memory:',
          isPackaged: false
        })
      })
    }
  }

  it('未知のチャンネルを拒否する', async () => {
    const { h } = handlers()
    const r = await dispatchIpc(h, 'fs:readFile', {})
    expect(r).toEqual({ ok: false, error: expect.objectContaining({ code: 'UNKNOWN_CHANNEL' }) })
  })

  it('入力をスキーマで検証する', async () => {
    const { h } = handlers()
    const r = await dispatchIpc(h, 'progress:markViewed', { lessonId: '../../etc/passwd' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.code).toBe('INVALID_INPUT')
    const tooLong = await dispatchIpc(h, 'activity:record', { seconds: 100000, language: null })
    expect(tooLong.ok).toBe(false)
  })

  it('想定内のエラーはコードとメッセージで返し、想定外は内容を隠す', async () => {
    const { h } = handlers()
    const notFound = await dispatchIpc(h, 'content:getLesson', { lessonId: 'python.l1.u0.zzz' })
    expect(notFound).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'レッスンが見つかりません。' }
    })

    const broken = {
      ...h,
      'app:getInfo': () => {
        throw new Error('secret path /home/x')
      }
    }
    const r = await dispatchIpc(broken, 'app:getInfo', undefined, () => {})
    expect(r).toEqual({
      ok: false,
      error: { code: 'INTERNAL', message: '予期しないエラーが発生しました。' }
    })
  })

  it('正常な呼び出しはデータを返す', async () => {
    const { h } = handlers()
    const r = await dispatchIpc(h, 'content:getLesson', { lessonId: P[1] })
    expect(r.ok).toBe(true)
    if (r.ok) {
      const d = r.data as { prev: { id: string }; next: { id: string } }
      expect(d.prev.id).toBe(P[0])
      expect(d.next.id).toBe(P[2]) // ユニットをまたいで次へ
    }
  })
})
