import { app } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import { basename, join } from 'path'
import { DatabaseSync } from 'node:sqlite'
import {
  DEFAULT_SETTINGS,
  VALID_CLOSE_BEHAVIORS,
  VALID_LLM_PROVIDERS,
  VALID_THEMES,
  type AppSettings,
  type CloseBehavior,
  type LlmProvider,
  type ThemeId
} from '../shared/settings'

let db: DatabaseSync | null = null

export function getDataDir(): string {
  return app.isPackaged ? app.getPath('userData') : join(app.getAppPath(), '.data')
}

export function getBackgroundDir(): string {
  return join(getDataDir(), 'background')
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function ensureDirectories(): { dataDir: string; backgroundDir: string } {
  const dataDir = getDataDir()
  const backgroundDir = getBackgroundDir()
  mkdirSync(dataDir, { recursive: true })
  mkdirSync(backgroundDir, { recursive: true })
  return { dataDir, backgroundDir }
}

function getDb(): DatabaseSync {
  if (db) return db

  const { dataDir } = ensureDirectories()
  const dbPath = join(dataDir, 'music-client.db')
  const instance = new DatabaseSync(dbPath)

  instance.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `)

  db = instance
  return instance
}

export function initDatabase(): void {
  getDb()
}

export function closeDatabase(): void {
  if (db) {
    db.close()
    db = null
  }
}

export function getSettings(): AppSettings {
  const instance = getDb()
  const rows = instance.prepare('SELECT key, value FROM settings').all() as Array<{
    key: string
    value: string
  }>

  const result: AppSettings = { ...DEFAULT_SETTINGS }

  for (const row of rows) {
    switch (row.key) {
      case 'serverUrl':
        result.serverUrl = row.value
        break
      case 'theme':
        if (VALID_THEMES.has(row.value as ThemeId)) {
          result.theme = row.value as ThemeId
        }
        break
      case 'backgroundImage': {
        const filename = basename(row.value)
        if (filename && existsSync(join(getBackgroundDir(), filename))) {
          result.backgroundImage = filename
        }
        break
      }
      case 'backgroundBlur': {
        const parsed = Number(row.value)
        if (Number.isFinite(parsed)) {
          result.backgroundBlur = clamp(Math.round(parsed), 0, 40)
        }
        break
      }
      case 'backgroundOpacity': {
        const parsed = Number(row.value)
        if (Number.isFinite(parsed)) {
          result.backgroundOpacity = clamp(Math.round(parsed), 0, 100)
        }
        break
      }
      case 'outputDeviceId':
        if (row.value) {
          result.outputDeviceId = row.value
        }
        break
      case 'closeBehavior':
        if (VALID_CLOSE_BEHAVIORS.has(row.value as CloseBehavior)) {
          result.closeBehavior = row.value as CloseBehavior
        }
        break
      case 'llmProvider':
        if (VALID_LLM_PROVIDERS.has(row.value as LlmProvider)) {
          result.llmProvider = row.value as LlmProvider
        }
        break
      case 'llmBaseUrl':
        result.llmBaseUrl = row.value
        break
      case 'llmApiKey':
        result.llmApiKey = row.value
        break
      case 'llmModel':
        result.llmModel = row.value
        break
    }
  }

  return result
}

export function updateSettings(partial: Partial<AppSettings>): AppSettings {
  const instance = getDb()
  const current = getSettings()

  const next: AppSettings = {
    serverUrl: typeof partial.serverUrl === 'string' ? partial.serverUrl.trim() : current.serverUrl,
    theme: partial.theme && VALID_THEMES.has(partial.theme) ? partial.theme : current.theme,
    backgroundImage:
      typeof partial.backgroundImage === 'string'
        ? basename(partial.backgroundImage)
        : current.backgroundImage,
    backgroundBlur:
      typeof partial.backgroundBlur === 'number' && Number.isFinite(partial.backgroundBlur)
        ? clamp(Math.round(partial.backgroundBlur), 0, 40)
        : current.backgroundBlur,
    backgroundOpacity:
      typeof partial.backgroundOpacity === 'number' && Number.isFinite(partial.backgroundOpacity)
        ? clamp(Math.round(partial.backgroundOpacity), 0, 100)
        : current.backgroundOpacity,
    outputDeviceId:
      typeof partial.outputDeviceId === 'string' && partial.outputDeviceId.trim()
        ? partial.outputDeviceId.trim()
        : current.outputDeviceId,
    closeBehavior:
      partial.closeBehavior && VALID_CLOSE_BEHAVIORS.has(partial.closeBehavior)
        ? partial.closeBehavior
        : current.closeBehavior,
    llmProvider:
      partial.llmProvider && VALID_LLM_PROVIDERS.has(partial.llmProvider)
        ? partial.llmProvider
        : current.llmProvider,
    llmBaseUrl:
      typeof partial.llmBaseUrl === 'string' ? partial.llmBaseUrl.trim() : current.llmBaseUrl,
    llmApiKey: typeof partial.llmApiKey === 'string' ? partial.llmApiKey.trim() : current.llmApiKey,
    llmModel: typeof partial.llmModel === 'string' ? partial.llmModel.trim() : current.llmModel
  }

  const upsert = instance.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `)

  const now = Date.now()
  instance.exec('BEGIN')
  try {
    upsert.run('serverUrl', next.serverUrl, now)
    upsert.run('theme', next.theme, now)
    upsert.run('backgroundImage', next.backgroundImage, now)
    upsert.run('backgroundBlur', String(next.backgroundBlur), now)
    upsert.run('backgroundOpacity', String(next.backgroundOpacity), now)
    upsert.run('outputDeviceId', next.outputDeviceId, now)
    upsert.run('closeBehavior', next.closeBehavior, now)
    upsert.run('llmProvider', next.llmProvider, now)
    upsert.run('llmBaseUrl', next.llmBaseUrl, now)
    upsert.run('llmApiKey', next.llmApiKey, now)
    upsert.run('llmModel', next.llmModel, now)
    instance.exec('COMMIT')
  } catch (error) {
    instance.exec('ROLLBACK')
    throw error
  }

  return next
}
