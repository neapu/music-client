import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type { AppSettings } from '../shared/settings'
import type {
  ParsedAudioFile,
  SelectedCoverImage,
  UploadTrackPayload,
  UploadTrackResult
} from '../shared/upload'

export interface WindowControlsAPI {
  minimize: () => void
  toggleMaximize: () => void
  close: () => void
  isMaximized: () => Promise<boolean>
  onMaximizedChange: (callback: (maximized: boolean) => void) => () => void
  onCloseRequested: (callback: () => void) => () => void
  resolveClose: (action: 'tray' | 'exit', remember: boolean) => void
}

export interface SettingsAPI {
  get: () => Promise<AppSettings>
  update: (partial: Partial<AppSettings>) => Promise<AppSettings>
  selectBackground: () => Promise<AppSettings | null>
  clearBackground: () => Promise<AppSettings>
}

export interface HttpRequestOptions {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: string
}

export interface HttpResponse {
  ok: boolean
  status: number
  text: string
}

export interface HttpAPI {
  request: (options: HttpRequestOptions) => Promise<HttpResponse>
}

export interface UploadAPI {
  selectAudio: () => Promise<ParsedAudioFile[]>
  parseAudioPaths: (filePaths: string[]) => Promise<ParsedAudioFile[]>
  getPathForFile: (file: File) => string
  selectCover: () => Promise<SelectedCoverImage | null>
  uploadCover: (coverDataUrl: string) => Promise<string>
  uploadTrack: (payload: UploadTrackPayload) => Promise<UploadTrackResult>
}

export interface LyricsAPI {
  translate: (lines: string[], meta?: { title?: string; artist?: string }) => Promise<string[]>
}

export interface CustomAPI {
  window: WindowControlsAPI
  settings: SettingsAPI
  http: HttpAPI
  upload: UploadAPI
  lyrics: LyricsAPI
}

const api: CustomAPI = {
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    onMaximizedChange: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, maximized: boolean): void => {
        callback(maximized)
      }
      ipcRenderer.on('window:maximized-changed', listener)
      return () => {
        ipcRenderer.removeListener('window:maximized-changed', listener)
      }
    },
    onCloseRequested: (callback) => {
      const listener = (): void => {
        callback()
      }
      ipcRenderer.on('window:close-requested', listener)
      return () => {
        ipcRenderer.removeListener('window:close-requested', listener)
      }
    },
    resolveClose: (action, remember) => ipcRenderer.send('window:resolve-close', action, remember)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (partial) => ipcRenderer.invoke('settings:update', partial),
    selectBackground: () => ipcRenderer.invoke('settings:select-background'),
    clearBackground: () => ipcRenderer.invoke('settings:clear-background')
  },
  http: {
    request: (options) => ipcRenderer.invoke('api:request', options)
  },
  upload: {
    selectAudio: () => ipcRenderer.invoke('upload:select-audio'),
    parseAudioPaths: (filePaths) => ipcRenderer.invoke('upload:parse-audio-paths', filePaths),
    getPathForFile: (file) => webUtils.getPathForFile(file),
    selectCover: () => ipcRenderer.invoke('upload:select-cover'),
    uploadCover: (coverDataUrl) => ipcRenderer.invoke('upload:cover', coverDataUrl),
    uploadTrack: (payload) => ipcRenderer.invoke('upload:track', payload)
  },
  lyrics: {
    translate: (lines, meta) => ipcRenderer.invoke('lyrics:translate', lines, meta)
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
