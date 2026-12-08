/**
 * 使い方: npm run content
 * content/ を検証して resources/content.json を生成する。問題があれば一覧を表示して終了コード 1 で終わる。
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildContent } from './lib/content-builder'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const contentDir = resolve(root, 'content')
const outFile = resolve(root, 'resources/content.json')

const { bundle, issues } = await buildContent(contentDir)

if (!bundle) {
  console.error(`教材に ${issues.length} 件の問題があります:\n`)
  for (const i of issues) console.error(`  content/${i.file}: ${i.message}`)
  process.exit(1)
}

await mkdir(dirname(outFile), { recursive: true })
await writeFile(outFile, JSON.stringify(bundle))

const lessonCount = Object.keys(bundle.lessons).length
const questionCount = Object.keys(bundle.questions).length
const perCourse = bundle.courses
  .map((c) => {
    const units = c.levels.flatMap((l) => l.units)
    return `${c.title} ${units.flatMap((u) => u.lessons).length}/${units.flatMap((u) => u.questions).length}`
  })
  .join(' / ')
console.log(
  `教材をビルドしました: ${lessonCount} レッスン・${questionCount} 問・プロジェクト ${(bundle.projects ?? []).length} 個（レッスン/問題: ${perCourse}） version=${bundle.version}`
)
