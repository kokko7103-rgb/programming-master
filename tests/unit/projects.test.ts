/** プロジェクト制作（Phase 4）：ProjectService・XP・実績・バックアップ・IPC */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ContentService } from '../../src/main/content/content-service'
import { openDatabase } from '../../src/main/db/database'
import { dispatchIpc } from '../../src/main/ipc/dispatch'
import { createHandlers } from '../../src/main/ipc/handlers'
import { JavaRunner } from '../../src/main/java/java-runner'
import { ActivityService } from '../../src/main/services/activity-service'
import { AnalyticsService } from '../../src/main/services/analytics-service'
import { BackupService } from '../../src/main/services/backup-service'
import { ExerciseService } from '../../src/main/services/exercise-service'
import { GamificationService } from '../../src/main/services/gamification-service'
import { ProfileService } from '../../src/main/services/profile-service'
import { ProgressService } from '../../src/main/services/progress-service'
import { ProjectService } from '../../src/main/services/project-service'
import { XP_RULES } from '../../src/shared/gamification'
import { outputContains, outputPasses } from '../../src/shared/output-compare'
import type { ContentBundle, ProjectContent, UserProjectDetail } from '../../src/shared/types'
import { BUNDLE, PY_LESSONS } from './phase3-fixture'
import { aiDeps } from './handler-deps'

const PY_PROJECT: ProjectContent = {
  id: 'python.calc-app',
  title: '計算アプリ',
  language: 'python',
  difficulty: 2,
  estimatedMinutes: 30,
  summary: '計算する',
  overviewHtml: '<p>概要</p>',
  requires: [PY_LESSONS[0]!],
  files: [
    {
      path: 'main.py',
      starter: '# start\n',
      solution: 'def add(a, b):\n    return a + b\n',
      readonly: false
    },
    { path: 'data.py', starter: 'N = 1\n', solution: 'N = 1\n', readonly: true }
  ],
  entry: 'main.py',
  stdin: '',
  steps: [
    {
      id: 'add',
      title: '足し算',
      bodyHtml: '<p>add</p>',
      hintsHtml: [],
      tests: [
        { kind: 'expr', id: 'add.t1', name: 'add', expr: 'add(1, 2)', expected: '3', hidden: false }
      ]
    },
    {
      id: 'more',
      title: 'もっと',
      bodyHtml: '<p>more</p>',
      hintsHtml: [],
      tests: [
        { kind: 'expr', id: 'more.t1', name: 'a', expr: 'add(2, 2)', expected: '4', hidden: false },
        { kind: 'expr', id: 'more.t2', name: 'b', expr: 'add(0, 0)', expected: '0', hidden: true }
      ]
    }
  ],
  checklist: ['<em>読みやすい</em>', '名前が分かりやすい'],
  wrongAnswers: []
}

const JAVA_PROJECT: ProjectContent = {
  id: 'java.report',
  title: '成績表',
  language: 'java',
  difficulty: 2,
  estimatedMinutes: 30,
  summary: '集計する',
  overviewHtml: '<p>概要</p>',
  requires: [],
  files: [
    {
      path: 'Main.java',
      starter: 'void main() {}\n',
      solution: 'void main() { IO.println("x"); }\n',
      readonly: false
    }
  ],
  entry: 'Main.java',
  stdin: '',
  steps: [
    {
      id: 'sum',
      title: '合計',
      bodyHtml: '',
      hintsHtml: [],
      tests: [
        {
          kind: 'output',
          id: 'sum.t1',
          name: '公開',
          stdin: '1\n',
          expected: 'x',
          hidden: false,
          strict: false,
          contains: true
        },
        {
          kind: 'output',
          id: 'sum.t2',
          name: '隠し',
          stdin: 'secret\n',
          expected: 'secret-out',
          hidden: true,
          strict: false
        }
      ]
    }
  ],
  checklist: [],
  wrongAnswers: []
}

const PROJECT_BUNDLE: ContentBundle = {
  ...BUNDLE,
  projects: [PY_PROJECT, JAVA_PROJECT],
  achievements: [
    ...BUNDLE.achievements,
    {
      id: 'first-project',
      title: 'はじめての作品',
      description: 'd',
      icon: 'trophy',
      condition: { type: 'projects_completed', count: 1, language: null }
    }
  ]
}

