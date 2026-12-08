import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import { APP_ENTRY } from './protocol'
import { hardenWebContents } from './security'

export interface WindowOptions {
  devServerUrl: string | undefined
  backgroundColor: string
}

export function rendererEntry(devServerUrl: string | undefined): string {
  return devServerUrl ?? APP_ENTRY
}

/** アプリ自身の画面（index.html）の URL か。iframe（about:srcdoc）や Worker は含まない */
export function isAppUrl(url: string, devServerUrl: string | undefined): boolean {
  const withoutHash = url.split('#')[0]!
  if (devServerUrl) {
    const origin = new URL(devServerUrl).origin
    return withoutHash === origin || withoutHash.startsWith(origin + '/')
  }
  return withoutHash === APP_ENTRY
}

export function createMainWindow({ devServerUrl, backgroundColor }: WindowOptions): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: 'CODE QUEST',
    backgroundColor,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false
    }
  })
  hardenWebContents(win.webContents, (url) => isAppUrl(url, devServerUrl))
  win.once('ready-to-show', () => win.show())
  void win.loadURL(rendererEntry(devServerUrl))
  return win
}
