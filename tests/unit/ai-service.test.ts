/**
 * AI 講師（Phase 5）：AiService（同意・API キー・ヒントの段階・回答の中継）と
 * AiStudyService（類似問題・学習アドバイス）、IPC、バックアップ。AI は通信しない仮のものを使う。
 */
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'
import { FakeTutor } from '../../src/main/ai/fake-tutor'
import { AiKeyStore } from '../../src/main/ai/key-store'
import {
  TutorError,
  type AiTutor,
  type TutorPrompt,
  type TutorStreamHandlers
} from '../../src/main/ai/tutor'
import { ContentService } from '../../src/main/content/content-service'
import { openDatabase } from '../../src/main/db/database'
import { dispatchIpc } from '../../src/main/ipc/dispatch'
import { createHandlers } from '../../src/main/ipc/handlers'
import { JavaRunner } from '../../src/main/java/java-runner'
import { ActivityService } from '../../src/main/services/activity-service'
import { AiService } from '../../src/main/services/ai-service'
import { AiStudyService } from '../../src/main/services/ai-study-service'
import { AnalyticsService } from '../../src/main/services/analytics-service'
import { BackupService } from '../../src/main/services/backup-service'
import { ExerciseService } from '../../src/main/services/exercise-service'
import { GamificationService } from '../../src/main/services/gamification-service'
import { ProfileService } from '../../src/main/services/profile-service'
import { ProgressService } from '../../src/main/services/progress-service'
import { ProjectService } from '../../src/main/services/project-service'
import type { AiAskInput, AiStreamEvent, AiTarget } from '../../src/shared/ai'
import { MAX_AI_CODE_CHARS } from '../../src/shared/ai'
import { emptyResult, type RunRequest, type RunResult } from '../../src/shared/runner-types'
import type {
  CodeQuestionContent,
  ContentBundle,
  ProjectContent,
  QuestionContent
} from '../../src/shared/types'
import { fakeSafeStorage } from './handler-deps'
import { BUNDLE, JAVA_LESSON, PY_LESSONS, Q1, QCODE } from './phase3-fixture'

const KEY = 'sk-ant-test-' + 'k'.repeat(32)
const USERNAME = 'ひみつのなまえ'

const QHIDDEN: CodeQuestionContent = {
  ...QCODE,
  id: 'python.l1.u0.q-hidden',
  title: '隠しテストのある問題',
  files: [{ path: 'main.py', starter: '', solution: 'print(input())', readonly: false }],
  tests: [
    {
      kind: 'output',
      id: 't1',
      name: '公開',
      stdin: 'a',
      expected: 'a',
      hidden: false,
      strict: false
    },
    {
      kind: 'output',
      id: 't2',
      name: '隠し',
      stdin: 'SECRET-IN',
      expected: 'SECRET-OUT',
      hidden: true,
      strict: false
    }
  ]
}

const QJAVA: CodeQuestionContent = {
  ...QCODE,
  id: 'java.l1.u0.q-java',
  title: 'Java の問題',
  language: 'java',
  lessonId: JAVA_LESSON,
  files: [
    {
      path: 'Main.java',
      starter: '',
      solution:
        'public class Main { public static void main(String[] a) { System.out.println(1); } }',
      readonly: false
    }
  ],
  entry: 'Main.java'
}

const PROJECT: ProjectContent = {
  id: 'python.tiny',
  title: '小さな作品',
  language: 'python',
  difficulty: 1,
  estimatedMinutes: 10,
  summary: 's',
  overviewHtml: '<p>概要</p>',
  requires: [PY_LESSONS[0]!],
  files: [{ path: 'main.py', starter: '', solution: 'print(1)', readonly: false }],
  entry: 'main.py',
  stdin: '',
  steps: [
    {
      id: 'show',
      title: '表示する',
      bodyHtml: '<p>表示</p>',
      hintsHtml: [],
      tests: [
        {
          kind: 'output',
          id: 'show.t1',
          name: '隠し',
          stdin: '',
          expected: 'PROJECT-SECRET',
          hidden: true,
          strict: false
        }
      ]
    }
  ],
  checklist: [],
  wrongAnswers: []
}

function bundle(): ContentBundle {
  const b = structuredClone({ ...BUNDLE, projects: [PROJECT] })
  for (const q of [QHIDDEN, QJAVA] as QuestionContent[]) {
    b.questions[q.id] = q
    b.courses
      .find((c) => c.id === q.language)!
      .levels[0]!.units[0]!.questions.push({
        id: q.id,
        title: q.title,
        type: q.type,
        language: q.language,
        difficulty: q.difficulty,
        estimatedMinutes: q.estimatedMinutes,
        lessonId: q.lessonId
      })
  }
  b.lessons[PY_LESSONS[0]!]!.objectives = ['print で表示できる']
  return b
}

