/**
 * プロジェクト制作（Phase 4）。docs/design.md §0-7。
 *
 *  - 教材のプロジェクト：手順ごとに「確かめる」と、その手順までのテストをまとめて実行する（前の手順を壊していないかも分かる）。
 *    最後の手順を確かめて、すべての手順のテストに合格したら完成。完成すると XP（完成例を見た後なら少しだけ）
 *  - 自由制作：ファイルの追加・削除、実行、書き出しができる（XP は付かない）
 *  - ファイルは保存のたびにまとめて置き換える。教材のプロジェクトでは、教材にあるファイルだけを保存する
 */
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ContentService } from '../content/content-service'
import { transaction, type Db } from '../db/database'
import { ProjectRepository, type ProjectRow } from '../db/repositories/project-repository'
import { AppError } from '../errors'
import type { GamificationService } from './gamification-service'
import type { CodeFile, RunStatus, TestCase } from '@shared/runner-types'
import {
  freeProjectTemplate,
  MAX_FREE_PROJECTS,
  MAX_PROJECT_FILES,
  PROJECT_FILE_RULES,
  projectFileNameError
} from '@shared/projects'
import type {
  Language,
  ProjectCheckOutcome,
  ProjectContent,
  ProjectsOverview,
  ProjectView,
  UserProfile,
  UserProjectDetail,
  UserProjectSummary
} from '@shared/types'

export interface CheckResultInput {
  status: RunStatus
  tests: { id: string; passed: boolean }[]
}

export class ProjectService {
  private readonly repo: ProjectRepository

  constructor(
    private readonly db: Db,
    private readonly content: ContentService,
    private readonly now: () => Date = () => new Date(),
    /** XP・実績（Phase 3）。null なら付与しない */
    private readonly gamification: GamificationService | null = null
  ) {
    this.repo = new ProjectRepository(db)
  }

  // ---------- 読み取り ----------

  overview(user: UserProfile): ProjectsOverview {
    const rows = this.repo.list(user.id)
    const byProject = new Map(rows.filter((r) => r.project_id).map((r) => [r.project_id!, r]))
    const guided = this.content.projectSummaries().map((p) => {
      const row = byProject.get(p.id)
      const steps = row ? this.stepResults(user, row, this.content.getProject(p.id)) : {}
      return {
        ...p,
        userProjectId: row?.id ?? null,
        status: row?.status ?? ('not_started' as const),
        stepsPassed: Object.values(steps).filter(Boolean).length
      }
    })
    const counts = this.repo.fileCounts(user.id)
    // 教材から無くなったプロジェクトは、自由制作と同じように扱う
    const free: UserProjectSummary[] = rows
      .filter((r) => !this.guidedProject(r))
      .map((r) => ({
        id: r.id,
        projectId: r.project_id,
        title: r.title,
        language: r.language,
        status: r.status,
        fileCount: counts.get(r.id) ?? 0,
        updatedAt: r.updated_at
      }))
    return { guided, free }
  }

  guided(
    user: UserProfile,
    projectId: string
  ): { project: ProjectView; record: UserProjectDetail | null } {
    const project = this.content.getProjectView(projectId)
    const row = this.repo.findGuided(user.id, projectId)
    return { project, record: row ? this.detail(user, row) : null }
  }

  get(user: UserProfile, id: string): UserProjectDetail {
    return this.detail(user, this.require(user, id))
  }

  // ---------- 作る・変える ----------

  /** 教材のプロジェクトを始める（始めていれば、そのまま返す） */
  start(user: UserProfile, projectId: string): UserProjectDetail {
    const project = this.content.getProject(projectId)
    return transaction(this.db, () => {
      const existing = this.repo.findGuided(user.id, projectId)
      if (existing) return this.detail(user, existing)
      const id = randomUUID()
      const at = this.nowIso()
      this.repo.insert(user.id, {
        id,
        project_id: projectId,
        title: project.title,
        language: project.language,
        status: 'in_progress',
        solution_viewed_at: null,
        created_at: at,
        updated_at: at,
        completed_at: null
      })
      this.repo.replaceFiles(
        user.id,
        id,
        project.files.map((f) => ({ path: f.path, content: f.starter })),
        at
      )
      return this.get(user, id)
    })
  }

