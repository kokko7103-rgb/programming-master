/**
 * 概念・実績・デイリーミッション（content/concepts.yaml・achievements.yaml・missions.yaml）の検証と変換。
 * content-builder.ts から呼ばれる。
 *
 * 検証すること
 *  - スキーマ・ID の重複
 *  - 概念：関連レッスンが存在し、同じ言語であること。問題の concepts が存在し、問題と同じ言語であること
 *  - 実績：unit_completed のユニットが course.yaml にあること
 *  - 実績：level_completed のレベルがあり、教材準備中のユニットがないこと
 *  - ミッション：数を目標にするミッションの title に {target} があること
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { z } from 'zod'
import {
  AchievementsFileSchema,
  ConceptsFileSchema,
  MissionsFileSchema
} from '../../src/shared/schemas'
import type {
  AchievementCondition,
  AchievementDef,
  ConceptContent,
  CourseSummary,
  Language,
  LessonContent,
  MissionTemplate,
  ProjectContent,
  QuestionContent
} from '../../src/shared/types'
import type { ContentIssue } from './content-builder'
import { parseContentYaml } from './yaml'

export interface MetaContent {
  concepts: ConceptContent[]
  achievements: AchievementDef[]
  missions: MissionTemplate[]
}

function zodIssues(file: string, error: z.ZodError): ContentIssue[] {
  return error.issues.map((i) => ({
    file,
    message: `${i.path.length ? i.path.map(String).join('.') + ': ' : ''}${i.message}`
  }))
}

async function readFileYaml(
  contentDir: string,
  name: string,
  issues: ContentIssue[]
): Promise<unknown> {
  const path = join(contentDir, name)
  if (!existsSync(path)) {
    issues.push({ file: name, message: 'ファイルがありません' })
    return undefined
  }
  try {
    return parseContentYaml(await readFile(path, 'utf8'))
  } catch (e) {
    issues.push({ file: name, message: `YAML として読めません: ${(e as Error).message}` })
    return undefined
  }
}

function duplicates(ids: string[]): string[] {
  const seen = new Set<string>()
  const dup = new Set<string>()
  for (const id of ids) (seen.has(id) ? dup : seen).add(id)
  return [...dup]
}

/** 3 つのファイルを読み、スキーマを検証して変換する（他の教材との対応は checkMeta で確かめる） */
export async function readMeta(contentDir: string, issues: ContentIssue[]): Promise<MetaContent> {
  const meta: MetaContent = { concepts: [], achievements: [], missions: [] }

  const conceptsRaw = await readFileYaml(contentDir, 'concepts.yaml', issues)
  if (conceptsRaw !== undefined) {
    const p = ConceptsFileSchema.safeParse(conceptsRaw)
    if (!p.success) issues.push(...zodIssues('concepts.yaml', p.error))
    else {
      meta.concepts = p.data.map((c) => ({
        id: c.id,
        label: c.label,
        language: c.id.split('.')[0] as Language,
        description: c.description,
        lessonId: c.lesson ?? null
      }))
      for (const id of duplicates(meta.concepts.map((c) => c.id)))
        issues.push({ file: 'concepts.yaml', message: `概念「${id}」が重複しています` })
    }
  }

  const achievementsRaw = await readFileYaml(contentDir, 'achievements.yaml', issues)
  if (achievementsRaw !== undefined) {
    const p = AchievementsFileSchema.safeParse(achievementsRaw)
    if (!p.success) issues.push(...zodIssues('achievements.yaml', p.error))
    else {
      meta.achievements = p.data.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        icon: a.icon,
        condition: normalizeCondition(a.condition)
      }))
      for (const id of duplicates(meta.achievements.map((a) => a.id)))
        issues.push({ file: 'achievements.yaml', message: `実績「${id}」が重複しています` })
    }
  }

  const missionsRaw = await readFileYaml(contentDir, 'missions.yaml', issues)
  if (missionsRaw !== undefined) {
    const p = MissionsFileSchema.safeParse(missionsRaw)
    if (!p.success) issues.push(...zodIssues('missions.yaml', p.error))
    else {
      meta.missions = p.data.map((m) => ({
        id: m.id,
        title: m.title,
        metric: m.metric,
        target: m.target,
        when: m.when ?? null,
        pick: m.pick
      }))
      for (const id of duplicates(meta.missions.map((m) => m.id)))
        issues.push({ file: 'missions.yaml', message: `ミッション「${id}」が重複しています` })
      for (const m of meta.missions) {
        if (!m.title.includes('{target}'))
          issues.push({
            file: 'missions.yaml',
            message: `ミッション「${m.id}」の title に {target}（目標の数）を入れてください`
          })
        if (m.target === 'goal' && m.metric !== 'study_minutes')
          issues.push({
            file: 'missions.yaml',
            message: `ミッション「${m.id}」：target: goal は study_minutes でだけ使えます`
          })
      }
    }
  }
  return meta
}

