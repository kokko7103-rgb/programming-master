import { randomUUID } from 'node:crypto'
import type { ContentService } from '../content/content-service'
import type { Db } from '../db/database'
import {
  AiRepository,
  type AiRequestKind,
  type AiRequestTargetType
} from '../db/repositories/ai-repository'
import { LessonProgressRepository } from '../db/repositories/lesson-progress-repository'
import { AppStateRepository } from '../db/repositories/users-repository'
import { AppError } from '../errors'
import type { AiKeyStore } from '../ai/key-store'
import { LearningScope } from '../ai/learning-scope'
import { buildTutorPrompt, type ScopeLesson, type TutorTask } from '../ai/prompts'
import { TutorError, type AiTutor, type TutorPrompt, type TutorUsage } from '../ai/tutor'
import type { ExerciseService } from './exercise-service'
import type { ProjectService } from './project-service'
import {
  MAX_HINT_LEVEL,
  type AiAskInput,
  type AiAskKind,
  type AiStatus,
  type AiStreamEvent,
  type AiTarget,
  type AiTargetState
} from '@shared/ai'
import { learningDate } from '@shared/learning-date'
import { QUESTION_TYPE_LABEL, type ProjectStepContent, type UserProfile } from '@shared/types'

/** 同意の記録（app_state）。送る内容を変えたら version を上げて、もう一度同意してもらう */
const CONSENT_KEY = 'ai.consent'
export const AI_CONSENT_VERSION = 1

const NOT_READY = {
  consent: 'AI 講師を使うには、設定画面で「AI に送る内容」を確認して同意してください。',
  key: 'AI 講師を使うには、設定画面で API キーを登録してください。'
} as const

/** 問い合わせ先・種類ごとに決まる情報 */
interface ResolvedTarget {
  targetType: AiRequestTargetType
  targetId: string
  language: UserProfile['primaryLanguage']
  kinds: AiAskKind[]
  answerLockedReason: string | null
  task: TutorTask
  scope: () => ScopeLesson[]
  questionId: string | null
}

export interface AiServiceDeps {
  db: Db
  content: ContentService
  exercises: ExerciseService
  projects: ProjectService
  keyStore: AiKeyStore
  tutor: AiTutor
  /** 回答の途中経過を画面に送る */
  emit: (event: AiStreamEvent) => void
  now?: () => Date
}

/**
 * AI 講師（docs/design.md §7-8）。同意・API キーの確認、ヒントの段階の管理、回答の中継を行う。
 * 質問の文章・コード・回答は DB に保存しない（種類と対象だけを記録する）。
 */
export class AiService {
  readonly repo: AiRepository
  readonly scope: LearningScope
  private readonly appState: AppStateRepository
  private readonly now: () => Date
  /** プロフィールごとに、回答を受け取っている途中の問い合わせ（新しく聞いたら前のものは止める） */
  private readonly active = new Map<string, { id: string; controller: AbortController }>()

  constructor(private readonly d: AiServiceDeps) {
    this.repo = new AiRepository(d.db)
    this.appState = new AppStateRepository(d.db)
    this.scope = new LearningScope(d.content, new LessonProgressRepository(d.db))
    this.now = d.now ?? (() => new Date())
  }

  get tutor(): AiTutor {
    return this.d.tutor
  }

  // ---------- 設定（同意・API キー） ----------

  async status(user: UserProfile): Promise<AiStatus> {
    const today = learningDate(this.now(), user.settings.dayStartHour)
    const month = today.slice(0, 7)
    return {
      provider: this.d.tutor.provider,
      model: this.d.tutor.model,
      consented: this.consented(),
      hasKey: this.d.keyStore.has(),
      keyStorage: await this.d.keyStore.storage(),
      usageThisMonth: this.repo.countOk(user.id, `${month}-01`, `${month}-31`),
      fake: this.d.tutor.fake
    }
  }

  setConsent(user: UserProfile, consented: boolean): Promise<AiStatus> {
    this.appState.set(
      CONSENT_KEY,
      JSON.stringify(
        consented ? { version: AI_CONSENT_VERSION, at: this.now().toISOString() } : { version: 0 }
      )
    )
    if (!consented) this.cancelAll()
    return this.status(user)
  }

  async saveKey(user: UserProfile, apiKey: string): Promise<AiStatus> {
    await this.d.keyStore.save(apiKey)
    return this.status(user)
  }

  async deleteKey(user: UserProfile): Promise<AiStatus> {
    this.cancelAll()
    await this.d.keyStore.delete()
    return this.status(user)
  }

  /** API キーで AI のサービスにつながるか確かめる（料金はかからない） */
  async testKey(): Promise<null> {
    if (!this.d.keyStore.has()) throw new AppError('AI_NOT_READY', NOT_READY.key)
    try {
      await this.d.tutor.verify()
    } catch (e) {
      throw toAppError(e)
    }
    return null
  }

