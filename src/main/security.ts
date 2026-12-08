import { shell, type Session, type WebContents } from 'electron'
import { APP_ORIGIN } from './protocol'

/**
 * セッション全体のセキュリティ設定（docs/design.md §7-11）。
 * - アプリ自身のファイル（app://bundle/）以外への通信を遮断（オフライン前提。将来の AI API は許可リストで例外にする）
 * - カメラ・通知などの権限要求はすべて拒否
 */
export function hardenSession(ses: Session, devServerUrl: string | undefined): void {
  const devOrigin = devServerUrl ? new URL(devServerUrl).origin : null
  const devWs = devOrigin ? devOrigin.replace(/^http/, 'ws') : null

  ses.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url
    const allowed =
      url.startsWith(APP_ORIGIN + '/') ||
      url.startsWith('devtools://') ||
      url.startsWith('data:') ||
      url.startsWith('blob:') ||
      (devOrigin !== null && url.startsWith(devOrigin)) ||
      (devWs !== null && url.startsWith(devWs))
    if (!allowed) console.warn(`[security] 外部への通信を遮断しました: ${url}`)
    callback({ cancel: !allowed })
  })

  // コードの「コピー」ボタン用に、クリップボードへの書き込みだけを許可する（読み取りは不可）
  const allowed = (permission: string) => permission === 'clipboard-sanitized-write'
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allowed(permission)))
  ses.setPermissionCheckHandler((_wc, permission) => allowed(permission))
}

/** ウィンドウ内での遷移・新規ウィンドウを制限する。https のリンクは OS のブラウザで開く */
export function hardenWebContents(contents: WebContents, isAppUrl: (url: string) => boolean): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => event.preventDefault())
}