/** 渡された依頼を記録する AI */
class RecordingTutor implements AiTutor {
  readonly prompts: TutorPrompt[] = []
  constructor(private readonly inner: AiTutor) {}
  get provider() {
    return this.inner.provider
  }
  get model() {
    return this.inner.model
  }
  get fake() {
    return this.inner.fake
  }
  stream(p: TutorPrompt, h: TutorStreamHandlers, s: AbortSignal) {
    this.prompts.push(p)
    return this.inner.stream(p, h, s)
  }
  generate<T>(p: TutorPrompt, schema: z.ZodType<T>) {
    this.prompts.push(p)
    return this.inner.generate(p, schema)
  }
  verify() {
    return this.inner.verify()
  }
}

/** 決まった動きをする AI（テストごとに一部を差し替える） */
function scriptedTutor(over: Partial<AiTutor>): AiTutor {
  const base = new FakeTutor()
  return {
    provider: base.provider,
    model: base.model,
    fake: true,
    stream: (p, h, s) => base.stream(p, h, s),
    generate: (p, schema) => base.generate(p, schema),
    verify: () => base.verify(),
    ...over
  }
}

const javaUnavailable = () =>
  Promise.resolve(emptyResult('unavailable', { notice: 'JDK を準備できませんでした' }))

function setup(opts: { tutor?: AiTutor; runJava?: (req: RunRequest) => Promise<RunResult> } = {}) {
  let now = new Date(2026, 11, 7, 10, 0, 0)
  const clock = () => now
  const db = openDatabase(':memory:')
  const content = new ContentService(bundle())
  const profiles = new ProfileService(db, clock)
  const activity = new ActivityService(db, clock)
  const exercises = new ExerciseService(db, content, activity, clock)
  const projects = new ProjectService(db, content, clock)
  const analytics = new AnalyticsService(db, content, activity)
  const keyFile = join(mkdtempSync(join(tmpdir(), 'cq-ai-')), 'ai-key.bin')
  const keyStore = new AiKeyStore(keyFile, fakeSafeStorage())
  const tutor = new RecordingTutor(opts.tutor ?? new FakeTutor())
  const events: AiStreamEvent[] = []
  const ai = new AiService({
    db,
    content,
    exercises,
    projects,
    keyStore,
    tutor,
    emit: (e) => events.push(e),
    now: clock
  })
  const aiStudy = new AiStudyService({
    db,
    ai,
    content,
    exercises,
    analytics,
    runJava: opts.runJava ?? javaUnavailable,
    now: clock
  })
  const user = profiles.create({
    username: USERNAME,
    primaryLanguage: 'python',
    dailyGoalMinutes: 30
  })
  const question = (questionId: string): AiTarget => ({ type: 'question', questionId })
  const ask = (input: Partial<AiAskInput> & Pick<AiAskInput, 'target' | 'kind'>) =>
    ai.ask(user, { files: [{ path: 'main.py', content: 'print(1)' }], run: null, ...input })
  /** 回答が終わるまで待つ */
  const finished = (requestId: string) =>
    vi.waitFor(
      () => {
        const e = events.find(
          (x) => x.requestId === requestId && (x.type === 'done' || x.type === 'error')
        )
        if (!e) throw new Error('まだ終わっていない')
        return e
      },
      { timeout: 5_000, interval: 5 }
    )
  const textOf = (requestId: string) =>
    events
      .filter((e) => e.requestId === requestId && e.type === 'delta')
      .map((e) => (e.type === 'delta' ? e.text : ''))
      .join('')
  const requestRow = (id: string) =>
    db.prepare('SELECT * FROM ai_requests WHERE id = ?').get(id) as
      | { kind: string; status: string; level: number; input_tokens: number; target_id: string }
      | undefined
  return {
    db,
    content,
    profiles,
    activity,
    exercises,
    projects,
    analytics,
    keyStore,
    keyFile,
    tutor,
    events,
    ai,
    aiStudy,
    user,
    clock,
    question,
    ask,
    finished,
    textOf,
    requestRow,
    ready: async () => {
      await ai.setConsent(user, true)
      await ai.saveKey(user, KEY)
    },
    lastPromptText: () =>
      [tutor.prompts.at(-1)!.system, ...tutor.prompts.at(-1)!.blocks.map((b) => b.text)].join('\n'),
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms)
    },
    failCode: (questionId: string) =>
      exercises.submitCodeResult(user, questionId, [{ path: 'main.py', content: 'x' }], {
        status: 'ok',
        tests: [{ id: 't1', passed: false }],
        durationMs: 1
      })
  }
}