  /** 問い合わせの前に、同意と API キーを確かめる */
  requireReady(): void {
    if (!this.consented()) throw new AppError('AI_NOT_READY', NOT_READY.consent)
    if (!this.d.keyStore.has()) throw new AppError('AI_NOT_READY', NOT_READY.key)
  }

  private consented(): boolean {
    const raw = this.appState.get(CONSENT_KEY)
    if (!raw) return false
    try {
      const v = JSON.parse(raw) as { version?: unknown }
      return v.version === AI_CONSENT_VERSION
    } catch {
      return false
    }
  }

  // ---------- 質問する ----------

  targetState(user: UserProfile, target: AiTarget): AiTargetState {
    return this.stateOf(user, this.resolve(user, target))
  }

  /** 問い合わせを始めて、その ID を返す。回答は emit で少しずつ送る */
  ask(user: UserProfile, input: AiAskInput): { requestId: string } {
    this.requireReady()
    const target = this.resolve(user, input.target)
    if (!target.kinds.includes(input.kind)) {
      throw new AppError('INVALID_STATE', unavailableMessage(input.kind, target))
    }
    if (input.kind === 'answer' && target.answerLockedReason) {
      // 画面ではボタンを押せないが、main でも確かめる（AI に解答例を渡してしまわないように）
      throw new AppError('INVALID_STATE', target.answerLockedReason)
    }
    const usedLevel = this.repo.maxHintLevel(user.id, target.targetType, target.targetId)
    let level = 0
    if (input.kind === 'hint') {
      level = input.level ?? Math.min(usedLevel + 1, MAX_HINT_LEVEL)
      if (level > usedLevel + 1) {
        throw new AppError('INVALID_STATE', 'ヒントは段階 1 から順番に見られます。')
      }
    }
    if (input.kind === 'error' && !input.run) {
      throw new AppError('INVALID_STATE', '先にコードを実行してから使えます。')
    }
    if (input.kind === 'ask' && !input.message) {
      throw new AppError('INVALID_STATE', '質問を書いてください。')
    }
    let answer: { files: { path: string; content: string }[]; explanationHtml: string } | undefined
    if (input.kind === 'answer' && target.questionId) {
      // 解答例を見られる状態のときだけ（上で確かめ済み）。解答例を見たことを記録する
      const reveal = this.d.exercises.solution(user, target.questionId, true)
      answer = { files: reveal.code?.files ?? [], explanationHtml: reveal.explanationHtml }
    }

    const prompt = buildTutorPrompt({
      language: target.language,
      scope: target.scope(),
      task: target.task,
      files: input.files,
      run: input.run,
      request: {
        kind: input.kind,
        level,
        previousHintLevel: usedLevel,
        message: input.message,
        answer
      }
    })

    const requestId = this.begin(user, input.kind, target, level)
    const controller = new AbortController()
    this.cancel(user)
    this.active.set(user.id, { id: requestId, controller })
    void this.stream(user, requestId, prompt, target, controller)
    return { requestId }
  }

  /** 回答の受け取りを止める（requestId を省略すると、受け取り中のものを止める） */
  cancel(user: UserProfile, requestId?: string): null {
    const current = this.active.get(user.id)
    if (current && (requestId === undefined || current.id === requestId)) {
      current.controller.abort()
      this.active.delete(user.id)
    }
    return null
  }

  private cancelAll(): void {
    for (const { controller } of this.active.values()) controller.abort()
    this.active.clear()
  }

  private async stream(
    user: UserProfile,
    requestId: string,
    prompt: TutorPrompt,
    target: ResolvedTarget,
    controller: AbortController
  ): Promise<void> {
    try {
      const result = await this.d.tutor.stream(
        prompt,
        {
          onText: (text) => this.d.emit({ requestId, type: 'delta', text }),
          onRestart: () => this.d.emit({ requestId, type: 'reset' })
        },
        controller.signal
      )
      if (!result) {
        this.finish(user, requestId, 'canceled')
        this.d.emit({
          requestId,
          type: 'done',
          stopReason: 'canceled',
          state: this.safeState(user, target)
        })
        return
      }
      this.finish(user, requestId, 'ok', result.usage)
      this.d.emit({
        requestId,
        type: 'done',
        stopReason: result.stopReason,
        state: this.safeState(user, target)
      })
    } catch (e) {
      this.finish(user, requestId, 'error')
      const err = toTutorError(e)
      this.d.emit({ requestId, type: 'error', code: err.code, message: err.message })
    } finally {
      if (this.active.get(user.id)?.id === requestId) this.active.delete(user.id)
    }
  }

  // ---------- 記録（練習問題・学習アドバイスからも使う） ----------

