import {
  app,
  shell,
  BrowserWindow,
  ipcMain,
  dialog,
  protocol,
  net,
  session,
  Tray,
  Menu,
  nativeImage
} from 'electron'
import { copyFileSync, existsSync, unlinkSync } from 'fs'
import { basename, extname, join } from 'path'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import {
  closeDatabase,
  deleteCdLyrics,
  getBackgroundDir,
  getCdLyrics,
  getSettings,
  initDatabase,
  saveCdLyrics,
  updateSettings
} from './db'
import {
  closeAllCdDrives,
  ejectCdDrive,
  fetchCdReleaseCandidateDetail,
  handleCdProtocol,
  listCdDrives,
  loadCdDisc,
  pollCdDisc,
  saveCdMetadata,
  searchCdMetadataCandidates
} from './cd-service'
import type { SaveCdMetadataPayload } from '../shared/cd'
import {
  parseAudioFiles,
  selectAndParseAudioFiles,
  selectCoverImage,
  uploadCoverDataUrl,
  uploadTrackToServer
} from './upload'
import { translateLyricsLines, type TranslateTrackMeta } from './translate'
import type { AppSettings, ProxyMode } from '../shared/settings'
import type { UploadTrackPayload } from '../shared/upload'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app-bg',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true
    }
  },
  {
    scheme: 'app-cd',
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true
    }
  }
])

let mainWindowRef: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false

function showMainWindow(): void {
  if (!mainWindowRef || mainWindowRef.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindowRef.isMinimized()) {
    mainWindowRef.restore()
  }
  mainWindowRef.show()
  mainWindowRef.focus()
}

function createTray(): void {
  if (tray) return
  const trayIcon = nativeImage.createFromPath(icon)
  tray = new Tray(trayIcon)
  tray.setToolTip('Music Client')

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '显示主窗口',
      click: () => {
        showMainWindow()
      }
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        isQuitting = true
        app.quit()
      }
    }
  ])

  tray.setContextMenu(contextMenu)
  tray.on('click', () => {
    showMainWindow()
  })
  tray.on('double-click', () => {
    showMainWindow()
  })
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    show: false,
    frame: false,
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindowRef = mainWindow

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
    if (is.dev) {
      mainWindow.webContents.openDevTools({ mode: 'detach' })
    }
  })

  mainWindow.on('close', (event) => {
    if (isQuitting) return
    const { closeBehavior } = getSettings()
    if (closeBehavior === 'tray') {
      event.preventDefault()
      mainWindow.hide()
      return
    }
    if (closeBehavior === 'exit') {
      isQuitting = true
      return
    }
    event.preventDefault()
    mainWindow.webContents.send('window:close-requested')
  })

  mainWindow.on('closed', () => {
    if (mainWindowRef === mainWindow) {
      mainWindowRef = null
    }
  })

  mainWindow.on('maximize', () => {
    mainWindow.webContents.send('window:maximized-changed', true)
  })

  mainWindow.on('unmaximize', () => {
    mainWindow.webContents.send('window:maximized-changed', false)
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function registerWindowIpc(): void {
  ipcMain.on('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.on('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (win.isMaximized()) {
      win.unmaximize()
    } else {
      win.maximize()
    }
  })

  ipcMain.on('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.on('window:resolve-close', (event, action: 'tray' | 'exit', remember: boolean) => {
    if (remember && action === 'tray') {
      updateSettings({ closeBehavior: 'tray' })
    }
    if (action === 'tray') {
      BrowserWindow.fromWebContents(event.sender)?.hide()
    } else {
      isQuitting = true
      app.quit()
    }
  })

  ipcMain.handle('window:is-maximized', (event) => {
    return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
  })
}

function removeBackgroundFile(filename: string): void {
  if (!filename) return
  const target = join(getBackgroundDir(), basename(filename))
  if (existsSync(target)) {
    unlinkSync(target)
  }
}

async function applyProxyMode(mode: ProxyMode): Promise<void> {
  await session.defaultSession.setProxy({
    mode: mode === 'direct' ? 'direct' : 'system'
  })
}

