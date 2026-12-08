/** Phase 3（XP・ミッション・実績・分析・バックアップ）のテスト用の教材と環境 */
import { ContentService } from '../../src/main/content/content-service'
import { openDatabase } from '../../src/main/db/database'
import { ActivityService } from '../../src/main/services/activity-service'
import { AnalyticsService } from '../../src/main/services/analytics-service'
import { BackupService } from '../../src/main/services/backup-service'
import { ExerciseService } from '../../src/main/services/exercise-service'
import { GamificationService } from '../../src/main/services/gamification-service'
import { ProfileService } from '../../src/main/services/profile-service'
import { ProgressService } from '../../src/main/services/progress-service'
import type {
  ChoiceQuestionContent,
  CodeQuestionContent,
  ContentBundle,
  CourseSummary,
  Language,
  LessonContent,
  QuestionContent
} from '../../src/shared/types'

const base = {
  language: 'python' as const,
  estimatedMinutes: 3,
  promptHtml: '<p>問題</p>',
  explanationHtml: '<p>解説</p>',
  hintsHtml: []
}

function choice(id: string, difficulty: number, concepts: string[]): ChoiceQuestionContent {
  return {
    ...base,
    id,
    title: id.split('.').pop()!,
    type: 'choice',
    difficulty,
    concepts,
    lessonId: 'python.l1.u0.a',
    multiple: false,
    choices: [
      { html: '正解', correct: true, feedbackHtml: null },
      { html: '不正解', correct: false, feedbackHtml: null }
    ]
  }
}

const code: CodeQuestionContent = {
  ...base,
  id: 'python.l1.u0.q-code',
  title: 'code',
  type: 'code',
  difficulty: 3,
  concepts: ['python.calc'],
  lessonId: 'python.l1.u0.b',
  files: [{ path: 'main.py', starter: '', solution: 'print(1)', readonly: false }],
  entry: 'main.py',
  tests: [
    { kind: 'output', id: 't1', name: 't1', stdin: '', expected: '1', hidden: false, strict: false }
  ],
  wrongAnswers: [],
  checklist: []
}

export const Q1 = choice('python.l1.u0.q-one', 1, ['python.print'])
export const Q2 = choice('python.l1.u0.q-two', 2, ['python.calc'])
export const QCODE = code
const QUESTIONS: QuestionContent[] = [Q1, Q2, QCODE]

function lesson(id: string): LessonContent {
  return {
    id,
    title: `L-${id.split('.').pop()}`,
    theme: 't',
    estimatedMinutes: 5,
    objectives: [],
    sections: [],
    terms: []
  }
}

function course(id: Language, lessons: string[], questions: QuestionContent[]): CourseSummary {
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
          ? [
              {
                id: `${id}.l1.u0`,
                title: `${id} U0`,
                summary: '',
                lessons: lessons.map((l) => ({ id: l, title: l, theme: 't', estimatedMinutes: 5 })),
                questions: questions.map((q) => ({
                  id: q.id,
                  title: q.title,
                  type: q.type,
                  language: q.language,
                  difficulty: q.difficulty,
                  estimatedMinutes: q.estimatedMinutes,
                  lessonId: q.lessonId
                }))
              }
            ]
          : []
    }))
  }
}

export const PY_LESSONS = ['python.l1.u0.a', 'python.l1.u0.b']
export const JAVA_LESSON = 'java.l1.u0.a'