// ---------- 設定 ----------

describe('AiService：同意と API キー', () => {
  it('状態には API キーそのものを含めない', async () => {
    const s = setup()
    expect(await s.ai.status(s.user)).toMatchObject({
      provider: 'テスト用の仮の AI',
      consented: false,
      hasKey: false,
      keyStorage: 'os',
      usageThisMonth: 0,
      fake: true
    })
    await s.ready()
    const status = await s.ai.status(s.user)
    expect(status).toMatchObject({ consented: true, hasKey: true })
    expect(JSON.stringify(status)).not.toContain(KEY)
    expect(readFileSync(s.keyFile, 'utf8')).toBe(`enc:${KEY}`)
  })

  it('同意と API キーがそろうまで問い合わせない', async () => {
    const s = setup()
    const target = s.question(QCODE.id)
    expect(() => s.ask({ target, kind: 'explain' })).toThrow(/同意/)
    await s.ai.setConsent(s.user, true)
    expect(() => s.ask({ target, kind: 'explain' })).toThrow(/API キー/)
    await s.ai.saveKey(s.user, KEY)
    expect(s.ask({ target, kind: 'explain' }).requestId).toBeTruthy()
    await s.ai.setConsent(s.user, false)
    expect(() => s.ask({ target, kind: 'explain' })).toThrow(/同意/)
    await expect(s.aiStudy.generate(s.user, QCODE.id, false)).rejects.toThrow(/同意/)
    await expect(s.aiStudy.createAdvice(s.user)).rejects.toThrow(/同意/)
    expect(s.tutor.prompts).toHaveLength(1)
  })

  it('送る内容の説明を変えたら（版が違えば）、同意し直してもらう', async () => {
    const s = setup()
    await s.ready()
    s.db
      .prepare("UPDATE app_state SET value = ? WHERE key = 'ai.consent'")
      .run(JSON.stringify({ version: 0, at: '2026-01-01' }))
    expect((await s.ai.status(s.user)).consented).toBe(false)
  })

  it('接続の確認：キーが無ければ確かめない。失敗は画面に出せるエラーにする', async () => {
    const s = setup({
      tutor: scriptedTutor({
        verify: () => Promise.reject(new TutorError('AUTH', 'キーが正しくありません'))
      })
    })
    await expect(s.ai.testKey()).rejects.toMatchObject({ code: 'AI_NOT_READY' })
    await s.ready()
    await expect(s.ai.testKey()).rejects.toMatchObject({
      code: 'AI_FAILED',
      message: 'キーが正しくありません'
    })
    await s.ai.deleteKey(s.user)
    expect((await s.ai.status(s.user)).hasKey).toBe(false)
  })
})

// ---------- 質問する ----------