  createFree(user: UserProfile, title: string, language: Language): UserProjectDetail {
    return transaction(this.db, () => {
      if (this.repo.countFree(user.id) >= MAX_FREE_PROJECTS) {
        throw new AppError(
          'INVALID_STATE',
          `自由制作のプロジェクトは ${MAX_FREE_PROJECTS} 個までです。使わないものを削除してください。`
        )
      }
      const id = randomUUID()
      const at = this.nowIso()
      this.repo.insert(user.id, {
        id,
        project_id: null,
        title,
        language,
        status: 'in_progress',
        solution_viewed_at: null,
        created_at: at,
        updated_at: at,
        completed_at: null
      })
      this.repo.replaceFiles(user.id, id, freeProjectTemplate(language, title), at)
      return this.get(user, id)
    })
  }

  rename(user: UserProfile, id: string, title: string): UserProjectDetail {
    const row = this.requireFree(user, id)
    this.repo.setTitle(user.id, row.id, title, this.nowIso())
    return this.get(user, id)
  }

  delete(user: UserProfile, id: string): null {
    const row = this.requireFree(user, id)
    this.repo.delete(user.id, row.id)
    return null
  }

  /** 教材のプロジェクトを最初の状態に戻す（完成の記録と XP はそのまま） */
  reset(user: UserProfile, id: string): UserProjectDetail {
    const row = this.require(user, id)
    const project = this.guidedProject(row)
    if (!project) throw new AppError('INVALID_STATE', '教材のプロジェクトではありません。')
    transaction(this.db, () => {
      const at = this.nowIso()
      this.repo.replaceFiles(
        user.id,
        id,
        project.files.map((f) => ({ path: f.path, content: f.starter })),
        at
      )
      this.repo.clearChecks(user.id, id)
      this.repo.touch(user.id, id, at)
    })
    return this.get(user, id)
  }

  saveFiles(user: UserProfile, id: string, files: CodeFile[]): null {
    const row = this.require(user, id)
    const normalized = this.normalizeFiles(user.id, row, files)
    this.repo.replaceFiles(user.id, id, normalized, this.nowIso())
    return null
  }

  /** 保存する形にそろえる（教材のプロジェクトは教材のファイルだけ・変更できないファイルは教材のまま） */
  private normalizeFiles(userId: string, row: ProjectRow, files: CodeFile[]): CodeFile[] {
    const project = this.guidedProject(row)
    if (project) {
      const known = new Set(project.files.map((f) => f.path))
      const unknown = files.find((f) => !known.has(f.path))
      if (unknown) {
        throw new AppError(
          'INVALID_STATE',
          `${unknown.path} はこのプロジェクトのファイルではありません。`
        )
      }
      const stored = new Map(this.repo.listFiles(userId, row.id).map((f) => [f.path, f.content]))
      return project.files.map((f) => ({
        path: f.path,
        content: f.readonly
          ? f.starter
          : (files.find((x) => x.path === f.path)?.content ?? stored.get(f.path) ?? f.starter)
      }))
    }
    const entry = PROJECT_FILE_RULES[row.language].entry
    if (files.length > MAX_PROJECT_FILES) {
      throw new AppError('INVALID_STATE', `ファイルは ${MAX_PROJECT_FILES} 個までです。`)
    }
    const seen: string[] = []
    for (const f of files) {
      const error = projectFileNameError(row.language, f.path, seen)
      if (error) throw new AppError('INVALID_STATE', `${f.path}：${error}`)
      seen.push(f.path)
    }
    if (!seen.includes(entry)) {
      throw new AppError(
        'INVALID_STATE',
        `${entry} は削除できません（最初に実行するファイルです）。`
      )
    }
    return files
  }

  // ---------- 確かめる ----------

