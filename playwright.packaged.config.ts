import { defineConfig } from '@playwright/test'

/** パッケージ版（インストーラに入れるアプリ）の確認。tests/packaged/packaged.spec.ts を参照 */
export default defineConfig({
  testDir: 'tests/packaged',
  timeout: 180_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'off' }
})
