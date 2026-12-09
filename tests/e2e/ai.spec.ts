import { mkdtempSync, rmSync } from 'node:fs'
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
 * Phase 5 の E2E：AI 講師。通信しない仮の AI（CODE_QUEST_AI_FAKE=1）で動かす。
 *  - 同意と API キーが無いうちは使えず、設定画面への案内が出る
 *  - 設定で同意して API キーを登録すると、段階的なヒント・質問・止める・エラー表示が使える
 *  - 類似問題を作ると、画面で実行して確かめてから練習問題の画面を開く
 *  - 学習アドバイスを受け取れる。オフラインのときはボタンが使えず、理由が表示される
 */

const ROOT = resolve(import.meta.dirname, '../..')
const SHOTS = process.env['E2E_SCREENSHOT_DIR']
const QUESTION = 'python.l1.intro.q-hello-code'
// 形式だけ正しい、テスト用の API キー（仮の AI は使わない）
const FAKE_KEY = `sk-ant-test-${'x'.repeat(32)}`
let userData: string

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const args = [ROOT]
  if (process.getuid?.() === 0) args.unshift('--no-sandbox')
  const app = await electron.launch({
    args,
    env: { ...process.env, CODE_QUEST_USER_DATA: userData, CODE_QUEST_AI_FAKE: '1' }
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 900 })
  page.on('dialog', (d) => void d.accept())
  return { app, page }
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

async function go(page: Page, path: string) {
  await page.evaluate((p) => {
    window.location.hash = p
  }, path)
}

test.beforeAll(() => {
  userData = mkdtempSync(join(tmpdir(), 'cq-e2e5-'))
})
test.afterAll(() => {
  rmSync(userData, { recursive: true, force: true })
})

