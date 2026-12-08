import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { protocol, type Session } from 'electron'

/**
 * アプリ独自のプロトコル app://bundle/ で画面のファイルを配信する。
 *
 * file:// ではなく独自プロトコルにする理由（docs/decisions/0005-python-runner.md）
 *  - COOP/COEP ヘッダを付けて cross-origin isolation を有効にし、SharedArrayBuffer を使えるようにする
 *    （Python の実行を止める割り込み・将来の対話入力に必要）
 *  - fetch で WebAssembly（Pyodide）を読み込めるようにする
 *  - ファイルごとに CSP を付け分ける（Python の Worker だけ eval を許可する）
 */
export const APP_SCHEME = 'app'
export const APP_HOST = 'bundle'
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`
export const APP_ENTRY = `${APP_ORIGIN}/index.html`

/** app.whenReady() より前に呼ぶ必要がある */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
    }
  ])
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.zip': 'application/zip',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
}

/** 画面（HTML）の CSP。index.html の meta と同じ内容 */
export const DOCUMENT_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'self'"
].join('; ')

/** Worker の CSP。Pyodide は WebAssembly と eval（Emscripten の定数）を使う */
export const WORKER_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'",
  "connect-src 'self'"
].join('; ')

export function headersFor(path: string): Record<string, string> {
  const ext = extname(path).toLowerCase()
  const headers: Record<string, string> = {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-cache'
  }
  if (ext === '.html') headers['Content-Security-Policy'] = DOCUMENT_CSP
  if (ext === '.js' || ext === '.mjs') headers['Content-Security-Policy'] = WORKER_CSP
  return headers
}

/**
 * URL をルート以下のファイルパスに変換する。ルートの外を指す場合は null。
 * （standard スキームなので .. は URL の解析時に解決されるが、念のためもう一度確かめる）
 */
export function resolveAppPath(root: string, url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== `${APP_SCHEME}:` || parsed.host !== APP_HOST) return null
  let pathname: string
  try {
    pathname = decodeURIComponent(parsed.pathname)
  } catch {
    return null
  }
  if (pathname.includes('\0')) return null
  const base = resolve(root)
  const file = resolve(base, '.' + (pathname === '/' ? '/index.html' : pathname))
  return file.startsWith(base + sep) ? file : null
}

export function registerAppProtocol(ses: Session, root: string): void {
  ses.protocol.handle(APP_SCHEME, async (request) => {
    const file = resolveAppPath(root, request.url)
    if (!file) return new Response('Forbidden', { status: 403 })
    try {
      const body = await readFile(file)
      return new Response(new Uint8Array(body), { status: 200, headers: headersFor(file) })
    } catch {
      return new Response('Not Found', { status: 404 })
    }
  })
}