function registerSettingsIpc(): void {
  ipcMain.handle('settings:get', () => {
    return getSettings()
  })

  ipcMain.handle('settings:update', async (_event, partial: Partial<AppSettings>) => {
    const updated = updateSettings(partial)
    if (partial.proxyMode !== undefined) {
      await applyProxyMode(updated.proxyMode)
    }
    return updated
  })

  ipcMain.handle('settings:select-background', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const dialogOptions: Electron.OpenDialogOptions = {
      title: '选择背景图片',
      properties: ['openFile'],
      filters: [
        {
          name: '图片文件',
          extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']
        }
      ]
    }
    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions)

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    const sourcePath = result.filePaths[0]
    const ext = extname(sourcePath).toLowerCase() || '.png'
    const newFilename = `bg-${Date.now()}${ext}`
    const destPath = join(getBackgroundDir(), newFilename)

    const previous = getSettings().backgroundImage
    copyFileSync(sourcePath, destPath)

    if (previous && previous !== newFilename) {
      removeBackgroundFile(previous)
    }

    return updateSettings({ backgroundImage: newFilename })
  })

  ipcMain.handle('settings:clear-background', () => {
    const previous = getSettings().backgroundImage
    removeBackgroundFile(previous)
    return updateSettings({ backgroundImage: '' })
  })

  ipcMain.handle(
    'api:request',
    async (
      _event,
      options: { url: string; method?: string; headers?: Record<string, string>; body?: string }
    ) => {
      const response = await net.fetch(options.url, {
        method: options.method ?? 'GET',
        headers: options.headers,
        body: options.body
      })
      const text = await response.text()
      return {
        ok: response.ok,
        status: response.status,
        text
      }
    }
  )

  ipcMain.handle('upload:select-audio', (event) => {
    return selectAndParseAudioFiles(BrowserWindow.fromWebContents(event.sender))
  })

  ipcMain.handle('upload:parse-audio-paths', (_event, filePaths: string[]) => {
    return parseAudioFiles(filePaths)
  })

  ipcMain.handle('upload:select-cover', (event) => {
    return selectCoverImage(BrowserWindow.fromWebContents(event.sender))
  })

  ipcMain.handle('upload:cover', (_event, coverDataUrl: string) => {
    return uploadCoverDataUrl(coverDataUrl)
  })

  ipcMain.handle('upload:track', (_event, payload: UploadTrackPayload) => {
    return uploadTrackToServer(payload)
  })

  ipcMain.handle('lyrics:translate', (_event, lines: string[], meta?: TranslateTrackMeta) => {
    return translateLyricsLines(lines, meta)
  })

  ipcMain.handle('cd:list-drives', () => {
    return listCdDrives()
  })

  ipcMain.handle(
    'cd:load-disc',
    (_event, options?: { drivePath?: string; forceOnlineLookup?: boolean }) => {
      return loadCdDisc(options)
    }
  )

  ipcMain.handle('cd:poll-disc', (_event, currentDiscId?: string, drivePath?: string) => {
    return pollCdDisc(currentDiscId, drivePath)
  })

  ipcMain.handle(
    'cd:search-metadata',
    (_event, discId: string, trackCount: number, keyword?: string) => {
      return searchCdMetadataCandidates(discId, trackCount, keyword)
    }
  )

  ipcMain.handle(
    'cd:fetch-release-detail',
    (_event, releaseId: string, discId: string, trackCount: number) => {
      return fetchCdReleaseCandidateDetail(releaseId, discId, trackCount)
    }
  )

  ipcMain.handle('cd:save-metadata', (_event, payload: SaveCdMetadataPayload) => {
    return saveCdMetadata(payload)
  })

  ipcMain.handle('cd:eject', (_event, drivePath?: string) => {
    return ejectCdDrive(drivePath)
  })

  ipcMain.handle('cd:get-lyrics', (_event, discId: string, trackNumber: number) => {
    return getCdLyrics(discId, trackNumber)
  })

  ipcMain.handle(
    'cd:save-lyrics',
    (_event, discId: string, trackNumber: number, lyrics: string) => {
      saveCdLyrics(discId, trackNumber, lyrics)
    }
  )

  ipcMain.handle('cd:delete-lyrics', (_event, discId: string, trackNumber: number) => {
    deleteCdLyrics(discId, trackNumber)
  })
}

function registerBackgroundProtocol(): void {
  protocol.handle('app-bg', (request) => {
    const url = new URL(request.url)
    const filename = basename(decodeURIComponent(url.pathname))
    if (!filename) {
      return new Response('Not Found', { status: 404 })
    }

    const filePath = join(getBackgroundDir(), filename)
    if (!existsSync(filePath)) {
      return new Response('Not Found', { status: 404 })
    }

    return net.fetch(pathToFileURL(filePath).toString())
  })
}

function registerMediaPermissions(): void {
  const allowedPermissions = new Set(['media', 'speaker-selection'])
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return allowedPermissions.has(permission)
  })
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowedPermissions.has(permission))
  })
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.electron')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  initDatabase()
  await applyProxyMode(getSettings().proxyMode)
  registerMediaPermissions()
  registerBackgroundProtocol()
  protocol.handle('app-cd', (request) => handleCdProtocol(request))
  registerWindowIpc()
  registerSettingsIpc()
  createTray()
  createWindow()

  app.on('activate', function () {
    showMainWindow()
  })
})

app.on('before-quit', () => {
  isQuitting = true
})

app.on('will-quit', () => {
  void closeAllCdDrives()
  tray?.destroy()
  tray = null
  closeDatabase()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
