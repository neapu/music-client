import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type { AppSettings } from '../shared/settings'
import type {
  CdDiscInfo,
  CdDriveInfo,
  CdMetadataCandidate,
  CdPollResult,
  SaveCdMetadataPayload
} from '../shared/cd'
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

export interface CdAPI {
  listDrives: () => Promise<CdDriveInfo[]>
  loadDisc: (options?: { drivePath?: string; forceOnlineLookup?: boolean }) => Promise<CdDiscInfo>
  pollDisc: (currentDiscId?: string, drivePath?: string) => Promise<CdPollResult>
  searchMetadata: (
    discId: string,
    trackCount: number,
    keyword?: string
  ) => Promise<CdMetadataCandidate[]>
  fetchReleaseDetail: (
    releaseId: string,
    discId: string,
    trackCount: number
  ) => Promise<CdMetadataCandidate>
  saveMetadata: (payload: SaveCdMetadataPayload) => Promise<CdDiscInfo>
  eject: (drivePath?: string) => Promise<void>
  getLyrics: (discId: string, trackNumber: number) => Promise<string | null>
  saveLyrics: (discId: string, trackNumber: number, lyrics: string) => Promise<void>
  deleteLyrics: (discId: string, trackNumber: number) => Promise<void>
}

export interface CustomAPI {
  window: WindowControlsAPI
  settings: SettingsAPI
  http: HttpAPI
  upload: UploadAPI
  lyrics: LyricsAPI
  cd: CdAPI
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
  },
  cd: {
    listDrives: () => ipcRenderer.invoke('cd:list-drives'),
    loadDisc: (options) => ipcRenderer.invoke('cd:load-disc', options),
    pollDisc: (currentDiscId, drivePath) =>
      ipcRenderer.invoke('cd:poll-disc', currentDiscId, drivePath),
    searchMetadata: (discId, trackCount, keyword) =>
      ipcRenderer.invoke('cd:search-metadata', discId, trackCount, keyword),
    fetchReleaseDetail: (releaseId, discId, trackCount) =>
      ipcRenderer.invoke('cd:fetch-release-detail', releaseId, discId, trackCount),
    saveMetadata: (payload) => ipcRenderer.invoke('cd:save-metadata', payload),
    eject: (drivePath) => ipcRenderer.invoke('cd:eject', drivePath),
    getLyrics: (discId, trackNumber) => ipcRenderer.invoke('cd:get-lyrics', discId, trackNumber),
    saveLyrics: (discId, trackNumber, lyrics) =>
      ipcRenderer.invoke('cd:save-lyrics', discId, trackNumber, lyrics),
    deleteLyrics: (discId, trackNumber) =>
      ipcRenderer.invoke('cd:delete-lyrics', discId, trackNumber)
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
