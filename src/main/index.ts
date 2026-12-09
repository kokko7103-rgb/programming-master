import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  safeStorage,
  session
} from 'electron'
import { ClaudeTutor } from './ai/claude-tutor'
import { FakeTutor } from './ai/fake-tutor'
import { AiKeyStore } from './ai/key-store'
import type { AiTutor } from './ai/tutor'
import { ContentService } from './content/content-service'
import { openDatabase, type Db } from './db/database'
import { JavaRunner } from './java/java-runner'
import { dispatchIpc } from './ipc/dispatch'
import { createHandlers } from './ipc/handlers'
import { registerAppProtocol, registerAppScheme } from './protocol'
import { hardenSession } from './security'
import { ActivityService } from './services/activity-service'
import { AiService } from './services/ai-service'
import { AiStudyService } from './services/ai-study-service'
import { AnalyticsService } from './services/analytics-service'
import { BackupService } from './services/backup-service'
import { ExerciseService } from './services/exercise-service'
import { GamificationService } from './services/gamification-service'
import { ProfileService } from './services/profile-service'
import { ProgressService } from './services/progress-service'
import { ProjectService } from './services/project-service'
import { createMainWindow, isAppUrl } from './window'
import { AI_EVENT_CHANNEL } from '@shared/ai'
import { IPC_CHANNELS } from '@shared/ipc-contract'
import type { ThemePreference } from '@shared/types'

const devServerUrl = process.env['ELECTRON_RENDERER_URL']

// E2E テストなどで学習データの保存先を切り替える
if (process.env['CODE_QUEST_USER_DATA'])
  app.setPath('userData', process.env['CODE_QUEST_USER_DATA'])

// app:// を特権付きのスキームとして登録する（ready より前に必要）
registerAppScheme()

// DB を 2 つのプロセスから同時に書き換えないよう、起動は 1 つだけ
if (!app.requestSingleInstanceLock()) app.quit()

let mainWindow: BrowserWindow | null = null
let db: Db | null = null
let java: JavaRunner | null = null

/** 同梱の Java（jlink で作った JDK と採点用ツール）の場所。無ければ null（Java は使えない表示にする） */
function javaPaths(): { javaHome: string; toolsDir: string } {
  const base = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
  return { javaHome: join(base, 'jdk'), toolsDir: join(base, 'java-tools') }
}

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
  registerAppProtocol(session.defaultSession, join(import.meta.dirname, '../renderer'))
  setupMenu()

  const contentPath = app.isPackaged
    ? join(process.resourcesPath, 'content.json')
    : join(app.getAppPath(), 'resources', 'content.json')
  const dbPath = join(app.getPath('userData'), 'code-quest.db')

  const content = await ContentService.load(contentPath)
  db = openDatabase(dbPath)
  const clock = () => new Date()
  const profiles = new ProfileService(db)
  const activity = new ActivityService(db)
  const gamification = new GamificationService(db, content, activity)
  const progress = new ProgressService(db, content, activity, clock, gamification)
  const exercises = new ExerciseService(db, content, activity, clock, gamification)
  const analytics = new AnalyticsService(db, content, activity)
  const backup = new BackupService(db)
  const projects = new ProjectService(db, content, clock, gamification)
  // 以前の学習記録に XP を付ける（一度付いたものは二重に付かない）
  for (const p of profiles.list()) gamification.backfill(p)
  java = new JavaRunner(javaPaths(), {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
  })
  const javaRunner = java

  // AI 講師。API キーは OS の暗号化機能で暗号化して、DB とは別のファイルに保存する（バックアップに入らない）
  const keyStore = new AiKeyStore(join(app.getPath('userData'), 'ai-key.bin'), safeStorage)
  // E2E テスト用の仮の AI（開発中のアプリでだけ使える）
  const tutor: AiTutor =
    process.env['CODE_QUEST_AI_FAKE'] === '1' && !app.isPackaged
      ? new FakeTutor()
      : new ClaudeTutor(() => keyStore.load())
  const ai = new AiService({
    db,
    content,
    exercises,
    projects,
    keyStore,
    tutor,
    emit: (event) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(AI_EVENT_CHANNEL, event)
      }
    }
  })
  const aiStudy = new AiStudyService({
    db,
    ai,
    content,
    exercises,
    analytics,
    runJava: (req) => javaRunner.run(req)
  })

  const handlers = createHandlers({
    content,
    profiles,
    progress,
    activity,
    ai,
    aiStudy,
    exercises,
    gamification,
    analytics,
    backup,
    projects,
    dialogs: {
      chooseSavePath: async (defaultName) => {
        const options = {
          title: '学習データを書き出す',
          defaultPath: join(app.getPath('documents'), defaultName),
          filters: [{ name: 'CODE QUEST のバックアップ', extensions: ['json'] }]
        }
        const r = mainWindow
          ? await dialog.showSaveDialog(mainWindow, options)
          : await dialog.showSaveDialog(options)
        return r.canceled || !r.filePath ? null : r.filePath
      },
      chooseOpenPath: async () => {
        const options = {
          title: '学習データを読み込む',
          properties: ['openFile' as const],
          filters: [{ name: 'CODE QUEST のバックアップ', extensions: ['json'] }]
        }
        const r = mainWindow
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options)
        return r.canceled ? null : (r.filePaths[0] ?? null)
      },
      chooseDirectory: async () => {
        const options = {
          title: 'プロジェクトを書き出すフォルダを選ぶ',
          defaultPath: app.getPath('documents'),
          properties: ['openDirectory' as const, 'createDirectory' as const]
        }
        const r = mainWindow
          ? await dialog.showOpenDialog(mainWindow, options)
          : await dialog.showOpenDialog(options)
        return r.canceled ? null : (r.filePaths[0] ?? null)
      }
    },
    java,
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
  java?.stop()
  db?.close()
  db = null
})
