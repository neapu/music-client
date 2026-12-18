import { DEFAULT_SETTINGS } from '../../../shared/settings'
import { useSettings } from '../composables/useSettings'
import type { Playlist, PlaylistDetail, Track, TrackPatch } from './types'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function getApiBaseUrl(): string {
  const { settings } = useSettings()
  const raw = settings.value.serverUrl.trim() || DEFAULT_SETTINGS.serverUrl
  return raw.replace(/\/+$/, '')
}

export function getCoverUrl(coverHash: string): string {
  return `${getApiBaseUrl()}/api/v1/covers/${encodeURIComponent(coverHash)}`
}

export function getStreamUrl(hash: string): string {
  return `${getApiBaseUrl()}/api/v1/tracks/${encodeURIComponent(hash)}/stream`
}

async function requestJson<T>(
  path: string,
  options?: { method?: string; headers?: Record<string, string>; body?: string }
): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`
  const response = await window.api.http.request({
    url,
    method: options?.method,
    headers: options?.headers,
    body: options?.body
  })

  if (!response.ok) {
    let message = `请求失败 (${response.status})`
    try {
      const data = JSON.parse(response.text) as { error?: string }
      if (data?.error) {
        message = data.error
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(response.status, message)
  }

  if (!response.text) {
    return undefined as T
  }

  return JSON.parse(response.text) as T
}

export async function fetchTracks(): Promise<Track[]> {
  return requestJson<Track[]>('/api/v1/tracks')
}

export async function updateTrack(hash: string, patch: TrackPatch): Promise<Track> {
  return requestJson<Track>(`/api/v1/tracks/${encodeURIComponent(hash)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  })
}

export async function deleteTrack(hash: string): Promise<void> {
  await requestJson<void>(`/api/v1/tracks/${encodeURIComponent(hash)}`, {
    method: 'DELETE'
  })
}

export async function fetchPlaylists(): Promise<Playlist[]> {
  return requestJson<Playlist[]>('/api/v1/playlists')
}

export async function fetchPlaylistDetail(id: number): Promise<PlaylistDetail> {
  return requestJson<PlaylistDetail>(`/api/v1/playlists/${id}`)
}

export async function createPlaylist(name: string): Promise<Playlist> {
  return requestJson<Playlist>('/api/v1/playlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  })
}

export async function renamePlaylist(id: number, name: string): Promise<Playlist> {
  return requestJson<Playlist>(`/api/v1/playlists/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  })
}

export async function deletePlaylist(id: number): Promise<void> {
  await requestJson<void>(`/api/v1/playlists/${id}`, {
    method: 'DELETE'
  })
}

export async function addTrackToPlaylist(
  playlistId: number,
  hash: string
): Promise<PlaylistDetail> {
  return requestJson<PlaylistDetail>(`/api/v1/playlists/${playlistId}/tracks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hash })
  })
}

export async function removeTrackFromPlaylist(playlistId: number, hash: string): Promise<void> {
  await requestJson<void>(`/api/v1/playlists/${playlistId}/tracks/${encodeURIComponent(hash)}`, {
    method: 'DELETE'
  })
}

export async function reorderPlaylistTracks(
  playlistId: number,
  hashes: string[]
): Promise<PlaylistDetail> {
  return requestJson<PlaylistDetail>(`/api/v1/playlists/${playlistId}/tracks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hashes })
  })
}

export async function fetchTrackLyrics(hash: string): Promise<string | null> {
  const url = `${getApiBaseUrl()}/api/v1/tracks/${encodeURIComponent(hash)}/lyrics`
  const response = await window.api.http.request({ url, method: 'GET' })

  if (response.status === 404) {
    return null
  }
  if (!response.ok) {
    let message = `获取歌词失败 (${response.status})`
    try {
      const data = JSON.parse(response.text) as { error?: string }
      if (data?.error) message = data.error
    } catch {
      // ignore
    }
    throw new ApiError(response.status, message)
  }

  return response.text
}

export async function saveTrackLyrics(hash: string, lyrics: string): Promise<void> {
  const url = `${getApiBaseUrl()}/api/v1/tracks/${encodeURIComponent(hash)}/lyrics`
  const response = await window.api.http.request({
    url,
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: lyrics
  })

  if (!response.ok) {
    let message = `保存歌词失败 (${response.status})`
    try {
      const data = JSON.parse(response.text) as { error?: string }
      if (data?.error) message = data.error
    } catch {
      // ignore
    }
    throw new ApiError(response.status, message)
  }
}

export async function deleteTrackLyrics(hash: string): Promise<void> {
  await requestJson<void>(`/api/v1/tracks/${encodeURIComponent(hash)}/lyrics`, {
    method: 'DELETE'
  })
}

export interface OnlineLyricsResult {
  id: number
  trackName: string
  artistName: string
  albumName: string
  duration: number
  instrumental: boolean
  plainLyrics: string | null
  syncedLyrics: string | null
}

export async function searchOnlineLyrics(query: string): Promise<OnlineLyricsResult[]> {
  const trimmed = query.trim()
  if (!trimmed) return []

  const params = new URLSearchParams({ q: trimmed })
  const url = `https://lrclib.net/api/search?${params.toString()}`
  const response = await window.api.http.request({
    url,
    method: 'GET',
    headers: {
      'User-Agent': 'music-client/1.0.0'
    }
  })

  if (!response.ok) {
    throw new ApiError(response.status, `在线搜索歌词失败 (${response.status})`)
  }

  const parsed = JSON.parse(response.text) as OnlineLyricsResult[]
  return parsed.filter((item) => Boolean(item.syncedLyrics || item.plainLyrics))
}
