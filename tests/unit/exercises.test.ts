import { describe, expect, it } from 'vitest'
import { ContentService } from '../../src/main/content/content-service'
import { openDatabase } from '../../src/main/db/database'
import { dispatchIpc } from '../../src/main/ipc/dispatch'
import { createHandlers } from '../../src/main/ipc/handlers'
import { JavaRunner } from '../../src/main/java/java-runner'
import { ActivityService } from '../../src/main/services/activity-service'
import { ExerciseService } from '../../src/main/services/exercise-service'
import { ProfileService } from '../../src/main/services/profile-service'
import { ProgressService } from '../../src/main/services/progress-service'
import { gradeChoice, gradeFill, gradeOrder } from '../../src/shared/grading'
import type {
  ChoiceQuestionContent,
  CodeQuestionContent,
  ContentBundle,
  CourseSummary,
  FillQuestionContent,
  Language,
  OrderQuestionContent,
  QuestionContent,
  QuestionProgress,
  QuestionSummary,
  QuestionView
} from '../../src/shared/types'
import { phase3Deps } from './handler-deps'

// ---------- テスト用の教材 ----------

const base = {
  language: 'python' as const,
  difficulty: 1,
  concepts: ['python.basic'],
  estimatedMinutes: 3,
  lessonId: 'python.l1.u0.a',
  promptHtml: '<p>問題</p>',
  explanationHtml: '<p>解説</p>',
  hintsHtml: ['<p>ヒント</p>']
}

const choice: ChoiceQuestionContent = {
  ...base,
  id: 'python.l1.u0.q-choice',
  title: '選択',
  type: 'choice',
  multiple: false,
  choices: [
    { html: 'print', correct: true, feedbackHtml: null },
    { html: 'echo', correct: false, feedbackHtml: 'echo は Python にはありません。' },
    { html: 'puts', correct: false, feedbackHtml: null }
  ]
}

const multi: ChoiceQuestionContent = {
  ...choice,
  id: 'python.l1.u0.q-multi',
  multiple: true,
  choices: [
    { html: 'a', correct: true, feedbackHtml: null },
    { html: 'b', correct: true, feedbackHtml: null },
    { html: 'c', correct: false, feedbackHtml: null }
  ]
}

const fill: FillQuestionContent = {
  ...base,
  id: 'python.l1.u0.q-fill',
  title: '穴埋め',
  type: 'fill',
  codeLanguage: 'python',
  segments: [{ blank: 0 }, '("', { blank: 1 }, '")'],
  blanks: [
    { answers: ['print'], width: 5 },
    { answers: ['こんにちは'], width: 5 }
  ],
  ignoreQuoteStyle: true
}

const order: OrderQuestionContent = {
  ...base,
  id: 'python.l1.u0.q-order',
  title: '並び替え',
  type: 'order',
  codeLanguage: 'python',
  lines: ['a = 1', 'b = 2', 'print(a + b)'],
  shuffled: ['print(a + b)', 'a = 1', 'b = 2']
}

const code: CodeQuestionContent = {
  ...base,
  id: 'python.l1.u0.q-code',
  title: 'コード',
  type: 'code',
  files: [
    { path: 'main.py', starter: '', solution: 'print("hi")', readonly: false },
    { path: 'data.py', starter: 'X = 1', solution: 'X = 1', readonly: true }
  ],
  entry: 'main.py',
  tests: [
    {
      kind: 'output',
      id: 't1',
      name: '表示',
      stdin: '',
      expected: 'hi',
      hidden: false,
      strict: false
    },
    {
      kind: 'output',
      id: 't2',
      name: '隠し',
      stdin: '',
      expected: 'hi',
      hidden: true,
      strict: false
    }
  ],
  wrongAnswers: [],
  checklist: []
}

const javaCode: CodeQuestionContent = {
  ...code,
  id: 'java.l1.u0.q-code',
  language: 'java',
  lessonId: null,
  files: [
    {
      path: 'Main.java',
      starter: '',
      solution: 'void main() { IO.println("hi"); }',
      readonly: false
    }
  ],
  entry: 'Main.java'
}

const QUESTIONS: QuestionContent[] = [choice, multi, fill, order, code, javaCode]

function summary(q: QuestionContent): QuestionSummary {
  return {
    id: q.id,
    title: q.title,
    type: q.type,
    language: q.language,
    difficulty: q.difficulty,
    estimatedMinutes: q.estimatedMinutes,
    lessonId: q.lessonId
  }
}