describe('AiService：ヒントと聞き方', () => {
  it('ヒントは段階 1 から順に。見た段階を記録し、同じ段階は何度でも見られる', async () => {
    const s = setup()
    await s.ready()
    const target = s.question(QCODE.id)
    expect(() => s.ask({ target, kind: 'hint', level: 2 })).toThrow(/段階 1 から/)

    const first = s.ask({ target, kind: 'hint', level: 1 })
    const done = await s.finished(first.requestId)
    expect(done).toMatchObject({ type: 'done', stopReason: 'end', state: { hintLevel: 1 } })
    expect(s.textOf(first.requestId)).toContain('テスト用の仮の AI 講師')
    expect(s.lastPromptText()).toContain('ヒント（段階 1）をください。')
    expect(s.requestRow(first.requestId)).toMatchObject({ kind: 'hint', level: 1, status: 'ok' })

    // 段階を省略すると次の段階
    const second = s.ask({ target, kind: 'hint' })
    await s.finished(second.requestId)
    expect(s.lastPromptText()).toContain('ヒント（段階 2）')
    expect(s.lastPromptText()).toContain('段階 1 までのヒントを見ています')
    expect(s.ai.targetState(s.user, target).hintLevel).toBe(2)

    const again = s.ask({ target, kind: 'hint', level: 1 })
    await s.finished(again.requestId)
    expect(s.ai.targetState(s.user, target).hintLevel).toBe(2)
    // 別の問題は段階 0 から
    expect(s.ai.targetState(s.user, s.question(QHIDDEN.id)).hintLevel).toBe(0)
  })

  it('AI に渡すのは学習済みの範囲と公開テストだけ（隠しテストの中身と名前は渡さない）', async () => {
    const s = setup()
    await s.ready()
    const r = s.ask({
      target: s.question(QHIDDEN.id),
      kind: 'error',
      run: {
        status: 'ok',
        stdout: 'b',
        stderr: '',
        diagnostics: [],
        tests: [
          { name: '公開', passed: false, hidden: false, expected: 'a', actual: 'b' },
          { name: '隠し', passed: false, hidden: true }
        ]
      }
    })
    await s.finished(r.requestId)
    const text = s.lastPromptText()
    // フィクスチャのレッスン一覧では、タイトルが ID になっている
    expect(text).toContain(`${PY_LESSONS[0]}：print で表示できる`)
    expect(text).toContain(`- ${PY_LESSONS[1]}：`)
    expect(text).toContain('隠しテストが 1 件（内容は非公開）')
    expect(text).toContain('不合格：隠しテスト（内容は非公開）')
    expect(text).not.toContain('SECRET')
    expect(text).not.toContain(USERNAME)
    expect(text).not.toContain(KEY)
  })

  it('エラーの説明は実行の後、質問は文章が必要。長すぎるコードは送らず、記録もしない', async () => {
    const s = setup()
    await s.ready()
    const target = s.question(QCODE.id)
    expect(() => s.ask({ target, kind: 'error' })).toThrow(/実行してから/)
    expect(() => s.ask({ target, kind: 'ask' })).toThrow(/質問を書いて/)
    expect(() =>
      s.ask({
        target,
        kind: 'explain',
        files: [{ path: 'main.py', content: 'x'.repeat(MAX_AI_CODE_CHARS + 1) }]
      })
    ).toThrow(/長すぎる/)
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM ai_requests').get()).toEqual({ n: 0 })
  })

  it('解答例の解説は、2 回採点するか解答例を見た後だけ。使うと解答例を見たことになる', async () => {
    const s = setup()
    await s.ready()
    const target = s.question(QCODE.id)
    expect(s.ai.targetState(s.user, target).answerLockedReason).toMatch(/2 回以上/)
    expect(() => s.ask({ target, kind: 'answer' })).toThrow(/2 回以上/)
    expect(s.tutor.prompts).toHaveLength(0)
    expect(s.exercises.progress(s.user, QCODE.id).solutionViewed).toBe(false)

    s.failCode(QCODE.id)
    s.failCode(QCODE.id)
    expect(s.ai.targetState(s.user, target).answerLockedReason).toBeNull()
    const r = s.ask({ target, kind: 'answer' })
    await s.finished(r.requestId)
    expect(s.lastPromptText()).toContain('<解答例>\n--- main.py ---\nprint(1)')
    expect(s.exercises.progress(s.user, QCODE.id).solutionViewed).toBe(true)
  })

  it('使える聞き方は、問い合わせ先によって決まる', async () => {
    const s = setup()
    await s.ready()
    expect(() => s.ai.targetState(s.user, s.question(Q1.id))).toThrow(/この形式の問題/)

    const playground: AiTarget = { type: 'playground', language: 'java' }
    expect(s.ai.targetState(s.user, playground).kinds).toEqual(['error', 'explain', 'ask'])
    expect(() => s.ask({ target: playground, kind: 'hint', level: 1 })).toThrow(/ヒントは/)
    expect(() => s.ask({ target: playground, kind: 'answer' })).toThrow(/問題を解くときだけ/)

    const free = s.projects.createFree(s.user, '自由', 'python')
    expect(
      s.ai.targetState(s.user, { type: 'project', userProjectId: free.id, stepId: null }).kinds
    ).toEqual(['error', 'explain', 'ask'])

    const guided = s.projects.start(s.user, PROJECT.id)
    const step: AiTarget = { type: 'project', userProjectId: guided.id, stepId: 'show' }
    expect(s.ai.targetState(s.user, step).kinds).toEqual(['hint', 'error', 'explain', 'ask'])
    expect(() =>
      s.ai.targetState(s.user, { type: 'project', userProjectId: guided.id, stepId: 'nope' })
    ).toThrow(/手順が見つかりません/)
    const r = s.ask({ target: step, kind: 'hint', level: 1 })
    await s.finished(r.requestId)
    expect(s.requestRow(r.requestId)?.target_id).toBe(`${guided.id}:show`)
    expect(s.lastPromptText()).toContain('今取り組んでいる手順：表示する')
    expect(s.lastPromptText()).not.toContain('PROJECT-SECRET')
    expect(s.ai.targetState(s.user, step).hintLevel).toBe(1)
  })

  it('止めると canceled で終わる。新しく聞くと、前の回答は止まる', async () => {
    const s = setup()
    await s.ready()
    const target = s.question(QCODE.id)
    const slow = s.ask({ target, kind: 'ask', message: 'FAKE_SLOW' })
    s.ai.cancel(s.user, 'not-this-one')
    s.ai.cancel(s.user, slow.requestId)
    expect(await s.finished(slow.requestId)).toMatchObject({ type: 'done', stopReason: 'canceled' })
    expect(s.requestRow(slow.requestId)?.status).toBe('canceled')

    const a = s.ask({ target, kind: 'ask', message: 'FAKE_SLOW' })
    const b = s.ask({ target, kind: 'explain' })
    expect(await s.finished(a.requestId)).toMatchObject({ stopReason: 'canceled' })
    expect(await s.finished(b.requestId)).toMatchObject({ stopReason: 'end' })

    // 同意を取り消したら、受け取り中の回答も止める
    const c = s.ask({ target, kind: 'ask', message: 'FAKE_SLOW' })
    await s.ai.setConsent(s.user, false)
    expect(await s.finished(c.requestId)).toMatchObject({ stopReason: 'canceled' })
  })

  it('エラーは error で知らせる。利用回数は答えられたものだけ数える', async () => {
    const s = setup()
    await s.ready()
    const target = s.question(QCODE.id)
    const failed = s.ask({ target, kind: 'ask', message: 'FAKE_ERROR' })
    expect(await s.finished(failed.requestId)).toMatchObject({
      type: 'error',
      code: 'RATE_LIMIT'
    })
    expect(s.requestRow(failed.requestId)?.status).toBe('error')
    const ok = s.ask({ target, kind: 'explain' })
    await s.finished(ok.requestId)
    expect((await s.ai.status(s.user)).usageThisMonth).toBe(1)
    // 翌月は 0 から
    s.advance(31 * 24 * 60 * 60 * 1000)
    expect((await s.ai.status(s.user)).usageThisMonth).toBe(0)
  })

  it('別のモデルに切り替わったら reset を送る。使った量を記録する', async () => {
    const s = setup({
      tutor: scriptedTutor({
        stream: (_p, h) => {
          h.onText('捨てる')
          h.onRestart()
          h.onText('残す')
          return Promise.resolve({
            stopReason: 'max_tokens',
            usage: { inputTokens: 5, outputTokens: 7 }
          })
        }
      })
    })
    await s.ready()
    const r = s.ask({ target: s.question(QCODE.id), kind: 'explain' })
    await s.finished(r.requestId)
    expect(s.events.filter((e) => e.requestId === r.requestId).map((e) => e.type)).toEqual([
      'delta',
      'reset',
      'delta',
      'done'
    ])
    expect(s.events.at(-1)).toMatchObject({ stopReason: 'max_tokens' })
    expect(s.requestRow(r.requestId)).toMatchObject({ status: 'ok', input_tokens: 5 })
  })

  it('予期しないエラーは、中身を出さずに FAILED にする', async () => {
    const s = setup({
      tutor: scriptedTutor({ stream: () => Promise.reject(new Error('内部の詳しい話')) })
    })
    await s.ready()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const r = s.ask({ target: s.question(QCODE.id), kind: 'explain' })
    const e = await s.finished(r.requestId)
    expect(e).toMatchObject({ type: 'error', code: 'FAILED' })
    expect(JSON.stringify(e)).not.toContain('内部の詳しい話')
    vi.restoreAllMocks()
  })
})

