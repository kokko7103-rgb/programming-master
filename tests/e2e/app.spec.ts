import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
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
 * Phase 1 の E2E：実際の Electron アプリを起動して操作する。
 * 学習データは一時フォルダに保存し、再起動しても残ることを確かめる。
 * 事前に npm run build が必要（npm run test:e2e が自動で行う）。
 */

const ROOT = resolve(import.meta.dirname, '../..')
const SHOTS = process.env['E2E_SCREENSHOT_DIR']
/** 教材のレッスンの数（教材を増やしてもテストを直さなくて済むように、ビルドした教材から数える） */
const LESSONS = Object.keys(
  (JSON.parse(readFileSync(join(ROOT, 'resources/content.json'), 'utf8')) as { lessons: object })
    .lessons
).length
let userData: string

async function launch(): Promise<{ app: ElectronApplication; page: Page }> {
  const args = [ROOT]
  // CI コンテナなど root で動かすときは Chromium のサンドボックスを使えない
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
  userData = mkdtempSync(join(tmpdir(), 'cq-e2e-'))
})
test.afterAll(() => {
  rmSync(userData, { recursive: true, force: true })
})

test('初回起動 → レッスン完了 → 再起動しても進捗が残る', async () => {
  let { app, page } = await launch()

  // ---- プロフィール作成 ----
  await expect(page.getByRole('heading', { name: 'CODE QUEST へようこそ' })).toBeVisible()
  await shot(page, '01-onboarding')
  await page.getByRole('button', { name: '学習をはじめる' }).click()
  await expect(page.getByText('名前を入力してください')).toBeVisible() // 空のままでは作れない
  await page.getByLabel('名前（ニックネーム）').fill('テスト')
  await page.getByRole('button', { name: '学習をはじめる' }).click()

  // ---- ホーム ----
  await expect(page.getByRole('heading', { name: 'こんにちは、テストさん' })).toBeVisible()
  await expect(page.getByText(`0 / ${LESSONS} レッスン`)).toBeVisible()
  await expect(page.getByText('レベルとミッション')).toBeVisible() // Phase 3：レベルと今日のミッション
  await shot(page, '02-home-empty')

  // ---- コース → レベル → レッスン ----
  await page.getByRole('link', { name: '学習コース' }).click()
  await expect(page.getByRole('heading', { name: '学習コース' })).toBeVisible()
  await shot(page, '03-courses')
  await page
    .getByRole('link', { name: /Python/ })
    .first()
    .click()
  await expect(page.getByRole('tab', { name: /LEVEL 1/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('教材準備中').first()).toBeVisible()
  await shot(page, '04-course-python')
  await page.getByRole('link', { name: /はじめてのプログラム/ }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'はじめてのプログラム' })).toBeVisible()
  for (const h of ['基礎解説', 'コード例', 'コードの解説', '実践問題', '理解度チェック']) {
    await expect(page.getByRole('heading', { level: 2, name: h })).toBeVisible()
  }

  // 用語の説明
  await page.locator('article button.term', { hasText: '関数' }).first().click()
  await expect(page.getByRole('dialog', { name: '用語：関数' })).toBeVisible()
  await shot(page, '05-lesson-term')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 完了にする
  await page.getByRole('button', { name: 'このレッスンを完了にする' }).click()
  await expect(page.getByText('このレッスンを完了しました')).toBeVisible()
  await shot(page, '06-lesson-completed')

  // 次のレッスンへ
  await page.getByRole('link', { name: /次のレッスン/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: '計算してみよう' })).toBeVisible()

  // ---- ホームに反映 ----
  await page.getByRole('link', { name: 'ホーム' }).click()
  await expect(page.getByText(`1 / ${LESSONS} レッスン`)).toBeVisible()
  await expect(page.getByText('続きから')).toBeVisible()
  await expect(page.getByText('計算してみよう').first()).toBeVisible()

  // ---- 設定：ライトテーマ ----
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: '設定' })
    .click()
  await page.getByText('ライト', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('link', { name: 'ホーム' }).click()
  await shot(page, '07-home-light')

  await app.close()

  // ---- 再起動 ----
  ;({ app, page } = await launch())
  await expect(page.getByRole('heading', { name: 'こんにちは、テストさん' })).toBeVisible()
  await expect(page.getByText(`1 / ${LESSONS} レッスン`)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await app.close()
})

test('セキュリティ：画面から Node.js やファイルに触れない', async () => {
  const { app, page } = await launch()
  await page.waitForLoadState('domcontentloaded')

  const probe = await page.evaluate(async () => {
    const w = window as unknown as Record<string, unknown>
    const bridge = window.codeQuest as unknown as {
      invoke: (c: string, i?: unknown) => Promise<unknown>
      onAiEvent: (listener: (e: unknown) => void) => unknown
    }
    const unsubscribe = bridge.onAiEvent(() => undefined)
    if (typeof unsubscribe === 'function') unsubscribe()
    return {
      require: typeof w['require'],
      process: typeof w['process'],
      bridgeKeys: Object.keys(window.codeQuest).sort(),
      // AI の回答を受け取る口は、登録を解除する関数だけを返す（ipcRenderer そのものは渡さない）
      aiUnsubscribe: typeof unsubscribe,
      unknownChannel: await bridge.invoke('fs:readFile', { path: '/etc/passwd' }),
      badInput: await bridge.invoke('content:getLesson', { lessonId: '../../secret' }),
      externalFetch: await fetch('https://example.com').then(
        () => 'reached',
        () => 'blocked'
      )
    }
  })
  expect(probe.require).toBe('undefined')
  expect(probe.process).toBe('undefined')
  expect(probe.bridgeKeys).toEqual(['invoke', 'onAiEvent', 'platform'])
  expect(probe.aiUnsubscribe).toBe('function')
  expect(probe.unknownChannel).toMatchObject({ ok: false, error: { code: 'UNKNOWN_CHANNEL' } })
  expect(probe.badInput).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } })
  expect(probe.externalFetch).toBe('blocked')

  // アプリ外への遷移はできない
  await page.evaluate(() => {
    window.location.href = 'https://example.com'
  })
  await page.waitForTimeout(500)
  expect(page.url()).toContain('index.html')

  await app.close()
})