  /** 問い合わせを記録して、その ID を返す */
  begin(
    user: UserProfile,
    kind: AiRequestKind,
    target: { targetType: AiRequestTargetType; targetId: string },
    level = 0
  ): string {
    const now = this.now()
    const id = randomUUID()
    this.repo.insertRequest(user.id, {
      id,
      kind,
      target_type: target.targetType,
      target_id: target.targetId,
      level,
      status: 'started',
      input_tokens: 0,
      output_tokens: 0,
      created_at: now.toISOString(),
      local_date: learningDate(now, user.settings.dayStartHour)
    })
    return id
  }

  finish(
    user: UserProfile,
    requestId: string,
    status: 'ok' | 'error' | 'canceled',
    usage?: TutorUsage
  ): void {
    try {
      this.repo.finishRequest(user.id, requestId, status, usage)
    } catch (e) {
      // 記録に失敗しても、回答は届ける
      console.error('[ai] 問い合わせの記録に失敗しました', e)
    }
  }

  // ---------- 問い合わせ先 ----------

  private stateOf(user: UserProfile, target: ResolvedTarget): AiTargetState {
    return {
      hintLevel: this.repo.maxHintLevel(user.id, target.targetType, target.targetId),
      kinds: target.kinds,
      answerLockedReason: target.answerLockedReason
    }
  }

  private safeState(user: UserProfile, target: ResolvedTarget): AiTargetState {
    try {
      return this.stateOf(user, target)
    } catch {
      return { hintLevel: 0, kinds: target.kinds, answerLockedReason: target.answerLockedReason }
    }
  }

  private resolve(user: UserProfile, target: AiTarget): ResolvedTarget {
    switch (target.type) {
      case 'question': {
        const q = this.d.content.getQuestion(target.questionId)
        if (q.type === 'choice' || q.type === 'fill' || q.type === 'order') {
          throw new AppError('INVALID_STATE', 'この形式の問題では、AI 講師は使えません。')
        }
        const progress = this.d.exercises.progress(user, q.id)
        return {
          targetType: 'question',
          targetId: q.id,
          language: q.language,
          kinds: ['hint', 'error', 'explain', 'ask', 'answer'],
          answerLockedReason:
            progress.canViewSolution || progress.solutionViewed
              ? null
              : '解答例の解説は、2 回以上採点するか、解答例を見た後に使えます。',
          task: {
            kind: 'question',
            typeLabel: QUESTION_TYPE_LABEL[q.type],
            title: q.title,
            promptHtml: q.promptHtml,
            tests: q.tests
          },
          scope: () => this.scope.forQuestion(q.id),
          questionId: q.id
        }
      }
      case 'project': {
        const detail = this.d.projects.get(user, target.userProjectId)
        const project =
          detail.guided && detail.projectId ? this.d.content.getProject(detail.projectId) : null
        let step: ProjectStepContent | null = null
        if (project && target.stepId) {
          step = project.steps.find((s) => s.id === target.stepId) ?? null
          if (!step) throw new AppError('NOT_FOUND', '手順が見つかりません。')
        }
        return {
          targetType: 'project',
          targetId: `${detail.id}:${step?.id ?? ''}`,
          language: detail.language,
          kinds: step ? ['hint', 'error', 'explain', 'ask'] : ['error', 'explain', 'ask'],
          answerLockedReason: null,
          task: project
            ? {
                kind: 'project',
                title: project.title,
                overviewHtml: project.overviewHtml,
                step: step
                  ? { title: step.title, bodyHtml: step.bodyHtml, tests: step.tests }
                  : null
              }
            : { kind: 'project', title: detail.title, overviewHtml: '', step: null },
          scope: () =>
            project
              ? this.scope.forLessons(project.language, project.requires)
              : this.scope.forLearner(user.id, detail.language),
          questionId: null
        }
      }
      case 'playground':
        return {
          targetType: 'playground',
          targetId: target.language,
          language: target.language,
          kinds: ['error', 'explain', 'ask'],
          answerLockedReason: null,
          task: { kind: 'playground' },
          scope: () => this.scope.forLearner(user.id, target.language),
          questionId: null
        }
    }
  }
}

function unavailableMessage(kind: AiAskKind, target: ResolvedTarget): string {
  if (kind === 'answer' && target.answerLockedReason) return target.answerLockedReason
  if (kind === 'answer') return '解答例の解説は、問題を解くときだけ使えます。'
  if (kind === 'hint') return 'ヒントは、問題やプロジェクトの手順に取り組むときに使えます。'
  return 'ここでは、その聞き方は使えません。'
}

export function toTutorError(e: unknown): TutorError {
  if (e instanceof TutorError) return e
  console.error('[ai] 予期しないエラー', e)
  return new TutorError(
    'FAILED',
    'AI 講師への問い合わせに失敗しました。時間をおいて試してください。'
  )
}

/** IPC の応答で返すエラー（回答を少しずつ送らない問い合わせ用） */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e
  const err = toTutorError(e)
  return new AppError(err.code === 'NOT_READY' ? 'AI_NOT_READY' : 'AI_FAILED', err.message)
}