// ---------- 類似問題 ----------

const JAVA_PRACTICE = {
  title: '3 を表示',
  prompt: '3 を表示してください。',
  starter:
    'public class Main {\n  public static void main(String[] a) {\n    // ここに書く\n  }\n}\n',
  solution:
    'public class Main {\n  public static void main(String[] a) {\n    System.out.println(3);\n  }\n}\n',
  tests: ['a', 'b', 'c'].map((name) => ({
    name,
    kind: 'output' as const,
    stdin: '',
    expr: '',
    expected: '3'
  })),
  hints: ['println を使います'],
  explanation: 'println で表示します。'
}

const javaTutor = scriptedTutor({
  generate: <T>(_p: TutorPrompt, schema: z.ZodType<T>) =>
    Promise.resolve({
      value: schema.parse(JAVA_PRACTICE),
      usage: { inputTokens: 1, outputTokens: 1 }
    })
})

/** 完成例（println(3)）なら全テストに合格し、それ以外は不合格になる Java の実行 */
const fakeJava = (req: RunRequest): Promise<RunResult> => {
  const passed = req.files[0]!.content.includes('println(3)')
  return Promise.resolve(
    emptyResult('ok', {
      stdout: passed ? '3' : '',
      tests: (req.tests ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        passed,
        hidden: t.hidden,
        expected: '3',
        actual: passed ? '3' : ''
      }))
    })
  )
}