function course(id: Language, questions: QuestionContent[]): CourseSummary {
  return {
    id,
    title: id,
    tagline: '',
    description: '',
    levels: [1, 2, 3, 4, 5].map((n) => ({
      id: `${id}.l${n}`,
      number: n,
      title: `L${n}`,
      summary: '',
      units: [
        {
          id: `${id}.l${n}.u0`,
          title: 'U0',
          summary: '',
          lessons:
            n === 1 && id === 'python'
              ? [{ id: 'python.l1.u0.a', title: 'A', theme: 't', estimatedMinutes: 5 }]
              : [],
          questions: n === 1 ? questions.map(summary) : []
        }
      ]
    }))
  }
}

const bundle: ContentBundle = {
  version: 'test',
  generatedAt: '',
  courses: [
    course(
      'python',
      QUESTIONS.filter((q) => q.language === 'python')
    ),
    course(
      'java',
      QUESTIONS.filter((q) => q.language === 'java')
    ),
    course('css', [])
  ],
  lessons: {
    'python.l1.u0.a': {
      id: 'python.l1.u0.a',
      title: 'A',
      theme: 't',
      estimatedMinutes: 5,
      objectives: [],
      sections: [],
      terms: []
    }
  },
  glossary: [],
  concepts: [],
  achievements: [],
  missions: [],
  questions: Object.fromEntries(QUESTIONS.map((q) => [q.id, q]))
}

function setup(start = new Date(2026, 11, 7, 10, 0, 0)) {
  let now = start
  const clock = () => now
  const db = openDatabase(':memory:')
  const content = new ContentService(bundle)
  const profiles = new ProfileService(db, clock)
  const activity = new ActivityService(db, clock)
  const exercises = new ExerciseService(db, content, activity, clock)
  const user = profiles.create({
    username: 'はなこ',
    primaryLanguage: 'python',
    dailyGoalMinutes: 30
  })
  return {
    db,
    content,
    profiles,
    activity,
    exercises,
    user,
    advanceDays(days: number) {
      now = new Date(now.getTime() + days * 86_400_000)
    }
  }
}

// ---------- 採点（純粋関数） ----------

describe('grading', () => {
  it('選択式：正解・不正解とフィードバック', () => {
    expect(gradeChoice(choice, { type: 'choice', selected: [0] }).correct).toBe(true)
    const wrong = gradeChoice(choice, { type: 'choice', selected: [1] })
    expect(wrong.correct).toBe(false)
    expect(wrong.feedback).toContain('echo は Python にはありません。')
  })

  it('複数選択：一部だけ選んだら不正解で、足りないことを伝える', () => {
    const r = gradeChoice(multi, { type: 'choice', selected: [0] })
    expect(r.correct).toBe(false)
    expect(r.feedback.join()).toContain('ほかにもあります')
    expect(gradeChoice(multi, { type: 'choice', selected: [1, 0] }).correct).toBe(true)
    expect(gradeChoice(multi, { type: 'choice', selected: [0, 1, 2] }).correct).toBe(false)
  })

  it('選択肢の番号が範囲外なら無視する', () => {
    expect(gradeChoice(choice, { type: 'choice', selected: [0, 99] }).correct).toBe(true)
  })

  it('穴埋め：前後の空白は無視し、空欄ごとの正誤を返す', () => {
    const r = gradeFill(fill, { type: 'fill', values: [' print ', 'こんばんは'] })
    expect(r.correct).toBe(false)
    expect(r.blankResults).toEqual([true, false])
    expect(gradeFill(fill, { type: 'fill', values: ['print', 'こんにちは'] }).correct).toBe(true)
  })

  it('穴埋め：全角の記号と空欄を指摘する', () => {
    const r = gradeFill(fill, { type: 'fill', values: ['print（', ''] })
    expect(r.feedback.join()).toContain('全角')
    expect(r.feedback.join()).toContain('空欄')
  })

  it('並び替え：順番が完全に一致したときだけ正解', () => {
    expect(gradeOrder(order, { type: 'order', lines: order.lines }).correct).toBe(true)
    const r = gradeOrder(order, { type: 'order', lines: ['b = 2', 'a = 1', 'print(a + b)'] })
    expect(r.correct).toBe(false)
    expect(r.feedback[0]).toContain('3 行のうち 1 行')
  })
})

// ---------- ExerciseService ----------