  /** Python・CSS の確認結果を記録する（テストは画面側で実行する。Java は checkJava を使う） */
  recordCheck(
    user: UserProfile,
    id: string,
    stepId: string,
    files: CodeFile[],
    result: CheckResultInput
  ): ProjectCheckOutcome {
    const row = this.require(user, id)
    if (row.language === 'java') {
      throw new AppError('INVALID_STATE', 'Java のプロジェクトは main プロセスで確かめます。')
    }
    return this.applyCheck(user, row, stepId, files, result)
  }

  /** Java の確認に使うファイルとテスト（ファイルは先に保存する） */
  javaCheckPlan(
    user: UserProfile,
    id: string,
    stepId: string,
    files: CodeFile[]
  ): { files: CodeFile[]; entry: string; tests: TestCase[] } {
    const row = this.require(user, id)
    const project = this.guidedProject(row)
    if (!project || row.language !== 'java') {
      throw new AppError('INVALID_STATE', 'Java の教材のプロジェクトではありません。')
    }
    const normalized = this.normalizeFiles(user.id, row, files)
    this.repo.replaceFiles(user.id, id, normalized, this.nowIso())
    return { files: normalized, entry: project.entry, tests: this.testsUpTo(project, stepId) }
  }

  /** Java の確認結果を記録する（main プロセスで実行した結果だけを渡す） */
  recordJavaCheck(
    user: UserProfile,
    id: string,
    stepId: string,
    files: CodeFile[],
    result: CheckResultInput
  ): ProjectCheckOutcome {
    return this.applyCheck(user, this.require(user, id), stepId, files, result)
  }

  private testsUpTo(project: ProjectContent, stepId: string): TestCase[] {
    const index = project.steps.findIndex((s) => s.id === stepId)
    if (index < 0) throw new AppError('NOT_FOUND', '手順が見つかりません。')
    return project.steps.slice(0, index + 1).flatMap((s) => s.tests)
  }

  private applyCheck(
    user: UserProfile,
    row: ProjectRow,
    stepId: string,
    files: CodeFile[],
    result: CheckResultInput
  ): ProjectCheckOutcome {
    const project = this.guidedProject(row)
    if (!project) throw new AppError('INVALID_STATE', '教材のプロジェクトではありません。')
    const index = project.steps.findIndex((s) => s.id === stepId)
    if (index < 0) throw new AppError('NOT_FOUND', '手順が見つかりません。')
    const passedTests = new Set(result.tests.filter((t) => t.passed).map((t) => t.id))
    const steps = project.steps.slice(0, index + 1).map((s) => ({
      id: s.id,
      passed: s.tests.every((t) => passedTests.has(t.id))
    }))
    let completedNow = false
    transaction(this.db, () => {
      const at = this.nowIso()
      this.repo.replaceFiles(user.id, row.id, this.normalizeFiles(user.id, row, files), at)
      for (const s of steps) this.repo.setCheck(user.id, row.id, `step:${s.id}`, s.passed, at)
      this.repo.touch(user.id, row.id, at)
      // 最後の手順まで（＝すべての手順）をまとめて確かめて合格したら完成
      const allPassed = index === project.steps.length - 1 && steps.every((s) => s.passed)
      if (allPassed && row.status !== 'completed') {
        this.repo.markCompleted(user.id, row.id, at)
        completedNow = true
        this.gamification?.onProjectCompleted(user, project.id, row.solution_viewed_at !== null)
      }
    })
    return { project: this.get(user, row.id), steps, completedNow }
  }

  setSelfCheck(user: UserProfile, id: string, index: number, checked: boolean): UserProjectDetail {
    const row = this.require(user, id)
    const project = this.guidedProject(row)
    if (!project || index >= project.checklist.length) {
      throw new AppError('NOT_FOUND', '確かめる項目が見つかりません。')
    }
    this.repo.setCheck(user.id, id, `self:${index}`, checked, this.nowIso())
    return this.get(user, id)
  }