describe('AiStudyService：類似問題', () => {
  it('Python：作った問題は、画面で確かめるまで見せない', async () => {
    const s = setup()
    await s.ready()
    const c = await s.aiStudy.generate(s.user, QCODE.id, false)
    expect(c).toMatchObject({ language: 'python', status: 'pending', rejectedReason: null })
    expect(c.check?.solution).toContain('print(a + b)')
    expect(c.check?.tests.map((t) => t.hidden)).toEqual([false, false, true])
    expect(s.aiStudy.list(s.user)).toEqual([])
    expect(() => s.aiStudy.get(s.user, c.id)).toThrow(/見つかりません/)
    // 依頼には元の問題の模範解答と、学習済みの範囲を入れる
    expect(s.lastPromptText()).toContain('--- main.py ---\nprint(1)')
    expect(s.lastPromptText()).toContain(`${PY_LESSONS[0]}：print で表示できる`)
    expect(s.lastPromptText()).not.toContain(USERNAME)

    const ready = s.aiStudy.confirm(s.user, {
      id: c.id,
      solutionPassed: true,
      starterFailed: true
    })
    expect(ready).toMatchObject({ status: 'ready', check: null })
    expect(() =>
      s.aiStudy.confirm(s.user, { id: c.id, solutionPassed: true, starterFailed: true })
    ).toThrow(/確かめる必要がありません/)
    expect(s.aiStudy.list(s.user)).toMatchObject([
      { id: c.id, sourceQuestionId: QCODE.id, sourceTitle: 'code', attempts: 0, solvedAt: null }
    ])
    const view = s.aiStudy.get(s.user, c.id)
    expect(view).toMatchObject({ entry: 'main.py', lastCode: null, canViewSolution: false })
    expect(view.tests).toHaveLength(3)
    expect(s.db.prepare("SELECT status FROM ai_requests WHERE kind = 'generate'").get()).toEqual({
      status: 'ok'
    })
  })

  it.each([
    [false, true, '完成例がテストに合格しませんでした'],
    [true, false, '初期コードのままでテストに合格してしまいました']
  ])(
    '確かめで不合格なら使わない（完成例 %s・初期コードで不合格 %s）',
    async (sol, start, reason) => {
      const s = setup()
      await s.ready()
      const c = await s.aiStudy.generate(s.user, QCODE.id, false)
      expect(
        s.aiStudy.confirm(s.user, { id: c.id, solutionPassed: sol, starterFailed: start })
      ).toMatchObject({ status: 'rejected', rejectedReason: reason })
      expect(s.aiStudy.list(s.user)).toEqual([])
    }
  )

  it('2 回採点するか正解すると、解答例を確認なしで見られる', async () => {
    const s = setup()
    await s.ready()
    const { id } = await s.aiStudy.generate(s.user, QCODE.id, false)
    s.aiStudy.confirm(s.user, { id, solutionPassed: true, starterFailed: true })
    const files = [{ path: 'main.py', content: 'print(0)' }]
    expect(s.aiStudy.recordAttempt(s.user, { id, files, passed: false })).toMatchObject({
      attempts: 1,
      lastCode: 'print(0)',
      canViewSolution: false
    })
    expect(() => s.aiStudy.solution(s.user, id, false)).toThrow(/2 回以上/)
    expect(s.aiStudy.solution(s.user, id, true).solution).toContain('print(a + b)')
    const solved = s.aiStudy.recordAttempt(s.user, { id, files, passed: true })
    expect(solved.solvedAt).not.toBeNull()
    expect(solved.canViewSolution).toBe(true)
    // 正解した後に不合格でも、正解した記録は残る
    expect(s.aiStudy.recordAttempt(s.user, { id, files, passed: false }).solvedAt).toBe(
      solved.solvedAt
    )
    await expect(s.aiStudy.gradeJava(s.user, { id, files })).rejects.toThrow(/Java の練習問題では/)
  })

  it('選択式の問題からは作れない。形の正しくない問題は使わない', async () => {
    const s = setup()
    await s.ready()
    await expect(s.aiStudy.generate(s.user, Q1.id, false)).rejects.toThrow(/コードを書く問題だけ/)
    // 仮の AI は Python の問題を返すので、Java では Main クラスが無い
    await expect(s.aiStudy.generate(s.user, QJAVA.id, false)).rejects.toMatchObject({
      code: 'AI_FAILED',
      message: expect.stringContaining('Main クラス')
    })
  })

  it('Java：main で実際に実行して確かめる。実行できなければ使わない', async () => {
    const s = setup({ tutor: javaTutor })
    await s.ready()
    const c = await s.aiStudy.generate(s.user, QJAVA.id, false)
    expect(c).toMatchObject({
      language: 'java',
      status: 'rejected',
      rejectedReason: 'JDK を準備できませんでした',
      check: null
    })
  })

  it('Java：合格する問題は、隠しテストを渡さずに見せ、main で採点する', async () => {
    const s = setup({ tutor: javaTutor, runJava: fakeJava })
    await s.ready()
    const c = await s.aiStudy.generate(s.user, QJAVA.id, false)
    expect(c).toMatchObject({ status: 'ready', rejectedReason: null })
    const view = s.aiStudy.get(s.user, c.id)
    expect(view.entry).toBe('Main.java')
    expect(view.tests.map((t) => t.hidden)).toEqual([false, false])

    const wrong = await s.aiStudy.gradeJava(s.user, {
      id: c.id,
      files: [{ path: 'Main.java', content: JAVA_PRACTICE.starter }]
    })
    const hidden = wrong.result.tests!.find((t) => t.hidden)!
    expect(hidden.expected).toBeUndefined()
    expect(hidden.actual).toBeUndefined()
    expect(wrong.view).toMatchObject({ attempts: 1, solvedAt: null })

    const right = await s.aiStudy.gradeJava(s.user, {
      id: c.id,
      files: [{ path: 'Main.java', content: JAVA_PRACTICE.solution }]
    })
    expect(right.view.solvedAt).not.toBeNull()
    expect(() => s.aiStudy.recordAttempt(s.user, { id: c.id, files: [], passed: true })).toThrow(
      /ai:gradeJava/
    )
  })

  it('確かめないまま 1 日たった問題は、次に作るときに消す', async () => {
    const s = setup()
    await s.ready()
    const old = await s.aiStudy.generate(s.user, QCODE.id, false)
    s.advance(25 * 60 * 60 * 1000)
    await s.aiStudy.generate(s.user, QCODE.id, true)
    expect(s.ai.repo.getQuestion(s.user.id, old.id)).toBeFalsy()
    expect(s.lastPromptText()).toContain('作り直して')
  })
})