function setup() {
  let now = new Date(2026, 11, 7, 10, 0, 0)
  const clock = () => now
  const db = openDatabase(':memory:')
  const content = new ContentService(PROJECT_BUNDLE)
  const profiles = new ProfileService(db, clock)
  const activity = new ActivityService(db, clock)
  const gamification = new GamificationService(db, content, activity, clock)
  const projects = new ProjectService(db, content, clock, gamification)
  const backup = new BackupService(db, clock)
  const user = profiles.create({
    username: 'はなこ',
    primaryLanguage: 'python',
    dailyGoalMinutes: 30
  })
  const totalXp = () =>
    (
      db
        .prepare('SELECT COALESCE(SUM(amount), 0) AS n FROM xp_events WHERE user_id = ?')
        .get(user.id) as { n: number }
    ).n
  return {
    db,
    content,
    profiles,
    activity,
    gamification,
    projects,
    backup,
    user,
    clock,
    totalXp,
    tick: (minutes = 1) => {
      now = new Date(now.getTime() + minutes * 60_000)
    },
    pass: (id: string, stepId: string, passed: string[]) =>
      projects.recordCheck(
        user,
        id,
        stepId,
        [{ path: 'main.py', content: 'def add(a, b):\n    return a + b\n' }],
        {
          status: 'ok',
          tests: ['add.t1', 'more.t1', 'more.t2'].map((t) => ({
            id: t,
            passed: passed.includes(t)
          }))
        }
      )
  }
}