export const BUNDLE: ContentBundle = {
  version: 'test',
  generatedAt: '',
  courses: [
    course('python', PY_LESSONS, QUESTIONS),
    course('java', [JAVA_LESSON], []),
    course('css', [], [])
  ],
  lessons: Object.fromEntries([...PY_LESSONS, JAVA_LESSON].map((id) => [id, lesson(id)])),
  questions: Object.fromEntries(QUESTIONS.map((q) => [q.id, q])),
  glossary: [],
  concepts: [
    {
      id: 'python.print',
      label: '表示',
      language: 'python',
      description: 'd',
      lessonId: 'python.l1.u0.a'
    },
    {
      id: 'python.calc',
      label: '計算',
      language: 'python',
      description: 'd',
      lessonId: 'python.l1.u0.b'
    },
    { id: 'python.unused', label: '未使用', language: 'python', description: 'd', lessonId: null }
  ],
  achievements: [
    {
      id: 'first-lesson',
      title: 'はじめ',
      description: 'd',
      icon: 'footprints',
      condition: { type: 'lessons_completed', count: 1, language: null }
    },
    {
      id: 'java-lesson',
      title: 'Java',
      description: 'd',
      icon: 'code',
      condition: { type: 'lessons_completed', count: 1, language: 'java' }
    },
    {
      id: 'first-code',
      title: 'コード',
      description: 'd',
      icon: 'code',
      condition: { type: 'questions_solved', count: 1, language: null, questionTypes: ['code'] }
    },
    {
      id: 'first-try',
      title: '一発',
      description: 'd',
      icon: 'target',
      condition: { type: 'first_try', count: 1 }
    },
    {
      id: 'streak-2',
      title: '2 日',
      description: 'd',
      icon: 'flame',
      condition: { type: 'streak', days: 2 }
    },
    {
      id: 'level-2',
      title: 'Lv2',
      description: 'd',
      icon: 'star',
      condition: { type: 'level', level: 2 }
    },
    {
      id: 'unit',
      title: '修了',
      description: 'd',
      icon: 'graduation-cap',
      condition: { type: 'unit_completed', unit: 'python.l1.u0' }
    },
    {
      id: 'empty-unit',
      title: '空',
      description: 'd',
      icon: 'graduation-cap',
      condition: { type: 'unit_completed', unit: 'css.l1.u0' }
    },
    {
      id: 'level',
      title: 'レベル修了',
      description: 'd',
      icon: 'medal',
      condition: { type: 'level_completed', language: 'python', level: 1 }
    },
    {
      id: 'empty-level',
      title: '空のレベル',
      description: 'd',
      icon: 'trophy',
      condition: { type: 'level_completed', language: 'python', level: 2 }
    },
    {
      id: 'mission-day',
      title: 'ミッション',
      description: 'd',
      icon: 'calendar-check',
      condition: { type: 'mission_days', count: 1 }
    },
    {
      id: 'langs-2',
      title: '2 言語',
      description: 'd',
      icon: 'languages',
      condition: { type: 'languages', count: 2 }
    }
  ],
  missions: [
    {
      id: 'study-goal',
      title: '{target} 分学習する',
      metric: 'study_minutes',
      target: 'goal',
      when: null,
      pick: 'always'
    },
    {
      id: 'review',
      title: '復習 {target} 問',
      metric: 'reviews_correct',
      target: 2,
      when: 'reviews_due',
      pick: 'priority'
    },
    {
      id: 'lesson',
      title: 'レッスン {target} つ',
      metric: 'lessons_completed',
      target: 1,
      when: 'lessons_remaining',
      pick: 'random'
    },
    {
      id: 'new',
      title: '新しく {target} 問',
      metric: 'new_questions_solved',
      target: 5,
      when: 'questions_remaining',
      pick: 'random'
    },
    {
      id: 'code',
      title: 'コード {target} 回',
      metric: 'code_submissions',
      target: 1,
      when: 'code_questions_remaining',
      pick: 'random'
    },
    {
      id: 'correct',
      title: '正解 {target} 問',
      metric: 'questions_correct',
      target: 1,
      when: null,
      pick: 'random'
    }
  ]
}

/** 時計を自由に進められる環境。gamification を外すと Phase 2 までと同じ動き */
export function setupPhase3(
  start = new Date(2026, 11, 7, 10, 0, 0),
  opts: { gamification?: boolean; dailyGoalMinutes?: number } = {}
) {
  let now = start
  const clock = () => now
  const db = openDatabase(':memory:')
  const content = new ContentService(BUNDLE)
  const profiles = new ProfileService(db, clock)
  const activity = new ActivityService(db, clock)
  const gamification = new GamificationService(db, content, activity, clock)
  const g = opts.gamification === false ? null : gamification
  const progress = new ProgressService(db, content, activity, clock, g)
  const exercises = new ExerciseService(db, content, activity, clock, g)
  const analytics = new AnalyticsService(db, content, activity)
  const backup = new BackupService(db, clock)
  const user = profiles.create({
    username: 'たろう',
    primaryLanguage: 'python',
    dailyGoalMinutes: opts.dailyGoalMinutes ?? 30
  })
  return {
    db,
    content,
    profiles,
    activity,
    gamification,
    progress,
    exercises,
    analytics,
    backup,
    user,
    clock,
    /** 時計を設定する */
    at: (d: Date) => {
      now = d
    },
    /** 選択式の問題に答える */
    answer: (q: ChoiceQuestionContent, correct: boolean) =>
      exercises.submitAnswer(user, q.id, { type: 'choice', selected: [correct ? 0 : 1] }),
    /** コードの問題の採点結果を送る */
    submitCode: (passed: boolean) =>
      exercises.submitCodeResult(user, QCODE.id, [{ path: 'main.py', content: 'print(1)' }], {
        status: 'ok',
        tests: [{ id: 't1', passed }],
        durationMs: 5
      }),
    /** 1 分学習した記録を入れる（同じセッションとみなされないよう、記録ごとに時計を進める前提） */
    study: (seconds = 120) => activity.record(user, seconds, 'python')
  }
}
