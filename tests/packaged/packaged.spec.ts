import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

/**
 * インストーラに入れるアプリ（electron-builder の出力）そのものを起動して確かめる。
 * 開発用のビルドでは通っても、パッケージにすると教材・Pyodide・同梱の JDK の場所が変わるため。
 *
 * 使い方：CODE_QUEST_EXECUTABLE にアプリの実行ファイルを指定して
 *   npx playwright test -c playwright.packaged.config.ts
 * （Windows の例：release/win-unpacked/CODE QUEST.exe）
 */

const EXECUTABLE = process.env['CODE_QUEST_EXECUTABLE']
/** パッケージに入れた教材と同じもの（ビルドの前に npm run content で作る）からレッスンの数を数える */
const LESSONS = Object.keys(
  (
    JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../../resources/content.json'), 'utf8')
    ) as { lessons: object }
  ).lessons
).length

test.skip(!EXECUTABLE, 'CODE_QUEST_EXECUTABLE が指定されていません')

test('パッケージ版：教材・Python・Java が動く', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'cq-packaged-'))
  const args: string[] = []
  if (process.getuid?.() === 0) args.push('--no-sandbox')
  const app = await electron.launch({
    executablePath: EXECUTABLE!,
    args,
    env: { ...process.env, CODE_QUEST_USER_DATA: userData }
  })
  try {
    const page = await app.firstWindow()
    await page.setViewportSize({ width: 1360, height: 860 })

    /** エディタの内容を、クリップボードから貼り付けて置き換える */
    const setEditor = async (code: string) => {
      await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), code)
      await page.locator('.monaco-editor').first().click()
      await page.keyboard.press('ControlOrMeta+A')
      await page.keyboard.press('ControlOrMeta+V')
    }

    // ---- 同梱の教材 ----
    await page.getByLabel('名前（ニックネーム）').fill('テスト')
    await page.getByRole('button', { name: '学習をはじめる' }).click()
    await expect(page.getByRole('heading', { name: 'こんにちは、テストさん' })).toBeVisible()
    await expect(page.getByText(`0 / ${LESSONS} レッスン`)).toBeVisible()
    const info = (await page.evaluate(() => window.codeQuest.invoke('app:getInfo'))) as {
      ok: boolean
      data: { isPackaged: boolean }
    }
    expect(info).toMatchObject({ ok: true, data: { isPackaged: true } })

    // ---- Python（Pyodide） ----
    await page.getByRole('link', { name: 'コードを試す' }).click()
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(true)
    await expect(page.locator('.monaco-editor').first()).toBeVisible()
    await setEditor('print("パッケージ", 6 * 7)')
    await page.getByRole('button', { name: '実行' }).click()
    await expect(page.getByTestId('run-output')).toContainText('パッケージ 42', {
      timeout: 90_000
    })

    // ---- Java（同梱の JDK） ----
    await page.getByRole('link', { name: 'Java', exact: true }).click()
    await setEditor('void main() {\n    IO.println("合計: " + (120 + 3));\n}')
    await page.getByRole('button', { name: '実行' }).click()
    await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'ok', {
      timeout: 90_000
    })
    await expect(page.getByTestId('run-output')).toContainText('合計: 123')
    // ファイルを読むコードは実行しない
    await setEditor('void main() throws Exception {\n    new java.io.FileReader("secret.txt");\n}')
    await page.getByRole('button', { name: '実行' }).click()
    await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'blocked', {
      timeout: 90_000
    })

    // ---- 設定：実行環境の表示 ----
    await page.getByRole('link', { name: '設定' }).click()
    await expect(page.getByTestId('java-status')).toContainText('隔離のレベル', {
      timeout: 30_000
    })
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
})