// ---------- 学習アドバイス ----------

describe('AiStudyService：学習アドバイス', () => {
  it('AI に渡すのは集計と候補だけ。作ったアドバイスは保存する', async () => {
    const s = setup()
    const material = s.aiStudy.adviceMaterial(s.user)
    expect(material.facts.join('\n')).not.toContain(USERNAME)
    expect(material.candidates).toContainEqual(
      expect.objectContaining({ key: `lesson:${PY_LESSONS[0]}`, kind: 'lesson' })
    )
    expect(s.aiStudy.getAdvice(s.user)).toBeNull()

    await s.ready()
    const advice = await s.aiStudy.createAdvice(s.user)
    expect(advice.summaryMarkdown).toContain('仮の AI')
    expect(s.aiStudy.getAdvice(s.user)).toEqual(advice)
    expect(s.lastPromptText()).not.toContain(USERNAME)
    expect(
      s.db.prepare("SELECT target_type, status FROM ai_requests WHERE kind = 'advice'").get()
    ).toEqual({ target_type: 'progress', status: 'ok' })
  })

  it('候補に無いおすすめは取り除く', async () => {
    const s = setup({
      tutor: scriptedTutor({
        generate: <T>(_p: TutorPrompt, schema: z.ZodType<T>) =>
          Promise.resolve({
            value: schema.parse({
              summary: 'よくできています。',
              recommendations: [
                { id: `lesson:${PY_LESSONS[0]}`, reason: '最初のレッスンです' },
                { id: 'question:does-not-exist', reason: '無い' }
              ]
            }),
            usage: { inputTokens: 1, outputTokens: 1 }
          })
      })
    })
    await s.ready()
    const advice = await s.aiStudy.createAdvice(s.user)
    expect(advice.items).toEqual([
      { kind: 'lesson', id: PY_LESSONS[0], title: PY_LESSONS[0], reason: '最初のレッスンです' }
    ])
  })

  it('AI が答えられなければ、エラーにして記録する', async () => {
    const s = setup({
      tutor: scriptedTutor({
        generate: () => Promise.reject(new TutorError('REFUSED', '答えられませんでした'))
      })
    })
    await s.ready()
    await expect(s.aiStudy.createAdvice(s.user)).rejects.toMatchObject({
      code: 'AI_FAILED',
      message: '答えられませんでした'
    })
    expect(s.db.prepare("SELECT status FROM ai_requests WHERE kind = 'advice'").get()).toEqual({
      status: 'error'
    })
  })
})

