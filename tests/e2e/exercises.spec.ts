import { existsSync, mkdtempSync, rmSync } from 'node:fs'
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
 * Phase 2 の E2E：コードの実行（Python・Java・CSS）と問題演習を、実際の Electron アプリで確かめる。
 * Java の部分は、同梱する JDK（npm run java:prepare）があるときだけ実行する。
 */

const ROOT = resolve(import.meta.dirname, '../..')
const SHOTS = process.env['E2E_SCREENSHOT_DIR']
const HAS_JAVA = ['java', 'java.exe'].some((f) => existsSync(join(ROOT, 'resources/jdk/bin', f)))

let userData: string
let app: ElectronApplication
let page: Page

async function shot(name: string) {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

/**
 * エディタの内容を置き換える。1 文字ずつ入力すると括弧の自動補完で } が増えるので、
 * 利用者がコードを貼り付けるのと同じように、クリップボードから貼り付ける
 */
async function setEditor(code: string) {
  await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), code)
  const editor = page.locator('.monaco-editor').first()
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('ControlOrMeta+V')
  await expect
    .poll(async () => (await editorText()).replace(/\s+/g, ''))
    .toBe(code.replace(/\s+/g, ''))
}

/** 画面に表示されているエディタの文字（Monaco は空白を U+00A0 で描くので、普通の空白に戻す） */
async function editorText(): Promise<string> {
  const text = await page.locator('.monaco-editor .view-lines').first().innerText()
  return text.replace(/\u00a0/g, ' ')
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'cq-e2e2-'))
  const args = [ROOT]
  if (process.getuid?.() === 0) args.unshift('--no-sandbox')
  app = await electron.launch({ args, env: { ...process.env, CODE_QUEST_USER_DATA: userData } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.getByLabel('名前（ニックネーム）').fill('テスト')
  await page.getByRole('button', { name: '学習をはじめる' }).click()
  await expect(page.getByRole('heading', { name: 'こんにちは、テストさん' })).toBeVisible()
})

test.afterAll(async () => {
  await app?.close()
  rmSync(userData, { recursive: true, force: true })
})

test('Python：実行・入力・制限時間・停止からの復帰', async () => {
  await page.getByRole('link', { name: 'コードを試す' }).click()
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true) // 割り込み（SharedArrayBuffer）に必要
  await expect(page.locator('.monaco-editor').first()).toBeVisible()

  await setEditor('name = input()\nprint(f"こんにちは、{name}さん")\nprint(7 // 2)')
  await page.getByTestId('stdin').fill('ハナコ')
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'ok', {
    timeout: 60_000
  })
  await expect(page.getByTestId('run-output')).toContainText('こんにちは、ハナコさん\n3')
  await shot('20-playground-python')

  // 実行時エラー：行番号と日本語の補足
  await setEditor('print("a")\nprint(1 / 0)')
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'runtime_error')
  await expect(page.getByTestId('run-output')).toContainText('0 で割り算')
  await expect(page.getByTestId('run-stderr')).toContainText('line 2')

  // 無限ループ：制限時間で止まり、その後も実行できる
  await setEditor('while True:\n    pass')
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'timeout', {
    timeout: 15_000
  })
  await setEditor('print("復帰しました")')
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-output')).toContainText('復帰しました', { timeout: 30_000 })

  // 停止ボタン
  await setEditor('while True:\n    pass')
  await page.getByRole('button', { name: '実行' }).click()
  await page.getByRole('button', { name: '停止' }).click()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'stopped', {
    timeout: 10_000
  })

  // Python からネットワークには出られない
  await setEditor(
    'import js\nprint(hasattr(js, "fetch"), hasattr(js, "XMLHttpRequest"), js.eval("typeof fetch + typeof WebSocket"))'
  )
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-output')).toContainText('False False undefinedundefined', {
    timeout: 30_000
  })
})