describe('ExerciseService', () => {
  it('不正解なら答えを返さず、復習に入れる', () => {
    const { exercises, user } = setup()
    const r = exercises.submitAnswer(user, choice.id, { type: 'choice', selected: [2] })
    expect(r.correct).toBe(false)
    expect(r.reveal).toBeNull()
    expect(r.progress.status).toBe('attempted')
    expect(r.progress.review).toEqual({ box: 1, nextReviewOn: '2026-12-07', status: 'learning' })
    expect(exercises.reviewQueue(user)).toHaveLength(1)
    expect(exercises.reviewQueue(user)[0]!.due).toBe(true)
  })

  it('最初から正解した問題は復習に入れない', () => {
    const { exercises, user, activity } = setup()
    const r = exercises.submitAnswer(user, choice.id, { type: 'choice', selected: [0] })
    expect(r.correct).toBe(true)
    expect(r.firstSolve).toBe(true)
    expect(r.reveal?.choice?.correct).toEqual([0])
    expect(r.progress.review).toBeNull()
    // 問題を解いた日は学習した日に数える
    expect(activity.summary(user).streakDays).toBe(1)
  })

  it('2 回目の採点で解答例を返す', () => {
    const { exercises, user } = setup()
    exercises.submitAnswer(user, order.id, { type: 'order', lines: order.shuffled })
    const second = exercises.submitAnswer(user, order.id, { type: 'order', lines: order.shuffled })
    expect(second.correct).toBe(false)
    expect(second.reveal?.order?.lines).toEqual(order.lines)
    expect(second.progress.canViewSolution).toBe(true)
  })

  it('解答例は確認なしでは見られない（2 回採点するまで）', () => {
    const { exercises, user } = setup()
    expect(() => exercises.solution(user, fill.id, false)).toThrow(/確認が必要/)
    const r = exercises.solution(user, fill.id, true)
    expect(r.fill?.answers).toEqual([['print'], ['こんにちは']])
    expect(exercises.progress(user, fill.id).solutionViewed).toBe(true)
  })

  it('復習：予定日以降に正解するたびに間隔が延び、5 段目で習得済みになる', () => {
    const s = setup()
    const { exercises, user } = s
    const wrong = () => exercises.submitAnswer(user, choice.id, { type: 'choice', selected: [1] })
    const right = () => exercises.submitAnswer(user, choice.id, { type: 'choice', selected: [0] })
    wrong()
    // 同じ日に正解：予定日（今日）なので段が上がる
    expect(right().progress.review).toEqual({
      box: 2,
      nextReviewOn: '2026-12-08',
      status: 'learning'
    })
    // 予定日より前の正解では段を上げない
    expect(right().progress.review?.box).toBe(2)
    s.advanceDays(1)
    expect(right().progress.review).toEqual({
      box: 3,
      nextReviewOn: '2026-12-11',
      status: 'learning'
    })
    s.advanceDays(3)
    expect(right().progress.review).toEqual({
      box: 4,
      nextReviewOn: '2026-12-18',
      status: 'learning'
    })
    s.advanceDays(7)
    expect(right().progress.review).toEqual({
      box: 5,
      nextReviewOn: '2027-01-01',
      status: 'learning'
    })
    s.advanceDays(14)
    expect(right().progress.review?.status).toBe('mastered')
    expect(exercises.reviewQueue(user)).toHaveLength(0)
    // 習得済みでも間違えたら 1 段目に戻る
    expect(wrong().progress.review).toMatchObject({ box: 1, status: 'learning' })
  })

  it('予定日前の復習は due にならない', () => {
    const s = setup()
    s.exercises.submitAnswer(s.user, choice.id, { type: 'choice', selected: [1] })
    s.exercises.submitAnswer(s.user, choice.id, { type: 'choice', selected: [0] })
    expect(s.exercises.reviewQueue(s.user)[0]!.due).toBe(false)
    expect(s.exercises.overview(s.user).reviewDue).toBe(0)
    s.advanceDays(1)
    expect(s.exercises.overview(s.user).reviewDue).toBe(1)
  })

  it('コードの結果：すべてのテストに通ったときだけ正解', () => {
    const { exercises, user } = setup()
    const files = [{ path: 'main.py', content: 'print("hi")' }]
    const partial = exercises.submitCodeResult(user, code.id, files, {
      status: 'ok',
      tests: [{ id: 't1', passed: true }],
      durationMs: 10
    })
    expect(partial.correct).toBe(false)
    const ok = exercises.submitCodeResult(user, code.id, files, {
      status: 'ok',
      tests: [
        { id: 't1', passed: true },
        { id: 't2', passed: true }
      ],
      durationMs: 10
    })
    expect(ok.correct).toBe(true)
    expect(ok.reveal?.code?.files[0]).toEqual({ path: 'main.py', content: 'print("hi")' })
  })

  it('コードの結果：実行エラーなら、テストの結果にかかわらず不正解', () => {
    const { exercises, user } = setup()
    const r = exercises.submitCodeResult(user, code.id, [{ path: 'main.py', content: '' }], {
      status: 'timeout',
      tests: [
        { id: 't1', passed: true },
        { id: 't2', passed: true }
      ],
      durationMs: 5000
    })
    expect(r.correct).toBe(false)
  })

  it('Java の問題は画面からの結果を受け付けない', () => {
    const { exercises, user } = setup()
    expect(() =>
      exercises.submitCodeResult(user, javaCode.id, [{ path: 'Main.java', content: '' }], {
        status: 'ok',
        tests: [],
        durationMs: 0
      })
    ).toThrow(/gradeJava/)
  })

  it('形式の違う解答は受け付けない', () => {
    const { exercises, user } = setup()
    expect(() => exercises.submitAnswer(user, choice.id, { type: 'order', lines: [] })).toThrow()
  })

  it('一覧：問題ごとの状態と件数', () => {
    const { exercises, user } = setup()
    exercises.submitAnswer(user, choice.id, { type: 'choice', selected: [0] })
    exercises.submitAnswer(user, fill.id, { type: 'fill', values: ['', ''] })
    const o = exercises.overview(user)
    expect(o.totalQuestions).toBe(QUESTIONS.length)
    expect(o.solved).toBe(1)
    expect(o.attempted).toBe(1)
    expect(o.statuses[order.id]).toBe('not_attempted')
  })

  it('下書きの保存・読み込み・削除', () => {
    const { exercises, user } = setup()
    expect(exercises.getDraft(user, 'playground.python')).toBeNull()
    exercises.saveDraft(user, 'playground.python', [{ path: 'main.py', content: 'x = 1' }])
    exercises.saveDraft(user, 'playground.python', [{ path: 'main.py', content: 'x = 2' }])
    expect(exercises.getDraft(user, 'playground.python')).toEqual([
      { path: 'main.py', content: 'x = 2' }
    ])
    exercises.clearDraft(user, 'playground.python')
    expect(exercises.getDraft(user, 'playground.python')).toBeNull()
  })
})