test('AI 講師：設定 → ヒント・質問 → 類似問題 → 学習アドバイス', async () => {
  test.setTimeout(240_000)
  const { app, page } = await launch()

  await page.getByLabel('名前（ニックネーム）').fill('さぶろう')
  await page.getByRole('button', { name: '学習をはじめる' }).click()
  await expect(page.getByRole('heading', { name: 'こんにちは、さぶろうさん' })).toBeVisible()

  // ---- 設定前：使えない理由と案内 ----
  await go(page, `/exercises/${QUESTION}`)
  const panel = page.getByTestId('ai-panel')
  await expect(panel).toBeVisible()
  await expect(panel.getByText('送る内容の確認と API キーの登録が必要です')).toBeVisible()
  await expect(panel.getByRole('button', { name: /1 考え方/ })).toBeDisabled()
  await expect(panel.getByRole('button', { name: 'コードを解説' })).toBeDisabled()

  // ---- 設定：同意と API キー ----
  await panel.getByRole('link', { name: '設定を開く' }).click()
  const settings = page.getByTestId('ai-settings')
  await expect(settings).toBeVisible()
  await expect(settings.getByText('テスト用の仮の AI').first()).toBeVisible()
  await expect(settings.getByText('隠しテストの中身は送りません', { exact: false })).toBeVisible()
  await settings.getByRole('checkbox').check()
  await settings.getByRole('textbox', { name: 'API キー' }).fill('abc')
  await settings.getByRole('button', { name: '保存' }).click()
  await expect(settings.getByRole('alert')).toContainText('API キーの形式が正しくありません')
  await settings.getByRole('textbox', { name: 'API キー' }).fill(FAKE_KEY)
  await settings.getByRole('button', { name: '保存' }).click()
  await expect(settings.getByText('登録済み')).toBeVisible()
  await expect(settings.getByText('使えます')).toBeVisible()
  await settings.getByRole('button', { name: '接続を確かめる' }).click()
  await expect(settings.getByText('つながりました')).toBeVisible()
  await shot(page, '50-ai-settings')

  // ---- 段階的なヒント ----
  await go(page, `/exercises/${QUESTION}`)
  await expect(panel.getByRole('button', { name: /1 考え方/ })).toBeEnabled()
  await expect(panel.getByRole('button', { name: /2 問題の箇所/ })).toBeDisabled()
  await panel.getByRole('button', { name: /1 考え方/ }).click()
  const answer = page.getByTestId('ai-answer')
  await expect(answer).toContainText('テスト用の仮の AI 講師')
  await expect(answer).toContainText('ヒント（段階 1）をください。')
  // Markdown のコードブロックが、HTML ではなく要素として表示される
  await expect(answer.locator('pre code')).toContainText('print("確かめたい値", x)')
  await expect(panel.getByRole('button', { name: /2 問題の箇所/ })).toBeEnabled()
  await expect(panel.getByRole('button', { name: /3 手順/ })).toBeDisabled()
  await expect(panel.getByText('AI ヒント：段階 1 まで見ました')).toBeVisible()
  // 解答例の解説は、2 回採点するまで使えない
  await expect(panel.getByRole('button', { name: '解答例を解説' })).toBeDisabled()
  // 実行する前は、エラーの説明は使えない
  await expect(panel.getByRole('button', { name: 'エラーを説明' })).toBeDisabled()
  await shot(page, '51-ai-hint')

  // ---- 質問・止める・エラー ----
  const ask = async (text: string) => {
    await panel.getByLabel('質問する').fill(text)
    await panel.getByRole('button', { name: '送る' }).click()
  }
  await ask('FAKE_SLOW print の使い方を教えて')
  await expect(answer).toContainText('質問：FAKE_SLOW')
  await answer.getByRole('button', { name: '止める' }).click()
  await expect(answer).toContainText('止めました。')
  await ask('FAKE_ERROR 混み合ったとき')
  await expect(answer.getByRole('alert')).toContainText('AI が混み合っています')

  // ---- 実行して不合格になったら、エラーの説明を使える ----
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('test-results')).toBeVisible({ timeout: 60_000 })
  await expect(panel.getByRole('button', { name: 'エラーを説明' })).toBeEnabled()
  await panel.getByRole('button', { name: 'エラーを説明' }).click()
  await expect(answer).toContainText('エラーや不合格のテストの原因を説明してください')

  // ---- 類似問題（画面の Python で確かめてから開く） ----
  await page.getByRole('button', { name: '似た問題を作る' }).click()
  await expect(
    page.getByRole('heading', { name: '2 つの数の合計（仮の AI が作った問題）' })
  ).toBeVisible({
    timeout: 90_000
  })
  await expect(page.getByText('AI が作った練習問題').first()).toBeVisible()
  await expect(page.locator('.monaco-editor').first()).toBeVisible()
  await shot(page, '52-ai-practice')
  // 初期コードのまま採点すると不合格（2 回採点すると解答例を確認なしで見られる）
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: '採点する' }).click()
    await expect(page.getByText('不合格のテストがあります。')).toBeVisible({ timeout: 60_000 })
  }
  await expect(page.getByText('2 回採点すると確認なしで見られます')).toHaveCount(0)
  await page.getByRole('button', { name: '解答例と解説を見る' }).click()
  await expect(page.getByTestId('ai-solution')).toContainText('print(a + b)')

  // 問題演習の「AI の練習問題」に並ぶ
  await go(page, '/exercises?tab=ai')
  await expect(page.getByTestId('ai-practice-list')).toContainText('2 つの数の合計')

  // ---- 学習アドバイス ----
  await go(page, '/progress')
  await page.getByRole('button', { name: 'アドバイスをもらう' }).click()
  await expect(page.getByTestId('ai-advice')).toContainText('仮の AI によるアドバイスです')

  // ---- オフライン：使えない理由を表示する ----
  await page.context().setOffline(true)
  await go(page, `/exercises/${QUESTION}`)
  await expect(panel.getByText('インターネットに接続されていないため')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'コードを解説' })).toBeDisabled()
  await page.context().setOffline(false)
  await expect(panel.getByRole('button', { name: 'コードを解説' })).toBeEnabled()

  // ---- 設定：今月の利用回数が増え、API キーを削除すると使えなくなる ----
  await go(page, '/settings')
  await expect(settings.getByText(/今月の利用回数（このプロフィール）：[1-9]\d* 回/)).toBeVisible()
  await settings.getByRole('button', { name: '削除' }).click()
  await expect(settings.getByRole('textbox', { name: 'API キー' })).toBeVisible()
  await expect(settings.getByText('まだ使えません')).toBeVisible()

  await app.close()
})