/** zod の結果（省略された項目は undefined）を、型の決まった形（null）にそろえる */
function normalizeCondition(
  c: z.output<typeof AchievementsFileSchema>[number]['condition']
): AchievementCondition {
  switch (c.type) {
    case 'lessons_completed':
      return { type: c.type, count: c.count, language: c.language ?? null }
    case 'questions_solved':
      return {
        type: c.type,
        count: c.count,
        language: c.language ?? null,
        questionTypes: c.questionTypes ?? null
      }
    case 'projects_completed':
      return { type: c.type, count: c.count, language: c.language ?? null }
    default:
      return c
  }
}

/** 他の教材（レッスン・問題・コース）との対応を確かめる */
export function checkMeta(
  meta: MetaContent,
  ctx: {
    courses: CourseSummary[]
    lessons: Record<string, LessonContent>
    questions: Record<string, QuestionContent>
    questionFiles: Map<string, string>
    projects: ProjectContent[]
  },
  issues: ContentIssue[]
): void {
  const concepts = new Map(meta.concepts.map((c) => [c.id, c]))
  for (const c of meta.concepts) {
    if (!c.lessonId) continue
    if (!ctx.lessons[c.lessonId]) {
      issues.push({
        file: 'concepts.yaml',
        message: `概念「${c.id}」のレッスン「${c.lessonId}」がありません`
      })
    } else if (!c.lessonId.startsWith(`${c.language}.`)) {
      issues.push({
        file: 'concepts.yaml',
        message: `概念「${c.id}」のレッスンは同じ言語のレッスンにしてください`
      })
    }
  }

  for (const q of Object.values(ctx.questions)) {
    const file = ctx.questionFiles.get(q.id) ?? q.id
    for (const id of q.concepts) {
      const c = concepts.get(id)
      if (!c) issues.push({ file, message: `概念「${id}」が concepts.yaml にありません` })
      else if (c.language !== q.language)
        issues.push({ file, message: `概念「${id}」は ${c.language} の概念です` })
    }
  }

  const units = new Set(
    ctx.courses.flatMap((c) => c.levels.flatMap((l) => l.units.map((u) => u.id)))
  )
  for (const a of meta.achievements) {
    if (a.condition.type === 'unit_completed' && !units.has(a.condition.unit)) {
      issues.push({
        file: 'achievements.yaml',
        message: `実績「${a.id}」のユニット「${a.condition.unit}」が course.yaml にありません`
      })
    }
    if (a.condition.type === 'projects_completed') {
      const { count, language } = a.condition
      const available = ctx.projects.filter((p) => !language || p.language === language).length
      if (count > available) {
        issues.push({
          file: 'achievements.yaml',
          message: `実績「${a.id}」は ${count} 個のプロジェクトが必要ですが、${language ? `${language} の` : ''}プロジェクトは ${available} 個しかありません`
        })
      }
    }
    if (a.condition.type === 'level_completed') {
      const { language, level } = a.condition
      const found = ctx.courses
        .find((c) => c.id === language)
        ?.levels.find((l) => l.number === level)
      // 「レベル修了」が本当にレベル全体を終えたことを表すよう、教材準備中のユニットがあるレベルは指定できない
      const empty = found?.units.filter((u) => u.lessons.length === 0) ?? []
      if (!found) {
        issues.push({
          file: 'achievements.yaml',
          message: `実績「${a.id}」の ${language} の LEVEL ${level} が course.yaml にありません`
        })
      } else if (empty.length > 0) {
        issues.push({
          file: 'achievements.yaml',
          message: `実績「${a.id}」の ${language} の LEVEL ${level} には、教材準備中のユニット（${empty.map((u) => u.title).join('・')}）があります`
        })
      }
    }
  }
}