const tmpDirs: string[] = []
afterEach(() => {
  for (const d of tmpDirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('出力に含まれているかの判定（contains）', () => {
  it('各行が順番どおりに含まれていればよい', () => {
    expect(outputContains('手を入力: あなた: グー\n結果: 1 勝\n', 'あなた: グー\n結果:')).toBe(true)
    expect(outputContains('結果: 1 勝\nあなた: グー\n', 'あなた: グー\n結果:')).toBe(false)
    expect(outputContains('合計: 372 点\n', '合計: 372 点')).toBe(true)
  })

  it('数字の途中では一致させない', () => {
    expect(outputContains('合計: 3720\n', '合計: 372')).toBe(false)
    expect(outputContains('合計: 1372\n', '372')).toBe(false)
    expect(outputContains('合計: 3720\n合計: 372\n', '合計: 372')).toBe(true)
  })

  it('空行・行末の空白・改行コードは気にしない', () => {
    expect(outputContains('a\r\nb  \r\n', '\na\n\nb\n')).toBe(true)
    expect(outputPasses('a\nb\n', { expected: 'b', strict: false, contains: true })).toBe(true)
    expect(outputPasses('a\nb\n', { expected: 'b', strict: false })).toBe(false)
  })
})

describe('教材のプロジェクト', () => {
  it('始めると初期コードのファイルができ、もう一度始めても同じものを返す', () => {
    const s = setup()
    expect(s.projects.overview(s.user).guided.map((g) => [g.id, g.status])).toEqual([
      ['python.calc-app', 'not_started'],
      ['java.report', 'not_started']
    ])
    expect(s.projects.guided(s.user, PY_PROJECT.id).record).toBeNull()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    expect(p.files).toEqual([
      { path: 'main.py', content: '# start\n' },
      { path: 'data.py', content: 'N = 1\n' }
    ])
    expect(p.steps).toEqual({ add: false, more: false })
    expect(s.projects.start(s.user, PY_PROJECT.id).id).toBe(p.id)
    expect(s.projects.overview(s.user).guided[0]).toMatchObject({
      userProjectId: p.id,
      status: 'in_progress',
      stepsPassed: 0
    })
  })

  it('画面に渡すプロジェクトに完成例・Java の隠しテストの中身を含めない', () => {
    const s = setup()
    const view = s.projects.guided(s.user, PY_PROJECT.id).project
    expect(JSON.stringify(view)).not.toContain('return a + b')
    expect(view.requires.map((r) => r.id)).toEqual([PY_LESSONS[0]])
    const java = s.content.getProjectView(JAVA_PROJECT.id)
    expect(JSON.stringify(java)).not.toContain('secret')
    expect(java.steps[0]!.tests[1]).toMatchObject({ name: '隠し', hidden: true })
  })

  it('保存できるのは教材のファイルだけで、変更できないファイルは教材のまま', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    expect(() => s.projects.saveFiles(s.user, p.id, [{ path: 'other.py', content: '' }])).toThrow(
      'このプロジェクトのファイルではありません'
    )
    s.projects.saveFiles(s.user, p.id, [
      { path: 'main.py', content: 'x = 1\n' },
      { path: 'data.py', content: 'N = 99\n' }
    ])
    expect(s.projects.get(s.user, p.id).files).toEqual([
      { path: 'main.py', content: 'x = 1\n' },
      { path: 'data.py', content: 'N = 1\n' }
    ])
    // 一部のファイルだけを送っても、ほかのファイルは消えない
    s.projects.saveFiles(s.user, p.id, [{ path: 'main.py', content: 'y = 2\n' }])
    expect(s.projects.get(s.user, p.id).files[0]!.content).toBe('y = 2\n')
  })

  it('手順を確かめると、その手順までの結果を記録する（途中の手順では完成しない）', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    const first = s.pass(p.id, 'add', ['add.t1'])
    expect(first.steps).toEqual([{ id: 'add', passed: true }])
    expect(first.completedNow).toBe(false)
    expect(first.project.steps).toEqual({ add: true, more: false })
    expect(first.project.files[0]!.content).toContain('return a + b')
    // 隠しテストに落ちた
    const second = s.pass(p.id, 'more', ['add.t1', 'more.t1'])
    expect(second.steps).toEqual([
      { id: 'add', passed: true },
      { id: 'more', passed: false }
    ])
    expect(second.project.status).toBe('in_progress')
    expect(s.totalXp()).toBe(0)
    expect(() => s.pass(p.id, 'nope', [])).toThrow('手順が見つかりません')
  })

  it('最後の手順まで合格すると完成し、XP と実績が付く（二重には付かない）', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    const done = s.pass(p.id, 'more', ['add.t1', 'more.t1', 'more.t2'])
    expect(done.completedNow).toBe(true)
    expect(done.project.status).toBe('completed')
    expect(done.project.completedAt).not.toBeNull()
    expect(s.totalXp()).toBe(XP_RULES.projectCompleted)
    const rewards = s.gamification.takeRewards(s.user)
    expect(rewards).toContainEqual({
      kind: 'xp',
      amount: XP_RULES.projectCompleted,
      reason: 'プロジェクト「計算アプリ」を完成'
    })
    expect(rewards.some((r) => r.kind === 'achievement' && r.id === 'first-project')).toBe(true)
    expect(s.projects.overview(s.user).guided[0]).toMatchObject({
      status: 'completed',
      stepsPassed: 2
    })

    // やり直して、もう一度完成させても XP は増えない
    const reset = s.projects.reset(s.user, p.id)
    expect(reset.status).toBe('completed')
    expect(reset.steps).toEqual({ add: false, more: false })
    expect(reset.files[0]!.content).toBe('# start\n')
    const again = s.pass(p.id, 'more', ['add.t1', 'more.t1', 'more.t2'])
    expect(again.completedNow).toBe(false)
    expect(s.totalXp()).toBe(XP_RULES.projectCompleted)
  })

  it('完成例を見てから完成させると、XP は少しだけ', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    const solution = s.projects.solution(s.user, p.id)
    expect(solution.files[0]!.content).toContain('return a + b')
    expect(s.projects.get(s.user, p.id).solutionViewed).toBe(true)
    s.pass(p.id, 'more', ['add.t1', 'more.t1', 'more.t2'])
    expect(s.totalXp()).toBe(XP_RULES.projectCompletedAfterSolution)
  })

  it('自分で確かめる項目のチェックを記録する', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    expect(s.projects.setSelfCheck(s.user, p.id, 1, true).selfChecks).toEqual({ 1: true })
    expect(s.projects.setSelfCheck(s.user, p.id, 1, false).selfChecks).toEqual({ 1: false })
    expect(() => s.projects.setSelfCheck(s.user, p.id, 2, true)).toThrow('見つかりません')
  })

  it('Java の結果は画面から受け取らない', () => {
    const s = setup()
    const p = s.projects.start(s.user, JAVA_PROJECT.id)
    expect(() =>
      s.projects.recordCheck(s.user, p.id, 'sum', p.files, { status: 'ok', tests: [] })
    ).toThrow('main プロセス')
    const plan = s.projects.javaCheckPlan(s.user, p.id, 'sum', [
      { path: 'Main.java', content: 'void main() { }\n' }
    ])
    expect(plan.tests.map((t) => t.id)).toEqual(['sum.t1', 'sum.t2'])
    expect(s.projects.get(s.user, p.id).files[0]!.content).toBe('void main() { }\n')
  })

  it('教材のプロジェクトは名前の変更・削除ができない', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    expect(() => s.projects.rename(s.user, p.id, 'x')).toThrow('名前の変更・削除')
    expect(() => s.projects.delete(s.user, p.id)).toThrow('名前の変更・削除')
  })

  it('起動時の backfill で、完成済みのプロジェクトの XP を付け直す', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    s.pass(p.id, 'more', ['add.t1', 'more.t1', 'more.t2'])
    s.db.prepare('DELETE FROM xp_events').run()
    s.gamification.backfill(s.user)
    expect(s.totalXp()).toBe(XP_RULES.projectCompleted)
  })
})

