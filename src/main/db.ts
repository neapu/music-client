import { app } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import { basename, join } from 'path'
import { DatabaseSync } from 'node:sqlite'
import {
  DEFAULT_SETTINGS,
  VALID_CLOSE_BEHAVIORS,
  VALID_LLM_PROVIDERS,
  VALID_PROXY_MODES,
  VALID_THEMES,
  type AppSettings,
  type CloseBehavior,
  type LlmProvider,
  type ProxyMode,
  type ThemeId
} from '../shared/settings'

let db: DatabaseSync | null = null

export function getDataDir(): string {
  return app.isPackaged ? app.getPath('userData') : join(app.getAppPath(), '.data')
}

export function getBackgroundDir(): string {
  return join(getDataDir(), 'background')
}

export function getCdCoversDir(): string {
  return join(getDataDir(), 'cd-covers')
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function ensureDirectories(): { dataDir: string; backgroundDir: string; cdCoversDir: string } {
  const dataDir = getDataDir()
  const backgroundDir = getBackgroundDir()
  const cdCoversDir = getCdCoversDir()
  mkdirSync(dataDir, { recursive: true })
  mkdirSync(backgroundDir, { recursive: true })
  mkdirSync(cdCoversDir, { recursive: true })
  return { dataDir, backgroundDir, cdCoversDir }
}

function getDb(): DatabaseSync {
  if (db) return db

  const { dataDir } = ensureDirectories()
  const dbPath = join(dataDir, 'music-client.db')
  const instance = new DatabaseSync(dbPath)

  instance.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cd_discs (
      disc_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      release_date TEXT NOT NULL DEFAULT '',
      cover_file TEXT NOT NULL DEFAULT '',
      track_count INTEGER NOT NULL,
      source TEXT NOT NULL DEFAULT 'cdtext',
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cd_tracks (
      disc_id TEXT NOT NULL,
      track_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      start_lsn INTEGER NOT NULL,
      sectors INTEGER NOT NULL,
      duration REAL NOT NULL,
      PRIMARY KEY (disc_id, track_number),
      FOREIGN KEY (disc_id) REFERENCES cd_discs(disc_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS cd_lyrics (
      disc_id TEXT NOT NULL,
      track_number INTEGER NOT NULL,
      lyrics TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (disc_id, track_number)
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
      case 'proxyMode':
        if (VALID_PROXY_MODES.has(row.value as ProxyMode)) {
          result.proxyMode = row.value as ProxyMode
        }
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
      case 'cdDrivePath':
        if (row.value) {
          result.cdDrivePath = row.value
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
    proxyMode:
      partial.proxyMode && VALID_PROXY_MODES.has(partial.proxyMode)
        ? partial.proxyMode
        : current.proxyMode,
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
    cdDrivePath:
      typeof partial.cdDrivePath === 'string' && partial.cdDrivePath.trim()
        ? partial.cdDrivePath.trim()
        : current.cdDrivePath,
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
    upsert.run('proxyMode', next.proxyMode, now)
    upsert.run('theme', next.theme, now)
    upsert.run('backgroundImage', next.backgroundImage, now)
    upsert.run('backgroundBlur', String(next.backgroundBlur), now)
    upsert.run('backgroundOpacity', String(next.backgroundOpacity), now)
    upsert.run('outputDeviceId', next.outputDeviceId, now)
    upsert.run('cdDrivePath', next.cdDrivePath, now)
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

export interface StoredCdDisc {
  discId: string
  title: string
  artist: string
  releaseDate: string
  coverFile: string
  trackCount: number
  source: 'musicbrainz' | 'cdtext' | 'manual'
  tracks: Array<{
    trackNumber: number
    title: string
    artist: string
    startLsn: number
    sectors: number
    duration: number
  }>
}

export function getCachedCdDisc(discId: string): StoredCdDisc | null {
  const instance = getDb()
  const discRow = instance
    .prepare(
      'SELECT disc_id, title, artist, release_date, cover_file, track_count, source FROM cd_discs WHERE disc_id = ?'
    )
    .get(discId) as
    | {
        disc_id: string
        title: string
        artist: string
        release_date: string
        cover_file: string
        track_count: number
        source: string
      }
    | undefined

  if (!discRow) return null

  const trackRows = instance
    .prepare(
      'SELECT track_number, title, artist, start_lsn, sectors, duration FROM cd_tracks WHERE disc_id = ? ORDER BY track_number ASC'
    )
    .all(discId) as Array<{
    track_number: number
    title: string
    artist: string
    start_lsn: number
    sectors: number
    duration: number
  }>

  const coverFile =
    discRow.cover_file && existsSync(join(getCdCoversDir(), basename(discRow.cover_file)))
      ? basename(discRow.cover_file)
      : ''

  const source =
    discRow.source === 'musicbrainz' || discRow.source === 'manual' ? discRow.source : 'cdtext'

  return {
    discId: discRow.disc_id,
    title: discRow.title,
    artist: discRow.artist,
    releaseDate: discRow.release_date,
    coverFile,
    trackCount: discRow.track_count,
    source,
    tracks: trackRows.map((row) => ({
      trackNumber: row.track_number,
      title: row.title,
      artist: row.artist,
      startLsn: row.start_lsn,
      sectors: row.sectors,
      duration: row.duration
    }))
  }
}

export function saveCachedCdDisc(disc: StoredCdDisc): void {
  const instance = getDb()
  const now = Date.now()

  const upsertDisc = instance.prepare(`
    INSERT INTO cd_discs (disc_id, title, artist, release_date, cover_file, track_count, source, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(disc_id) DO UPDATE SET
      title = excluded.title,
      artist = excluded.artist,
      release_date = excluded.release_date,
      cover_file = excluded.cover_file,
      track_count = excluded.track_count,
      source = excluded.source,
      updated_at = excluded.updated_at
  `)

  const deleteTracks = instance.prepare('DELETE FROM cd_tracks WHERE disc_id = ?')
  const insertTrack = instance.prepare(`
    INSERT INTO cd_tracks (disc_id, track_number, title, artist, start_lsn, sectors, duration)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  instance.exec('BEGIN')
  try {
    upsertDisc.run(
      disc.discId,
      disc.title,
      disc.artist,
      disc.releaseDate,
      disc.coverFile ? basename(disc.coverFile) : '',
      disc.trackCount,
      disc.source,
      now
    )
    deleteTracks.run(disc.discId)
    for (const track of disc.tracks) {
      insertTrack.run(
        disc.discId,
        track.trackNumber,
        track.title,
        track.artist,
        track.startLsn,
        track.sectors,
        track.duration
      )
    }
    instance.exec('COMMIT')
  } catch (error) {
    instance.exec('ROLLBACK')
    throw error
  }
}

export function getCdLyrics(discId: string, trackNumber: number): string | null {
  const instance = getDb()
  const row = instance
    .prepare('SELECT lyrics FROM cd_lyrics WHERE disc_id = ? AND track_number = ?')
    .get(discId, trackNumber) as { lyrics: string } | undefined
  return row ? row.lyrics : null
}

export function saveCdLyrics(discId: string, trackNumber: number, lyrics: string): void {
  const instance = getDb()
  instance
    .prepare(
      `
      INSERT INTO cd_lyrics (disc_id, track_number, lyrics, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(disc_id, track_number) DO UPDATE SET
        lyrics = excluded.lyrics,
        updated_at = excluded.updated_at
    `
    )
    .run(discId, trackNumber, lyrics, Date.now())
}

export function deleteCdLyrics(discId: string, trackNumber: number): void {
  const instance = getDb()
  instance
    .prepare('DELETE FROM cd_lyrics WHERE disc_id = ? AND track_number = ?')
    .run(discId, trackNumber)
}
