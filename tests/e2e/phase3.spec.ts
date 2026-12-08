import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'

/**
 * Phase 3 の E2E：経験値・実績の通知、学習進捗・実績の画面、学習データの書き出しと読み込み。
 * ファイルの保存・選択ダイアログは、main の dialog を差し替えて決まったパスを返す。
 */

const ROOT = resolve(import.meta.dirname, '../..')
const SHOTS = process.env['E2E_SCREENSHOT_DIR']
const LESSONS = Object.keys(
  (JSON.parse(readFileSync(join(ROOT, 'resources/content.json'), 'utf8')) as { lessons: object })
    .lessons
).length
let userData: string
let work: string

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const args = [ROOT]
  if (process.getuid?.() === 0) args.unshift('--no-sandbox')
  const app = await electron.launch({
    args,
    env: { ...process.env, CODE_QUEST_USER_DATA: userData }
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  return { app, page }
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

test.beforeAll(() => {
  userData = mkdtempSync(join(tmpdir(), 'cq-e2e3-'))
  work = mkdtempSync(join(tmpdir(), 'cq-e2e3-files-'))
})
test.afterAll(() => {
  rmSync(userData, { recursive: true, force: true })
  rmSync(work, { recursive: true, force: true })
})

test('レッスン完了で経験値と実績 → 学習進捗・実績の画面 → 書き出しと読み込み', async () => {
  const { app, page } = await launch()
  const nav = page.getByRole('navigation', { name: 'メインメニュー' })

  // ---- プロフィール作成 ----
  await page.getByLabel('名前（ニックネーム）').fill('はなこ')
  await page.getByRole('button', { name: '学習をはじめる' }).click()
  await expect(page.getByRole('heading', { name: 'こんにちは、はなこさん' })).toBeVisible()
  await expect(page.getByTestId('home-level')).toHaveText('1')
  await expect(page.getByTestId('sidebar-level')).toHaveText('Lv 1')
  // 実装済みになった機能は「準備中」と表示しない
  await expect(nav.getByRole('link', { name: '学習進捗' })).not.toContainText('準備中')
  await expect(nav.getByRole('link', { name: '実績・バッジ' })).not.toContainText('準備中')

  // ---- レッスンを完了 → 通知 ----
  await nav.getByRole('link', { name: '学習コース' }).click()
  await page
    .getByRole('link', { name: /Python/ })
    .first()
    .click()
  await page.getByRole('link', { name: /はじめてのプログラム/ }).click()
  await page.getByRole('button', { name: 'このレッスンを完了にする' }).click()
  const toasts = page.getByTestId('reward-toast')
  await expect(toasts.filter({ hasText: '+10 XP' })).toBeVisible()
  await expect(toasts.filter({ hasText: '実績「はじめの一歩」を獲得' })).toBeVisible()
  await shot(page, '30-reward-toasts')

  // 完了を取り消して付け直しても、経験値は増えない（二重付与しない）
  await page.getByRole('button', { name: '未完了に戻す' }).click()
  await page.getByRole('button', { name: 'このレッスンを完了にする' }).click()
  await expect(page.getByText('このレッスンを完了しました')).toBeVisible()

  // ---- 実績・バッジ ----
  await nav.getByRole('link', { name: '実績・バッジ' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '実績・バッジ' })).toBeVisible()
  await expect(page.getByTestId('missions').getByRole('listitem')).toHaveCount(3)
  await expect(page.getByTestId('achievement-first-lesson')).toHaveAttribute(
    'data-unlocked',
    'true'
  )
  await expect(page.getByTestId('achievement-lessons-5')).toHaveAttribute('data-unlocked', 'false')
  // ミッション（レッスン 1 つ）を達成していれば +15 XP も入る。どちらでも、レッスンの XP は 10 だけ
  const total = Number(
    (await page.getByText(/累計 \d+ XP/).textContent())?.match(/(\d+) XP/)?.[1] ?? 'NaN'
  )
  expect([10, 25]).toContain(total)
  await expect(page.getByRole('group', { name: '直近 12 週の学習カレンダー' })).toBeVisible()
  await shot(page, '31-achievements')

  // ---- 学習進捗 ----
  await nav.getByRole('link', { name: '学習進捗' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '学習進捗' })).toBeVisible()
  const chart = page.getByRole('group', { name: '直近 30 日の学習時間（分）' })
  await expect(chart.getByRole('button')).toHaveCount(30)
  // キーボードで棒を選ぶと、詳しい数値が出る
  await chart.getByRole('button').last().focus()
  await expect(page.getByText('経験値', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '表で見る' }).first().click()
  await expect(page.getByRole('table', { name: '直近 30 日の学習時間' })).toBeVisible()
  await expect(page.getByText('今のところ苦手分野はありません。', { exact: false })).toBeVisible()
  // 報酬の通知にも同じ文が出るので、本文の中で探す
  await expect(
    page.locator('#main').getByText('レッスン「はじめてのプログラム」を完了')
  ).toBeVisible()
  await shot(page, '32-progress')

  // ---- 書き出し ----
  const exportPath = join(work, 'backup.json')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as never
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never
  }, exportPath)
  await nav.getByRole('link', { name: '設定' }).click()
  await page.getByRole('button', { name: '書き出す' }).click()
  await expect(page.getByText('保存しました')).toBeVisible()
  expect(existsSync(exportPath)).toBe(true)
  const file = JSON.parse(readFileSync(exportPath, 'utf8')) as {
    format: string
    profile: { username: string }
    data: { lesson_progress: unknown[]; xp_events: { source_type: string }[] }
  }
  expect(file.format).toBe('code-quest-backup')
  expect(file.profile.username).toBe('はなこ')
  expect(file.data.lesson_progress).toHaveLength(1)
  expect(file.data.xp_events.filter((e) => e.source_type === 'lesson')).toHaveLength(1)

  // ---- 読み込み（同じプロフィールがあるので、別のプロフィールとして） ----
  await page.getByRole('button', { name: 'ファイルを選ぶ' }).click()
  const preview = page.getByTestId('import-preview')
  await expect(preview).toBeVisible()
  await expect(preview.getByText('完了したレッスン 1')).toBeVisible()
  await expect(preview.getByText('この PC にも「はなこ」のプロフィールがあります')).toBeVisible()
  await shot(page, '33-import-preview')
  await preview.getByRole('button', { name: '読み込む' }).click()
  await expect(
    page.getByText('読み込みました。プロフィール「はなこ」に切り替えました。')
  ).toBeVisible()
  // 2 つ目のプロフィールができ、学習データも引き継がれている
  await expect(page.getByRole('listitem').filter({ hasText: 'はなこ' })).toHaveCount(2)
  await nav.getByRole('link', { name: 'ホーム' }).click()
  await expect(page.getByText(`1 / ${LESSONS} レッスン`)).toBeVisible()

  // ---- 壊れたファイルは読み込まない ----
  await app.evaluate(
    ({ dialog }, path) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never
    },
    join(ROOT, 'package.json')
  )
  await nav.getByRole('link', { name: '設定' }).click()
  await page.getByRole('button', { name: 'ファイルを選ぶ' }).click()
  await expect(page.getByText('CODE QUEST のバックアップファイルではありません。')).toBeVisible()

  await app.close()
})