describe('自由制作', () => {
  it('作る・ファイルを追加する・名前を変える・削除する', () => {
    const s = setup()
    const p = s.projects.createFree(s.user, 'ねこのページ', 'css')
    expect(p.projectId).toBeNull()
    expect(p.entry).toBe('index.html')
    expect(p.files.map((f) => f.path)).toEqual(['index.html', 'style.css'])
    expect(p.files[0]!.content).toContain('<title>ねこのページ</title>')

    s.projects.saveFiles(s.user, p.id, [...p.files, { path: 'about.css', content: 'p {}' }])
    expect(s.projects.get(s.user, p.id).files.map((f) => f.path)).toEqual([
      'index.html',
      'style.css',
      'about.css'
    ])
    expect(() =>
      s.projects.saveFiles(s.user, p.id, [...p.files, { path: 'x.py', content: '' }])
    ).toThrow('.html・.css')
    expect(() => s.projects.saveFiles(s.user, p.id, [p.files[1]!])).toThrow(
      'index.html は削除できません'
    )
    expect(() =>
      s.projects.saveFiles(s.user, p.id, [...p.files, { path: 'STYLE.css', content: '' }])
    ).toThrow('同じ名前')

    expect(s.projects.rename(s.user, p.id, 'いぬのページ').title).toBe('いぬのページ')
    expect(s.projects.overview(s.user).free).toMatchObject([
      { id: p.id, title: 'いぬのページ', fileCount: 3 }
    ])
    s.projects.delete(s.user, p.id)
    expect(s.projects.overview(s.user).free).toEqual([])
    expect(() => s.projects.get(s.user, p.id)).toThrow('見つかりません')
  })

  it('教材から無くなったプロジェクトは自由制作として扱う', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    const other = new ProjectService(
      s.db,
      new ContentService({ ...PROJECT_BUNDLE, projects: [] }),
      s.clock
    )
    expect(other.overview(s.user).guided).toEqual([])
    expect(other.overview(s.user).free.map((f) => f.id)).toEqual([p.id])
    expect(other.get(s.user, p.id).files.map((f) => f.path)).toEqual(['main.py', 'data.py'])
  })

  it('フォルダに書き出す（同じ名前のフォルダがあれば別の名前にする）', async () => {
    const s = setup()
    const dir = mkdtempSync(join(tmpdir(), 'cq-export-'))
    tmpDirs.push(dir)
    const p = s.projects.createFree(s.user, 'a/b:c', 'python')
    const first = await s.projects.exportTo(s.user, p.id, dir)
    expect(first).toBe(join(dir, 'a_b_c'))
    expect(readFileSync(join(first, 'main.py'), 'utf8')).toContain('print("こんにちは！")')
    const second = await s.projects.exportTo(s.user, p.id, dir)
    expect(second).toBe(join(dir, 'a_b_c (2)'))
    expect(existsSync(join(second, 'main.py'))).toBe(true)
    expect(ProjectService.folderName('CON')).toBe('project')
    expect(ProjectService.folderName('  ')).toBe('project')
  })
})

