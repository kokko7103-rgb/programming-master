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
 * Phase 4 の E2E：プロジェクト制作。
 *  - 教材のプロジェクト（Python のじゃんけん）を始め、初期コードのまま確かめると不合格になる
 *  - 完成例をエディタに入れて最後の手順を確かめると完成し、経験値と実績が付く。再起動しても残る
 *  - 自由制作（HTML / CSS）を作り、ファイルを追加して、フォルダに書き出し、削除する
 * フォルダの選択ダイアログは、main の dialog を差し替えて決まったパスを返す。
 */

const ROOT = resolve(import.meta.dirname, '../..')
const SHOTS = process.env['E2E_SCREENSHOT_DIR']
const PROJECTS = (
  JSON.parse(readFileSync(join(ROOT, 'resources/content.json'), 'utf8')) as {
    projects?: unknown[]
  }
).projects!.length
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
  // 完成例を見る・ファイルの削除などの確認は「OK」を押す
  page.on('dialog', (d) => void d.accept())
  return { app, page }
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

test.beforeAll(() => {
  userData = mkdtempSync(join(tmpdir(), 'cq-e2e4-'))
  work = mkdtempSync(join(tmpdir(), 'cq-e2e4-files-'))
})
test.afterAll(() => {
  rmSync(userData, { recursive: true, force: true })
  rmSync(work, { recursive: true, force: true })
})

test('教材のプロジェクトを完成させる → 自由制作を作って書き出す', async () => {
  test.setTimeout(180_000)
  let { app, page } = await launch()
  const nav = page.getByRole('navigation', { name: 'メインメニュー' })

  // ---- プロフィール作成 ----
  await page.getByLabel('名前（ニックネーム）').fill('じろう')
  await page.getByRole('button', { name: '学習をはじめる' }).click()
  await expect(page.getByRole('heading', { name: 'こんにちは、じろうさん' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'プロジェクト' })).not.toContainText('準備中')

  // ---- 一覧 ----
  await nav.getByRole('link', { name: 'プロジェクト' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'プロジェクト' })).toBeVisible()
  await expect(page.getByTestId('guided-project')).toHaveCount(PROJECTS)
  await expect(page.getByText('まだ自由制作のプロジェクトはありません。')).toBeVisible()
  await shot(page, '40-projects')

  // ---- 教材のプロジェクトを始める ----
  await page.getByTestId('guided-project').filter({ hasText: 'じゃんけんゲーム' }).click()
  await expect(page.getByRole('heading', { name: 'じゃんけんゲーム' })).toBeVisible()
  await page.getByRole('button', { name: 'このプロジェクトを始める' }).click()
  await expect(page.getByTestId('check-step')).toBeVisible()
  await expect(page.getByText('確かめた手順 0 / 5')).toBeVisible()

  // 初期コードのまま確かめると、最初の手順に合格しない
  await page.getByTestId('check-step').click()
  const results = page.getByTestId('check-results')
  await expect(results).toContainText(/件中 0 件のテストに合格/, { timeout: 60_000 })
  await expect(page.getByText('確かめた手順 0 / 5')).toBeVisible()
  await shot(page, '41-project-check-fail')

  // 完成例をエディタに入れて、最後の手順まで確かめる
  await page.getByRole('button', { name: '完成例を見る' }).click()
  await expect(page.getByTestId('project-solution')).toBeVisible()
  await page.getByRole('button', { name: 'エディタに入れる' }).click()
  await expect(page.getByText('自動保存しました')).toBeVisible()
  await page.getByTestId('step-three-rounds').click()
  await page.getByTestId('check-step').click()
  await expect(page.getByTestId('project-completed')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByText('確かめた手順 5 / 5')).toBeVisible()
  const toasts = page.getByTestId('reward-toast')
  // 完成例を見てから完成させたので、経験値は少しだけ
  await expect(toasts.filter({ hasText: '+20 XP' })).toBeVisible()
  await expect(toasts.filter({ hasText: '実績「はじめての作品」を獲得' })).toBeVisible()
  await shot(page, '42-project-completed')

  // 実行する（標準入力つき）
  await page.getByRole('tab', { name: '実行結果' }).click()
  await page.getByRole('textbox', { name: /標準入力/ }).fill('グー\nチョキ\nパー\n')
  await page.getByRole('button', { name: '実行', exact: true }).click()
  await expect(page.getByTestId('run-output')).toContainText(/結果: \d 勝 \d 敗 \d 分/, {
    timeout: 60_000
  })

  // ---- 再起動しても完成のまま ----
  await app.close()
  ;({ app, page } = await launch())
  await page.getByRole('link', { name: 'プロジェクト' }).click()
  const janken = page.getByTestId('guided-project').filter({ hasText: 'じゃんけんゲーム' })
  await expect(janken).toContainText('完成')
  await expect(janken).toContainText('5 / 5')

  // ---- 自由制作：作る ----
  await page.getByRole('button', { name: '新しく作る' }).click()
  await page.getByRole('button', { name: '作る', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('名前を入力してください')
  await page.getByPlaceholder('例：数当てゲーム').fill('ねこのページ')
  await page.locator('form label').filter({ hasText: 'HTML / CSS' }).click()
  await page.getByRole('button', { name: '作る', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'ねこのページ' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'index.html' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'style.css' })).toBeVisible()
  // プレビューに最初のページが表示される
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: 'ねこのページ' })
  ).toBeVisible()

  // ファイルを追加する：HTML は 1 つだけ
  await page.getByRole('button', { name: '追加', exact: true }).click()
  const fileName = page.getByLabel('追加するファイルの名前')
  await fileName.fill('about.html')
  await page.getByRole('button', { name: '追加', exact: true }).click()
  // （エディタ（Monaco）にも読み上げ用の alert があるので、文で絞り込む）
  await expect(
    page.getByRole('alert').filter({ hasText: 'HTML ファイルは index.html の 1 つだけです' })
  ).toBeVisible()
  await fileName.fill('layout.css')
  await page.getByRole('button', { name: '追加', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'layout.css' })).toBeVisible()
  await expect(page.getByText('自動保存しました')).toBeVisible()
  await shot(page, '43-free-project')

  // ---- フォルダに書き出す ----
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never
  }, work)
  await page.getByRole('button', { name: 'フォルダに書き出す' }).click()
  await expect(page.getByRole('status').filter({ hasText: '書き出しました' })).toBeVisible()
  for (const f of ['index.html', 'style.css', 'layout.css']) {
    expect(existsSync(join(work, 'ねこのページ', f)), f).toBe(true)
  }
  expect(readFileSync(join(work, 'ねこのページ', 'index.html'), 'utf8')).toContain(
    '<h1>ねこのページ</h1>'
  )

  // 一覧に表示される
  await page.getByRole('link', { name: '一覧' }).click()
  const mine = page.getByTestId('free-project')
  await expect(mine).toHaveCount(1)
  await expect(mine).toContainText('ファイル 3 個')

  // ---- 削除する ----
  await mine.click()
  await page.getByRole('button', { name: '削除', exact: true }).click()
  await expect(page.getByText('まだ自由制作のプロジェクトはありません。')).toBeVisible()
  // 書き出したファイルは消えない
  expect(existsSync(join(work, 'ねこのページ', 'index.html'))).toBe(true)

  await app.close()
})
