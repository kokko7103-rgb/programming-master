import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import { hardenWebContents } from './security'

export interface WindowOptions {
  devServerUrl: string | undefined
  backgroundColor: string
}

export function rendererEntry(devServerUrl: string | undefined): string {
  return devServerUrl ?? `file://${join(import.meta.dirname, '../renderer/index.html')}`
}

export function isAppUrl(url: string, devServerUrl: string | undefined): boolean {
  if (devServerUrl) return url.startsWith(new URL(devServerUrl).origin)
  return url.startsWith('file://') && url.split('#')[0]!.endsWith('/renderer/index.html')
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
  if (devServerUrl) void win.loadURL(devServerUrl)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  return win
}