  /** 完成例（見たことを記録する。完成前に見ると、完成したときの XP が減る） */
  solution(user: UserProfile, id: string): { files: CodeFile[] } {
    const row = this.require(user, id)
    const project = this.guidedProject(row)
    if (!project) throw new AppError('INVALID_STATE', '教材のプロジェクトではありません。')
    if (row.status !== 'completed') this.repo.markSolutionViewed(user.id, id, this.nowIso())
    return { files: project.files.map((f) => ({ path: f.path, content: f.solution })) }
  }

  // ---------- 書き出し ----------

  /** フォルダの中に、プロジェクトの名前のフォルダを作ってファイルを書き出す。作ったフォルダを返す */
  async exportTo(user: UserProfile, id: string, parentDir: string): Promise<string> {
    const detail = this.get(user, id)
    const base = ProjectService.folderName(detail.title)
    try {
      for (let n = 1; n <= 100; n++) {
        const dir = join(parentDir, n === 1 ? base : `${base} (${n})`)
        try {
          await mkdir(dir)
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue
          throw e
        }
        for (const f of detail.files) await writeFile(join(dir, f.path), f.content, 'utf8')
        return dir
      }
      throw new Error('同じ名前のフォルダが多すぎます')
    } catch (e) {
      throw new AppError(
        'EXPORT_FAILED',
        `ファイルを書き出せませんでした（${e instanceof Error ? e.message : String(e)}）`
      )
    }
  }

  /** フォルダ名に使えない文字を置き換える（Windows の予約名も避ける） */
  static folderName(title: string): string {
    const safe = title
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/[. ]+$/, '')
      .trim()
    if (!safe || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(safe)) return 'project'
    return safe
  }

  // ---------- 内部 ----------

  private nowIso(): string {
    return this.now().toISOString()
  }

  private require(user: UserProfile, id: string): ProjectRow {
    const row = this.repo.get(user.id, id)
    if (!row) throw new AppError('NOT_FOUND', 'プロジェクトが見つかりません。')
    return row
  }

  private requireFree(user: UserProfile, id: string): ProjectRow {
    const row = this.require(user, id)
    if (this.guidedProject(row)) {
      throw new AppError('INVALID_STATE', '教材のプロジェクトは名前の変更・削除ができません。')
    }
    return row
  }

  /** 教材のプロジェクトなら、その教材（教材から無くなったものは null） */
  private guidedProject(row: ProjectRow): ProjectContent | null {
    return row.project_id && this.content.hasProject(row.project_id)
      ? this.content.getProject(row.project_id)
      : null
  }

  private stepResults(
    user: UserProfile,
    row: ProjectRow,
    project: ProjectContent | null
  ): Record<string, boolean> {
    if (!project) return {}
    const checks = new Map(
      this.repo
        .listChecks(user.id, row.id)
        .filter((c) => c.check_id.startsWith('step:'))
        .map((c) => [c.check_id.slice(5), c.passed === 1])
    )
    return Object.fromEntries(project.steps.map((s) => [s.id, checks.get(s.id) ?? false]))
  }

  private detail(user: UserProfile, row: ProjectRow): UserProjectDetail {
    const project = this.guidedProject(row)
    const stored = this.repo.listFiles(user.id, row.id)
    const files: CodeFile[] = project
      ? project.files.map((f) => ({
          path: f.path,
          content: f.readonly
            ? f.starter
            : (stored.find((x) => x.path === f.path)?.content ?? f.starter)
        }))
      : stored.map((f) => ({ path: f.path, content: f.content }))
    const selfChecks: Record<number, boolean> = {}
    for (const c of this.repo.listChecks(user.id, row.id)) {
      if (c.check_id.startsWith('self:')) selfChecks[Number(c.check_id.slice(5))] = c.passed === 1
    }
    return {
      id: row.id,
      projectId: row.project_id,
      guided: project !== null,
      title: row.title,
      language: row.language,
      status: row.status,
      files,
      entry: project?.entry ?? PROJECT_FILE_RULES[row.language].entry,
      steps: this.stepResults(user, row, project),
      selfChecks,
      solutionViewed: row.solution_viewed_at !== null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at
    }
  }
}