test('エディタ：日本語入力（IME）で文字が重複しない', async () => {
  await setEditor('print("")')
  // カーソルを " と " の間に移す
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  const cdp = await page.context().newCDPSession(page)
  // 実際の入力と同じく、変換の各段階がエディタに反映されてから次の操作をする
  await cdp.send('Input.imeSetComposition', {
    text: 'にほんご',
    selectionStart: 4,
    selectionEnd: 4
  })
  await expect.poll(editorText).toContain('にほんご')
  await cdp.send('Input.imeSetComposition', { text: '日本語', selectionStart: 3, selectionEnd: 3 })
  await expect.poll(editorText).toContain('日本語')
  await cdp.send('Input.insertText', { text: '日本語' })
  await expect.poll(editorText).toContain('print("日本語")')
  expect((await editorText()).match(/日本語/g)?.length).toBe(1)
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-output')).toContainText('日本語', { timeout: 30_000 })
})

test('Java：コンパイルして実行・コンパイルエラー・禁止 API', async () => {
  test.skip(!HAS_JAVA, 'JDK がありません（npm run java:prepare）')
  await page.getByRole('link', { name: 'Java', exact: true }).click()
  await setEditor('void main() {\n    IO.println("合計: " + (120 + 3));\n}')
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'ok', {
    timeout: 60_000
  })
  await expect(page.getByTestId('run-output')).toContainText('合計: 123')

  await setEditor('void main() {\n    IO.println("a")\n}')
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'compile_error', {
    timeout: 60_000
  })
  await expect(page.getByTestId('run-output')).toContainText("';'")
  await shot('21-playground-java-error')

  await setEditor('void main() throws Exception {\n    new java.io.FileReader("/etc/passwd");\n}')
  await page.getByRole('button', { name: '実行' }).click()
  await expect(page.getByTestId('run-status')).toHaveAttribute('data-status', 'blocked', {
    timeout: 60_000
  })
})

test('CSS：ライブプレビュー', async () => {
  await page.getByRole('link', { name: 'HTML / CSS' }).click()
  await page.getByRole('tab', { name: 'style.css' }).click()
  await setEditor('h1 { color: rgb(200, 0, 0); }')
  const frame = page.frameLocator('[data-testid=css-preview]')
  // プレビューの iframe は書き換えのたびに作り直されるので、読めなかったときはもう一度読む
  await expect
    .poll(() =>
      frame
        .locator('h1')
        .evaluate((e) => getComputedStyle(e).color, undefined, { timeout: 2000 })
        .catch(() => '')
    )
    .toBe('rgb(200, 0, 0)')
  // プレビューではスクリプトを動かさない
  await page.getByRole('tab', { name: 'index.html' }).click()
  await setEditor(
    '<h1 id="t">x</h1><script>document.getElementById("t").textContent = "ran"</script>'
  )
  await expect(frame.locator('h1')).toHaveText('x')
})

test('問題：選択式（不正解 → 復習 → 正解）', async () => {
  await page.getByRole('link', { name: /問題演習/ }).click()
  await expect(page.getByRole('heading', { name: '問題演習' })).toBeVisible()
  await shot('22-exercises')
  await page.getByRole('link', { name: '文字を表示する書き方' }).click()

  await page.getByText('print(こんにちは)', { exact: true }).click()
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'false')
  await expect(page.getByTestId('result-banner')).toContainText('NameError')
  await expect(page.getByTestId('explanation')).toHaveCount(0) // 1 回目では解説を出さない

  await page.getByText('print("こんにちは")', { exact: true }).click()
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'true')
  await expect(page.getByTestId('explanation')).toBeVisible()
  await shot('23-choice-correct')

  // 間違えた問題は復習に入る
  await page.getByRole('link', { name: '問題演習' }).first().click()
  await page.getByRole('tab', { name: /復習/ }).click()
  // 報酬の通知にも問題名が出るので、本文の中で探す
  await expect(page.locator('#main').getByText('文字を表示する書き方')).toBeVisible()
})

