import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AppError } from '../../src/main/errors'
import { dispatchIpc } from '../../src/main/ipc/dispatch'
import { createHandlers } from '../../src/main/ipc/handlers'
import { JavaRunner } from '../../src/main/java/java-runner'
import { BackupService } from '../../src/main/services/backup-service'
import { ProjectService } from '../../src/main/services/project-service'
import { PY_LESSONS, Q1, Q2, setupPhase3 } from './phase3-fixture'
import { aiDeps } from './handler-deps'

const temps: string[] = []
afterEach(() => {
  for (const t of temps.splice(0)) rmSync(t, { recursive: true, force: true })
})
function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'cq-backup-'))
  temps.push(d)
  return d
}

describe('学習進捗の分析', () => {
  it('合計・言語別・12 週分の推移を返す', () => {
    const s = setupPhase3()
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    s.answer(Q1, true)
    s.answer(Q2, false)
    s.study(120)
    const r = s.analytics.progress(s.user)
    expect(r.totals).toMatchObject({
      lessonsCompleted: 1,
      lessonsAvailable: 3,
      questionsSolved: 1,
      questionsTotal: 3,
      attempts: 2,
      correct: 1,
      accuracyPercent: 50,
      firstTry: 1,
      activeSeconds: 120,
      studyDays: 1,
      streakDays: 1
    })
    expect(r.daily).toHaveLength(84)
    expect(r.daily.at(-1)).toMatchObject({
      date: '2026-12-07',
      activeSeconds: 120,
      lessonsCompleted: 1,
      questionsSolved: 1
    })
    expect(r.daily.at(-1)!.xp).toBeGreaterThan(0)
    const py = r.languages.find((l) => l.language === 'python')!
    expect(py).toMatchObject({
      lessonsCompleted: 1,
      lessonsAvailable: 2,
      questionsSolved: 1,
      attempts: 2,
      activeSeconds: 120
    })
  })

  it('採点していない日は正答率を出さない', () => {
    const s = setupPhase3()
    expect(s.analytics.progress(s.user).totals.accuracyPercent).toBeNull()
  })

  it('概念ごとの正答率から苦手分野を出す', () => {
    const s = setupPhase3()
    // 計算（python.calc）：3 回中 1 回正解 → 33%（苦手）
    s.answer(Q2, false)
    s.answer(Q2, false)
    s.answer(Q2, true)
    // 表示（python.print）：2 回とも正解 → 100%（得意）
    s.answer(Q1, true)
    s.answer(Q1, true)
    const r = s.analytics.progress(s.user)
    const calc = r.concepts.find((c) => c.id === 'python.calc')!
    expect(calc).toMatchObject({
      attempts: 3,
      correct: 1,
      accuracyPercent: 33,
      recentWrong: 2,
      status: 'weak'
    })
    expect(calc.lesson).toMatchObject({ id: 'python.l1.u0.b', courseId: 'python' })
    expect(r.concepts.find((c) => c.id === 'python.print')!.status).toBe('good')
    expect(r.weak.map((c) => c.id)).toEqual(['python.calc'])
    // 問題のない概念は出さない
    expect(r.concepts.some((c) => c.id === 'python.unused')).toBe(false)
  })

  it('1 回しか採点していない概念は、間違えていても苦手と決めつけない', () => {
    const s = setupPhase3()
    s.answer(Q2, false)
    const calc = s.analytics.progress(s.user).concepts.find((c) => c.id === 'python.calc')!
    expect(calc.status).toBe('learning')
  })

  it('学習履歴を日ごとにまとめる（新しい順）', () => {
    const s = setupPhase3(new Date(2026, 11, 6, 10))
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    s.at(new Date(2026, 11, 7, 10))
    s.answer(Q2, false)
    s.answer(Q2, true)
    s.study(120)
    const h = s.analytics.history(s.user)
    expect(h.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-06'])
    expect(h[0]!.items).toContainEqual(
      expect.objectContaining({
        kind: 'question',
        questionId: Q2.id,
        attempts: 2,
        solved: true,
        firstSolve: true
      })
    )
    expect(h[0]!.activeSeconds).toBe(120)
    expect(h[1]!.items.some((i) => i.kind === 'lesson')).toBe(true)
    expect(h[1]!.items.some((i) => i.kind === 'achievement' && i.id === 'first-lesson')).toBe(true)
    expect(h[1]!.xp).toBeGreaterThanOrEqual(10)
  })
})

describe('バックアップ', () => {
  function withData() {
    const s = setupPhase3()
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    s.answer(Q1, true)
    s.answer(Q2, false)
    s.study(120)
    s.exercises.saveDraft(s.user, 'playground.python', [{ path: 'main.py', content: 'print(1)' }])
    s.gamification.status(s.user)
    return s
  }
  const meta = { appVersion: '0.3.0', contentVersion: 'test' }
  const count = (s: ReturnType<typeof setupPhase3>, table: string, userId: string) =>
    Number(s.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(userId)?.n)

  it('書き出したファイルを、別のプロフィールとして読み込める', async () => {
    const s = withData()
    const path = join(tempDir(), 'backup.json')
    await s.backup.writeExport(s.user, path, meta)
    const file = JSON.parse(readFileSync(path, 'utf8'))
    expect(file).toMatchObject({
      format: 'code-quest-backup',
      formatVersion: 1,
      profile: { username: 'たろう' }
    })

    const preview = await s.backup.prepareImport(path)
    expect(preview).toMatchObject({
      username: 'たろう',
      sameProfileExists: true,
      counts: { lessons: 1, submissions: 2, studyDays: 1 }
    })
    const id = s.backup.applyImport(preview.token, 'copy')
    expect(id).not.toBe(s.user.id)
    for (const table of [
      'lesson_progress',
      'submissions',
      'question_stats',
      'review_items',
      'xp_events',
      'user_achievements',
      'daily_missions',
      'code_drafts',
      'learning_sessions',
      'daily_activity'
    ]) {
      expect(count(s, table, id), table).toBe(count(s, table, s.user.id))
    }
    const copy = s.profiles.switchTo(id)
    expect(s.analytics.progress(copy).totals).toEqual(s.analytics.progress(s.user).totals)
    // 読み込んだ後の付け直し（main が行う）でも、XP は増えない
    const before = count(s, 'xp_events', id)
    s.gamification.backfill(copy)
    expect(count(s, 'xp_events', id)).toBe(before)
    expect(s.gamification.status(copy).level.totalXp).toBe(
      s.gamification.status(s.user).level.totalXp
    )
  })

  it('同じプロフィールに上書きで戻せる', async () => {
    const s = withData()
    const path = join(tempDir(), 'backup.json')
    await s.backup.writeExport(s.user, path, meta)
    // 書き出した後の学習は、上書きで消える
    s.progress.setCompleted(s.user, PY_LESSONS[1]!, true)
    expect(count(s, 'lesson_progress', s.user.id)).toBe(2)
    const preview = await s.backup.prepareImport(path)
    expect(s.backup.applyImport(preview.token, 'overwrite')).toBe(s.user.id)
    expect(count(s, 'lesson_progress', s.user.id)).toBe(1)
    expect(s.profiles.list()).toHaveLength(1)
  })

  it('確認の後でなければ読み込めない（token が違う・使用済み）', async () => {
    const s = withData()
    const path = join(tempDir(), 'backup.json')
    await s.backup.writeExport(s.user, path, meta)
    const preview = await s.backup.prepareImport(path)
    expect(() => s.backup.applyImport('00000000-0000-4000-8000-000000000000', 'copy')).toThrow(
      AppError
    )
    s.backup.applyImport(preview.token, 'copy')
    expect(() => s.backup.applyImport(preview.token, 'copy')).toThrow(AppError)
  })

  it('別のファイル・新しいバージョンのファイル・壊れたファイルを拒否する', async () => {
    const s = withData()
    const dir = tempDir()
    const write = (name: string, body: string) => {
      const p = join(dir, name)
      writeFileSync(p, body)
      return p
    }
    await expect(s.backup.prepareImport(write('a.json', '{"hello":1}'))).rejects.toThrow(
      'CODE QUEST のバックアップファイルではありません'
    )
    await expect(s.backup.prepareImport(write('b.json', 'not json'))).rejects.toThrow(AppError)
    const good = s.backup.exportData(s.user, meta)
    await expect(
      s.backup.prepareImport(write('c.json', JSON.stringify({ ...good, schemaVersion: 999 })))
    ).rejects.toThrow('新しいバージョン')
    const bad = structuredClone(good)
    ;(bad.data.submissions[0] as Record<string, unknown>).is_correct = 'yes'
    await expect(s.backup.prepareImport(write('d.json', JSON.stringify(bad)))).rejects.toThrow(
      '内容が正しくありません'
    )
  })

  it('DB の制約に合わない内容なら、何も変えずに失敗する', async () => {
    const s = withData()
    const bad = s.backup.exportData(s.user, meta)
    ;(bad.data.lesson_progress[0] as Record<string, unknown>).status = 'unknown'
    const path = join(tempDir(), 'bad.json')
    writeFileSync(path, JSON.stringify(bad))
    const preview = await s.backup.prepareImport(path)
    const before = count(s, 'lesson_progress', s.user.id)
    expect(() => s.backup.applyImport(preview.token, 'overwrite')).toThrow(
      'データは変更していません'
    )
    expect(count(s, 'lesson_progress', s.user.id)).toBe(before)
    expect(s.profiles.list()).toHaveLength(1)
  })

  it('ファイル名に使えない文字を置き換える', () => {
    const s = setupPhase3()
    expect(
      BackupService.defaultFileName({ ...s.user, username: 'a/b:c d' }, new Date(2026, 0, 5))
    ).toBe('code-quest-a_b_c_d-20260105.json')
  })
})

describe('Phase 3 の IPC', () => {
  function handlers(dialogPath: { save: string | null; open: string | null }) {
    const s = setupPhase3()
    const h = createHandlers({
      content: s.content,
      profiles: s.profiles,
      progress: s.progress,
      activity: s.activity,
      exercises: s.exercises,
      gamification: s.gamification,
      analytics: s.analytics,
      backup: s.backup,
      projects: new ProjectService(s.db, s.content),
      dialogs: {
        chooseSavePath: () => Promise.resolve(dialogPath.save),
        chooseOpenPath: () => Promise.resolve(dialogPath.open),
        chooseDirectory: () => Promise.resolve(null)
      },
      ...aiDeps(s.db, s.content, s.activity),
      java: new JavaRunner(null),
      appInfo: () => ({
        version: '0.3.0',
        contentVersion: 'test',
        dataPath: ':memory:',
        isPackaged: false
      })
    })
    return {
      s,
      call: (channel: string, payload?: unknown) => dispatchIpc(h, channel, payload, () => {})
    }
  }

  it('状態・通知・分析・履歴を返す', async () => {
    const { s, call } = handlers({ save: null, open: null })
    s.progress.setCompleted(s.user, PY_LESSONS[0]!, true)
    const status = await call('gamification:getStatus')
    expect(
      status.ok && (status.data as { level: { totalXp: number } }).level.totalXp
    ).toBeGreaterThanOrEqual(10)
    const rewards = await call('gamification:takeRewards')
    expect(rewards.ok && (rewards.data as unknown[]).length).toBeGreaterThan(0)
    expect((await call('analytics:getProgress')).ok).toBe(true)
    expect((await call('analytics:getHistory')).ok).toBe(true)
  })

  it('学習時間を記録すると、ミッションの進み具合も更新する', async () => {
    const { s, call } = handlers({ save: null, open: null })
    await call('gamification:getStatus')
    await call('activity:record', { seconds: 120, language: 'python' })
    const goal = s.gamification.status(s.user).missions.find((m) => m.id === 'study-goal')!
    expect(goal.progress).toBe(2)
  })

  it('ダイアログを取り消したら null。書き出して読み込むとプロフィールが切り替わる', async () => {
    const dir = tempDir()
    const path = join(dir, 'b.json')
    const dialog = { save: null as string | null, open: null as string | null }
    const { s, call } = handlers(dialog)
    expect(await call('backup:export')).toEqual({ ok: true, data: null })
    expect(await call('backup:pickImport')).toEqual({ ok: true, data: null })

    dialog.save = path
    expect(await call('backup:export')).toEqual({ ok: true, data: { path } })
    dialog.open = path
    const picked = await call('backup:pickImport')
    expect(picked.ok).toBe(true)
    const token = (picked as { data: { token: string } }).data.token
    const applied = await call('backup:applyImport', { token, mode: 'copy' })
    expect(applied.ok).toBe(true)
    const newId = (applied as { data: { id: string } }).data.id
    expect(newId).not.toBe(s.user.id)
    expect(s.profiles.getActive()!.id).toBe(newId)
  })

  it('読み込みの入力を検証する', async () => {
    const { call } = handlers({ save: null, open: null })
    const r = await call('backup:applyImport', { token: 'x', mode: 'merge' })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error.code).toBe('INVALID_INPUT')
  })
})
