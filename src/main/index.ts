import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session } from 'electron'
import { ContentService } from './content/content-service'
import { openDatabase, type Db } from './db/database'
import { dispatchIpc } from './ipc/dispatch'
import { createHandlers } from './ipc/handlers'
import { hardenSession } from './security'
import { ActivityService } from './services/activity-service'
import { ProfileService } from './services/profile-service'
import { ProgressService } from './services/progress-service'
import { createMainWindow, isAppUrl } from './window'
import { IPC_CHANNELS } from '@shared/ipc-contract'
import type { ThemePreference } from '@shared/types'

const devServerUrl = process.env['ELECTRON_RENDERER_URL']

// E2E テストなどで学習データの保存先を切り替える
if (process.env['CODE_QUEST_USER_DATA'])
  app.setPath('userData', process.env['CODE_QUEST_USER_DATA'])

// DB を 2 つのプロセスから同時に書き換えないよう、起動は 1 つだけ
if (!app.requestSingleInstanceLock()) app.quit()

let mainWindow: BrowserWindow | null = null
let db: Db | null = null

function applyTheme(theme: ThemePreference): void {
  nativeTheme.themeSource = theme
}

function backgroundFor(theme: ThemePreference): string {
  const dark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors)
  return dark ? '#16161e' : '#f5f6fa'
}

function setupMenu(): void {
  if (process.platform === 'darwin') {
    // macOS ではコピー・貼り付けなどのショートカットに Edit メニューが必要
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'appMenu' },
        { role: 'editMenu' },
        ...(devServerUrl ? [{ role: 'viewMenu' as const }] : []),
        { role: 'windowMenu' }
      ])
    )
  } else if (!devServerUrl) {
    Menu.setApplicationMenu(null)
  }
}

async function start(): Promise<void> {
  hardenSession(session.defaultSession, devServerUrl)
  setupMenu()

  const contentPath = app.isPackaged
    ? join(process.resourcesPath, 'content.json')
    : join(app.getAppPath(), 'resources', 'content.json')
  const dbPath = join(app.getPath('userData'), 'code-quest.db')

  const content = await ContentService.load(contentPath)
  db = openDatabase(dbPath)
  const profiles = new ProfileService(db)
  const activity = new ActivityService(db)
  const progress = new ProgressService(db, content, activity)

  const handlers = createHandlers({
    content,
    profiles,
    progress,
    activity,
    appInfo: () => ({
      version: app.getVersion(),
      contentVersion: content.version,
      dataPath: dbPath,
      isPackaged: app.isPackaged
    }),
    onProfileChanged: (p) => applyTheme(p.settings.theme)
  })

  for (const channel of IPC_CHANNELS) {
    ipcMain.handle(channel, (event, payload: unknown) => {
      // アプリ自身の画面以外からの呼び出しは受け付けない
      const senderUrl = event.senderFrame?.url ?? ''
      if (!isAppUrl(senderUrl, devServerUrl)) {
        return {
          ok: false,
          error: { code: 'FORBIDDEN', message: '許可されていない呼び出しです。' }
        }
      }
      return dispatchIpc(handlers, channel, payload)
    })
  }

  const theme = profiles.getActive()?.settings.theme ?? 'dark'
  applyTheme(theme)
  mainWindow = createMainWindow({ devServerUrl, backgroundColor: backgroundFor(theme) })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app
  .whenReady()
  .then(start)
  .catch((e: unknown) => {
    console.error(e)
    dialog.showErrorBox(
      'CODE QUEST を起動できませんでした',
      e instanceof Error ? e.message : String(e)
    )
    app.quit()
  })

app.on('window-all-closed', () => {
  // macOS でも学習アプリはウィンドウを閉じたら終了する（DB を確実に閉じるため）
  app.quit()
})

app.on('will-quit', () => {
  db?.close()
  db = null
})
