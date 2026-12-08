/**
 * 使い方: npm run assets
 * Pyodide（ブラウザで動く Python）の本体を node_modules から画面の public フォルダへコピーする。
 * 開発サーバーでも本番（app://bundle/pyodide/）でも、同じ場所から読み込めるようにするため。
 */
import { copyFile, mkdir, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'node_modules', 'pyodide')
const to = join(root, 'src', 'renderer', 'public', 'pyodide')
const FILES = ['pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']

await mkdir(to, { recursive: true })
let bytes = 0
for (const f of FILES) {
  await copyFile(join(from, f), join(to, f))
  bytes += (await stat(join(to, f))).size
}
console.log(`Pyodide をコピーしました（${(bytes / 1024 / 1024).toFixed(1)} MB）: ${to}`)