test('問題：穴埋めと並び替え', async () => {
  await page.goto(page.url().replace(/#.*$/, '#/exercises/python.l1.intro.q-print-fill'))
  await page.getByLabel('空欄 1').fill('print')
  await page.getByLabel('空欄 2').fill("'Python'") // ' でも正解
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'true')

  await page.goto(page.url().replace(/#.*$/, '#/exercises/java.l1.intro.q-main-order'))
  const want = ['void main() {', 'IO.println("1 行目");', 'IO.println("2 行目");', '}']
  // 矢印ボタンで正しい順番に並べ替える
  for (let target = 0; target < want.length; target++) {
    const items = page.getByRole('list', { name: '並べ替えるコード' }).locator('li')
    const texts = (await items.locator('code').allInnerTexts()).map((t) => t.trim())
    let from = texts.findIndex((t, i) => i >= target && t === want[target])
    while (from > target) {
      await page.getByRole('button', { name: `${from + 1} 行目を上へ` }).click()
      from--
    }
  }
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'true')
})

test('問題：Python のコード記述（採点・下書きの自動保存）', async () => {
  await page.goto(page.url().replace(/#.*$/, '#/exercises/python.l1.intro.q-calc-code'))
  await expect(page.locator('.monaco-editor').first()).toBeVisible()

  // 間違った答え：テストに落ちる
  await setEditor('print(150 * 4 + 120 * 2)\nprint(2000 - 150 * 4 + 120 * 2)')
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'false', {
    timeout: 60_000
  })
  await expect(page.getByTestId('test-results')).toContainText('1640')
  await shot('24-code-wrong')

  // 下書き：自動保存され、画面を開き直すと戻る
  await setEditor('print(150 * 4 + 120 * 2)\nprint(2000 - (150 * 4 + 120 * 2))')
  await expect(page.getByText('自動保存しました')).toBeVisible({ timeout: 5000 })
  await page.getByRole('link', { name: 'ホーム' }).click()
  await expect(page.getByRole('heading', { name: 'こんにちは、テストさん' })).toBeVisible()
  await page.goto(page.url().replace(/#.*$/, '#/exercises/python.l1.intro.q-calc-code'))
  await expect(page.getByText('前回書いたコードを読み込みました。')).toBeVisible()
  await expect.poll(editorText).toContain('2000 - (150')

  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'true', {
    timeout: 60_000
  })
  // 2 回目の採点なので、解答例も見られる
  await expect(page.getByTestId('solution')).toBeVisible()
  await shot('25-code-correct')
})

test('問題：CSS のコード記述', async () => {
  await page.goto(page.url().replace(/#.*$/, '#/exercises/css.l1.css-basics.q-color-code'))
  await expect(page.locator('.monaco-editor').first()).toBeVisible()
  await page.getByRole('tab', { name: 'style.css' }).click()
  await setEditor('h1 { color: navy; }\np { font-size: 18px; }')
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'true', {
    timeout: 30_000
  })
  await shot('26-css-correct')
})

test('問題：Java のエラー修正', async () => {
  test.skip(!HAS_JAVA, 'JDK がありません（npm run java:prepare）')
  await page.goto(page.url().replace(/#.*$/, '#/exercises/java.l1.intro.q-fix-compile'))
  await expect(page.locator('.monaco-editor').first()).toBeVisible()
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'false', {
    timeout: 60_000
  })
  await setEditor(
    'void main() {\n    IO.println("コンパイルできました");\n    IO.println(4 + 6);\n}'
  )
  await page.getByRole('button', { name: '採点する' }).click()
  await expect(page.getByTestId('result-banner')).toHaveAttribute('data-correct', 'true', {
    timeout: 60_000
  })
})

test('設定：実行環境の状態を表示する', async () => {
  await page
    .getByRole('navigation', { name: 'メインメニュー' })
    .getByRole('link', { name: '設定' })
    .click()
  await expect(page.getByTestId('java-status')).not.toContainText('確認しています', {
    timeout: 30_000
  })
  if (HAS_JAVA) await expect(page.getByTestId('java-status')).toContainText('隔離のレベル')
  await page.getByRole('link', { name: 'ホーム' }).click()
  await expect(page.getByText('正解した問題')).toBeVisible()
  await shot('27-home-exercises')
})