// ---------- IPC とバックアップ ----------

describe('AI 講師の IPC とバックアップ', () => {
  function handlers() {
    const s = setup()
    s.profiles.switchTo(s.user.id)
    const gamification = new GamificationService(s.db, s.content, s.activity, s.clock)
    const h = createHandlers({
      content: s.content,
      profiles: s.profiles,
      progress: new ProgressService(s.db, s.content, s.activity, s.clock),
      activity: s.activity,
      exercises: s.exercises,
      gamification,
      analytics: s.analytics,
      backup: new BackupService(s.db, s.clock),
      projects: s.projects,
      ai: s.ai,
      aiStudy: s.aiStudy,
      dialogs: {
        chooseSavePath: () => Promise.resolve(null),
        chooseOpenPath: () => Promise.resolve(null),
        chooseDirectory: () => Promise.resolve(null)
      },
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

  it('API キーの形式を確かめ、応答にはキーを含めない', async () => {
    const { h } = handlers()
    const bad = await dispatchIpc(h, 'ai:saveKey', { apiKey: 'not-a-key' })
    expect(bad).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } })
    const ok = await dispatchIpc(h, 'ai:saveKey', { apiKey: ` ${KEY} ` })
    expect(ok).toMatchObject({ ok: true, data: { hasKey: true } })
    expect(JSON.stringify(ok)).not.toContain(KEY)
    const status = await dispatchIpc(h, 'ai:getStatus', undefined)
    expect(JSON.stringify(status)).not.toContain(KEY)
  })

  it('聞き方・段階・質問の長さを確かめる', async () => {
    const { h } = handlers()
    await dispatchIpc(h, 'ai:setConsent', { consented: true })
    await dispatchIpc(h, 'ai:saveKey', { apiKey: KEY })
    const base = {
      target: { type: 'question', questionId: QCODE.id },
      files: [{ path: 'main.py', content: '' }],
      run: null
    }
    for (const input of [
      { ...base, kind: 'solve' },
      { ...base, kind: 'hint', level: 4 },
      { ...base, kind: 'ask', message: 'あ'.repeat(401) },
      { ...base, kind: 'explain', target: { type: 'question', questionId: '../x' } }
    ]) {
      const r = await dispatchIpc(h, 'ai:ask', input)
      expect(r, JSON.stringify(input).slice(0, 80)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT' }
      })
    }
    const ok = await dispatchIpc(h, 'ai:ask', { ...base, kind: 'hint', level: 1 })
    expect(ok.ok).toBe(true)
    const locked = await dispatchIpc(h, 'ai:ask', { ...base, kind: 'answer' })
    expect(locked).toMatchObject({ ok: false, error: { code: 'INVALID_STATE' } })
  })

  it('問い合わせの記録・練習問題・アドバイスはバックアップに入る（API キーは入らない）', async () => {
    const s = setup()
    await s.ready()
    const r = s.ask({ target: s.question(QCODE.id), kind: 'explain' })
    await s.finished(r.requestId)
    const { id } = await s.aiStudy.generate(s.user, QCODE.id, false)
    s.aiStudy.confirm(s.user, { id, solutionPassed: true, starterFailed: true })
    await s.aiStudy.createAdvice(s.user)

    const backup = new BackupService(s.db, s.clock)
    const path = join(mkdtempSync(join(tmpdir(), 'cq-ai-backup-')), 'backup.json')
    await backup.writeExport(s.user, path, { appVersion: '0.5.0', contentVersion: 'test' })
    expect(readFileSync(path, 'utf8')).not.toContain(KEY)
    const preview = await backup.prepareImport(path)
    const copyId = backup.applyImport(preview.token, 'copy')
    const count = (table: string, userId: string) =>
      (
        s.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).get(userId) as {
          n: number
        }
      ).n
    for (const table of ['ai_requests', 'ai_questions', 'ai_advice']) {
      expect(count(table, copyId), table).toBe(count(table, s.user.id))
      expect(count(table, copyId), table).toBeGreaterThan(0)
    }
    const copy = s.profiles.switchTo(copyId)
    expect(s.aiStudy.list(copy).map((q) => q.title)).toEqual(
      s.aiStudy.list(s.user).map((q) => q.title)
    )
    expect(s.aiStudy.getAdvice(copy)).toEqual(s.aiStudy.getAdvice(s.user))
  })
})