// ---------- IPC ----------

describe('exercise IPC', () => {
  function handlers() {
    const s = setup()
    s.profiles.switchTo(s.user.id)
    return createHandlers({
      content: s.content,
      profiles: s.profiles,
      progress: new ProgressService(s.db, s.content, s.activity),
      activity: s.activity,
      exercises: s.exercises,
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

  it('問題の画面用データに正解を含めない', async () => {
    const h = handlers()
    const r = await dispatchIpc(h, 'content:getQuestion', { questionId: choice.id })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(JSON.stringify(r.data)).not.toContain('correct')
    expect(JSON.stringify(r.data)).not.toContain('解説')
  })

  it('Java の隠しテストは入力・期待値を画面に渡さない', async () => {
    const h = handlers()
    const r = await dispatchIpc(h, 'content:getQuestion', { questionId: javaCode.id })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const view = r.data as QuestionView
    if (view.type !== 'code') throw new Error('code の問題のはず')
    const hidden = view.tests.find((t) => t.hidden)
    expect(hidden).toMatchObject({ kind: 'output', expected: '', stdin: '' })
  })

  it('Java が無い環境では、採点を記録せずにエラーを返す', async () => {
    const h = handlers()
    const r = await dispatchIpc(h, 'exercises:gradeJava', {
      questionId: javaCode.id,
      files: [{ path: 'Main.java', content: 'void main() {}' }]
    })
    expect(r).toEqual({ ok: false, error: expect.objectContaining({ code: 'JAVA_UNAVAILABLE' }) })
    const p = await dispatchIpc(h, 'exercises:getProgress', { questionId: javaCode.id })
    expect(p.ok && (p.data as QuestionProgress).attempts).toBe(0)
  })

  it('存在しない問題・不正な ID を拒否する', async () => {
    const h = handlers()
    const missing = await dispatchIpc(h, 'content:getQuestion', {
      questionId: 'python.l1.u0.q-none'
    })
    expect(missing).toEqual({ ok: false, error: expect.objectContaining({ code: 'NOT_FOUND' }) })
    const bad = await dispatchIpc(h, 'content:getQuestion', { questionId: '../x' })
    expect(bad).toEqual({ ok: false, error: expect.objectContaining({ code: 'INVALID_INPUT' }) })
  })

  it('下書きの保存先はアプリが決めたものだけ', async () => {
    const h = handlers()
    const r = await dispatchIpc(h, 'drafts:save', {
      targetId: 'anything',
      files: [{ path: 'main.py', content: '' }]
    })
    expect(r.ok).toBe(false)
  })
})