describe('バックアップ', () => {
  it('プロジェクトとファイル・確認の記録も書き出して、別のプロフィールとして読み込める', () => {
    const s = setup()
    const p = s.projects.start(s.user, PY_PROJECT.id)
    s.pass(p.id, 'add', ['add.t1'])
    s.projects.setSelfCheck(s.user, p.id, 0, true)
    const free = s.projects.createFree(s.user, '自由', 'java')

    const file = s.backup.exportData(s.user, { appVersion: '0.4.0', contentVersion: 'test' })
    expect(file.data.user_projects).toHaveLength(2)
    const preview = s.backup.preview(s.backup.parse(JSON.parse(JSON.stringify(file))))
    const copyId = s.backup.applyImport(preview.token, 'copy')
    const copy = s.profiles.switchTo(copyId)
    const restored = s.projects.get(copy, p.id)
    expect(restored.steps).toEqual({ add: true, more: false })
    expect(restored.selfChecks).toEqual({ 0: true })
    expect(restored.files[0]!.content).toContain('return a + b')
    expect(s.projects.get(copy, free.id).language).toBe('java')
    // 元のプロフィールのデータはそのまま
    expect(s.projects.get(s.user, p.id).id).toBe(p.id)
  })

  it('Phase 3 のバックアップ（プロジェクトの表が無い）も読み込める', () => {
    const s = setup()
    const file = s.backup.exportData(s.user, {
      appVersion: '0.3.0',
      contentVersion: 'test'
    }) as unknown as {
      data: Record<string, unknown>
    }
    delete file.data.user_projects
    delete file.data.project_files
    delete file.data.project_checks
    const preview = s.backup.preview(s.backup.parse(JSON.parse(JSON.stringify(file))))
    const id = s.backup.applyImport(preview.token, 'copy')
    expect(s.projects.overview(s.profiles.switchTo(id)).free).toEqual([])
  })
})

describe('プロジェクトの IPC', () => {
  function handlers(dir: string | null = null) {
    const s = setup()
    s.profiles.switchTo(s.user.id)
    const h = createHandlers({
      content: s.content,
      profiles: s.profiles,
      progress: new ProgressService(s.db, s.content, s.activity),
      activity: s.activity,
      exercises: new ExerciseService(s.db, s.content, s.activity),
      gamification: s.gamification,
      analytics: new AnalyticsService(s.db, s.content, s.activity),
      backup: s.backup,
      projects: s.projects,
      dialogs: {
        chooseSavePath: () => Promise.resolve(null),
        chooseOpenPath: () => Promise.resolve(null),
        chooseDirectory: () => Promise.resolve(dir)
      },
      ...aiDeps(s.db, s.content, s.activity),
      java: new JavaRunner(null),
      appInfo: () => ({
        version: '0',
        contentVersion: 'test',
        dataPath: ':memory:',
        isPackaged: false
      })
    })
    return { s, h }
  }

  it('入力を検証し、始めたプロジェクトを返す', async () => {
    const { h } = handlers()
    const bad = await dispatchIpc(h, 'projects:start', { projectId: 'Python/../x' })
    expect(bad.ok).toBe(false)
    const r = await dispatchIpc(h, 'projects:start', { projectId: PY_PROJECT.id })
    const started = (r.ok ? r.data : null) as UserProjectDetail | null
    expect(started?.projectId).toBe(PY_PROJECT.id)
    const solution = await dispatchIpc(h, 'projects:getSolution', {
      userProjectId: started?.id,
      confirm: false
    })
    expect(solution.ok).toBe(false)
  })

  it('名前に改行などの制御文字は使えない', async () => {
    const { h } = handlers()
    for (const title of ['a\nb', 'a\tb']) {
      const r = await dispatchIpc(h, 'projects:createFree', { title, language: 'java' })
      expect(r.ok, title).toBe(false)
    }
    const ok = await dispatchIpc(h, 'projects:createFree', { title: ' 図書 ', language: 'java' })
    expect(ok.ok && (ok.data as UserProjectDetail).title).toBe('図書')
  })

  it('書き出し：フォルダの選択を取り消したら null', async () => {
    const { h, s } = handlers(null)
    const p = s.projects.createFree(s.user, 'x', 'python')
    const r = await dispatchIpc(h, 'projects:export', { userProjectId: p.id })
    expect(r).toEqual({ ok: true, data: null })
  })

  it('Java の実行環境が無いときは、確認の結果を記録しない', async () => {
    const { h, s } = handlers()
    const p = s.projects.start(s.user, JAVA_PROJECT.id)
    const r = await dispatchIpc(h, 'projects:checkJava', {
      userProjectId: p.id,
      stepId: 'sum',
      files: [{ path: 'Main.java', content: 'void main() {}' }]
    })
    expect(r.ok).toBe(false)
    expect(s.projects.get(s.user, p.id).steps).toEqual({ sum: false })
  })
})
