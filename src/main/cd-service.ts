import { app, net } from 'electron'
import { createHash } from 'crypto'
import { existsSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { basename, join } from 'path'
import { pathToFileURL } from 'url'
import type {
  CdDiscInfo,
  CdDriveInfo,
  CdDriveState,
  CdMetadataCandidate,
  CdMetadataCandidateTrack,
  CdPollResult,
  CdToc,
  CdTrackInfo,
  SaveCdMetadataPayload
} from '../shared/cd'
import {
  getCachedCdDisc,
  getCdCoversDir,
  getSettings,
  saveCachedCdDisc,
  type StoredCdDisc
} from './db'

const SECTOR_SIZE = 2352
const WAV_HEADER_SIZE = 44
const READ_BATCH_SECTORS = 25
const MUSICBRAINZ_MIN_INTERVAL_MS = 1200
const MUSICBRAINZ_MAX_RETRIES = 2
const MUSICBRAINZ_USER_AGENT = 'MusicClient/1.0.0 ( https://github.com/neapu/music-client )'

interface NativeCdioAddon {
  listDrives: () => Promise<CdDriveInfo[]>
  checkDriveState: (drivePath?: string) => Promise<CdDriveState>
  readToc: (drivePath?: string) => Promise<CdToc>
  readAudioSectors: (drivePath: string, startLsn: number, count: number) => Promise<Buffer>
  ejectDrive: (drivePath?: string) => Promise<void>
  closeDrive: (drivePath?: string) => Promise<void>
}

let cachedAddon: NativeCdioAddon | null = null
let mbQueue: Promise<void> = Promise.resolve()
let lastMbRequestAt = 0

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseRetryAfterMs(headerValue: string | null, fallbackMs: number): number {
  if (!headerValue) return fallbackMs
  const seconds = Number(headerValue)
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(Math.max(Math.ceil(seconds * 1000), MUSICBRAINZ_MIN_INTERVAL_MS), 5000)
  }
  return fallbackMs
}

async function formatMusicBrainzError(prefix: string, response: Response): Promise<string> {
  let detail = ''
  try {
    const raw = (await response.text()).trim()
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { error?: string; help?: string }
        detail = parsed.error?.trim() || raw.slice(0, 200)
      } catch {
        detail = raw.slice(0, 200)
      }
    }
  } catch {
    // ignore body read error
  }
  return detail ? `${prefix} (${response.status}): ${detail}` : `${prefix} (${response.status})`
}

async function fetchMusicBrainzThrottled(url: string): Promise<Response> {
  let releaseGate!: () => void
  const prev = mbQueue
  mbQueue = new Promise<void>((resolve) => {
    releaseGate = resolve
  })

  await prev
  try {
    let lastResponse!: Response
    for (let attempt = 0; attempt <= MUSICBRAINZ_MAX_RETRIES; attempt += 1) {
      const elapsed = Date.now() - lastMbRequestAt
      if (elapsed < MUSICBRAINZ_MIN_INTERVAL_MS) {
        await delay(MUSICBRAINZ_MIN_INTERVAL_MS - elapsed)
      }

      const response = await net.fetch(url, {
        headers: {
          'User-Agent': MUSICBRAINZ_USER_AGENT,
          Accept: 'application/json'
        }
      })
      lastMbRequestAt = Date.now()
      lastResponse = response

      if (response.status !== 503 || attempt === MUSICBRAINZ_MAX_RETRIES) {
        if (!response.ok && response.status !== 404) {
          console.warn(
            `[MusicBrainz] GET ${url} -> ${response.status} (attempt ${attempt + 1}/${MUSICBRAINZ_MAX_RETRIES + 1})`
          )
        }
        return response
      }

      const waitMs = parseRetryAfterMs(response.headers.get('retry-after'), 1500 * (attempt + 1))
      console.warn(
        `[MusicBrainz] 503 Service Unavailable for ${url}, retrying in ${waitMs}ms (attempt ${attempt + 1}/${MUSICBRAINZ_MAX_RETRIES + 1})`
      )
      await delay(waitMs)
    }

    return lastResponse
  } finally {
    releaseGate()
  }
}

function resolveAddonPath(): string | null {
  const candidates = [
    join(app.getAppPath(), 'resources', 'cdio_addon.node'),
    join(process.resourcesPath ?? '', 'app.asar.unpacked', 'resources', 'cdio_addon.node'),
    join(app.getAppPath(), 'native', 'cdio', 'build', 'Release', 'cdio_addon.node')
  ]

  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      return candidate
    }
  }
  return null
}

function getAddon(): NativeCdioAddon {
  if (cachedAddon) return cachedAddon

  const addonPath = resolveAddonPath()
  if (!addonPath) {
    throw new Error('原生 CD 模块未编译，请先运行 npm run build:native')
  }

  const nodeRequire = createRequire(import.meta.url)
  cachedAddon = nodeRequire(addonPath) as NativeCdioAddon
  return cachedAddon
}

export function computeMusicBrainzDiscId(toc: {
  firstTrack: number
  lastTrack: number
  leadoutLba: number
  tracks: Array<{ trackNumber: number; startLba: number }>
}): string {
  const hex2 = (n: number): string => n.toString(16).toUpperCase().padStart(2, '0')
  const hex8 = (n: number): string => (n >>> 0).toString(16).toUpperCase().padStart(8, '0')

  const offsetsByTrack = new Map<number, number>()
  for (const t of toc.tracks) {
    offsetsByTrack.set(t.trackNumber, t.startLba)
  }

  const parts: string[] = [hex2(toc.firstTrack), hex2(toc.lastTrack), hex8(toc.leadoutLba)]
  for (let i = 1; i <= 99; i += 1) {
    parts.push(hex8(offsetsByTrack.get(i) ?? 0))
  }

  const sha1 = createHash('sha1').update(parts.join(''), 'ascii').digest('base64')
  return sha1.replace(/\+/g, '.').replace(/\//g, '_').replace(/=/g, '-')
}

function buildCdStreamUrl(drivePath: string, startLsn: number, sectors: number): string {
  const params = new URLSearchParams({ drive: drivePath })
  return `app-cd://stream/${startLsn}/${sectors}.wav?${params.toString()}`
}

function buildCdCoverUrl(coverFile: string): string {
  if (!coverFile) return ''
  return `app-cd://cover/${encodeURIComponent(basename(coverFile))}`
}

function buildWavHeader(dataSize: number): Buffer {
  const header = Buffer.alloc(WAV_HEADER_SIZE)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + dataSize, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(2, 22)
  header.writeUInt32LE(44100, 24)
  header.writeUInt32LE(44100 * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(dataSize, 40)
  return header
}

function toCdDiscInfo(stored: StoredCdDisc, drivePath: string): CdDiscInfo {
  const tracks: CdTrackInfo[] = stored.tracks.map((t) => ({
    discId: stored.discId,
    trackNumber: t.trackNumber,
    title: t.title,
    artist: t.artist,
    startLsn: t.startLsn,
    sectors: t.sectors,
    duration: t.duration,
    streamUrl: buildCdStreamUrl(drivePath, t.startLsn, t.sectors)
  }))

  return {
    discId: stored.discId,
    drivePath,
    title: stored.title,
    artist: stored.artist,
    releaseDate: stored.releaseDate,
    coverUrl: buildCdCoverUrl(stored.coverFile),
    trackCount: stored.trackCount,
    source: stored.source,
    tracks
  }
}

function formatArtistCredit(
  credits?: Array<{ name?: string; joinphrase?: string; artist?: { name?: string } }>
): string {
  if (!credits || credits.length === 0) return ''
  return credits
    .map((c) => `${c.name ?? c.artist?.name ?? ''}${c.joinphrase ?? ''}`)
    .join('')
    .trim()
}

interface MusicBrainzRelease {
  id: string
  title?: string
  date?: string
  country?: string
  'track-count'?: number
  'artist-credit'?: Array<{ name?: string; joinphrase?: string; artist?: { name?: string } }>
  media?: Array<{
    'track-count'?: number
    discs?: Array<{ id?: string }>
    tracks?: Array<{
      position?: number
      number?: string
      title?: string
      recording?: {
        title?: string
        'artist-credit'?: Array<{ name?: string; joinphrase?: string; artist?: { name?: string } }>
      }
      'artist-credit'?: Array<{ name?: string; joinphrase?: string; artist?: { name?: string } }>
    }>
  }>
}

function extractReleaseCandidate(
  release: MusicBrainzRelease,
  discId: string,
  expectedTrackCount: number
): CdMetadataCandidate {
  const albumTitle = release.title?.trim() || 'Audio CD'
  const albumArtist = formatArtistCredit(release['artist-credit']) || ''
  const releaseDate = release.date?.trim() || ''
  const country = release.country?.trim() || ''

  const medium =
    release.media?.find((m) => m.discs?.some((d) => d.id === discId)) ??
    release.media?.find((m) => m.tracks?.length === expectedTrackCount) ??
    release.media?.find((m) => m['track-count'] === expectedTrackCount) ??
    release.media?.[0]

  const mbTracks = medium?.tracks ?? []
  const tracks: CdMetadataCandidateTrack[] = mbTracks.map((t, idx) => ({
    trackNumber: t.position ?? idx + 1,
    title:
      t.title?.trim() || t.recording?.title?.trim() || `Track ${String(idx + 1).padStart(2, '0')}`,
    artist:
      formatArtistCredit(t['artist-credit']) ||
      formatArtistCredit(t.recording?.['artist-credit']) ||
      albumArtist
  }))

  const trackCount =
    tracks.length > 0
      ? tracks.length
      : (medium?.['track-count'] ?? release['track-count'] ?? expectedTrackCount)

  return {
    releaseId: release.id,
    title: albumTitle,
    artist: albumArtist,
    releaseDate,
    country,
    trackCount,
    coverPreviewUrl: release.id
      ? `https://coverartarchive.org/release/${release.id}/front-250`
      : '',
    tracks
  }
}

async function downloadCoverForRelease(releaseId: string, discId: string): Promise<string> {
  try {
    const res = await net.fetch(`https://coverartarchive.org/release/${releaseId}/front-500`, {
      headers: {
        'User-Agent': MUSICBRAINZ_USER_AGENT
      }
    })
    if (!res.ok) return ''
    const contentType = res.headers.get('content-type') ?? 'image/jpeg'
    const ext = contentType.includes('png') ? '.png' : '.jpg'
    const safeName = `${discId.replace(/[^a-zA-Z0-9._-]/g, '_')}${ext}`
    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.length === 0) return ''
    writeFileSync(join(getCdCoversDir(), safeName), buffer)
    return safeName
  } catch {
    return ''
  }
}

async function fetchMusicBrainzDisc(discId: string, toc: CdToc): Promise<StoredCdDisc | null> {
  try {
    const url = `https://musicbrainz.org/ws/2/discid/${encodeURIComponent(discId)}?inc=recordings+artists+release-groups&fmt=json`
    const response = await fetchMusicBrainzThrottled(url)
    if (!response.ok) return null

    const data = (await response.json()) as { releases?: MusicBrainzRelease[] }
    const releases = data.releases
    if (!releases || releases.length === 0) return null

    const candidate = extractReleaseCandidate(releases[0], discId, toc.tracks.length)
    const coverFile = candidate.releaseId
      ? await downloadCoverForRelease(candidate.releaseId, discId)
      : ''

    const tracks = toc.tracks.map((tocTrack, idx) => {
      const mbTrack =
        candidate.tracks.find((t) => t.trackNumber === tocTrack.trackNumber) ??
        candidate.tracks[idx]
      return {
        trackNumber: tocTrack.trackNumber,
        title:
          mbTrack?.title ||
          tocTrack.title ||
          `Track ${String(tocTrack.trackNumber).padStart(2, '0')}`,
        artist: mbTrack?.artist || tocTrack.performer || candidate.artist,
        startLsn: tocTrack.startLsn,
        sectors: tocTrack.sectors,
        duration: tocTrack.duration
      }
    })

    return {
      discId,
      title: candidate.title || toc.discTitle || 'Audio CD',
      artist: candidate.artist || toc.discPerformer || '',
      releaseDate: candidate.releaseDate,
      coverFile,
      trackCount: tracks.length,
      source: 'musicbrainz',
      tracks
    }
  } catch {
    return null
  }
}

function buildFallbackStoredDisc(discId: string, toc: CdToc): StoredCdDisc {
  const albumTitle = toc.discTitle || 'Audio CD'
  const albumArtist = toc.discPerformer || '未知艺术家'

  return {
    discId,
    title: albumTitle,
    artist: albumArtist,
    releaseDate: '',
    coverFile: '',
    trackCount: toc.tracks.length,
    source: 'cdtext',
    tracks: toc.tracks.map((t) => ({
      trackNumber: t.trackNumber,
      title: t.title || `Track ${String(t.trackNumber).padStart(2, '0')}`,
      artist: t.performer || albumArtist,
      startLsn: t.startLsn,
      sectors: t.sectors,
      duration: t.duration
    }))
  }
}

export async function listCdDrives(): Promise<CdDriveInfo[]> {
  try {
    return await getAddon().listDrives()
  } catch {
    return []
  }
}

export async function loadCdDisc(options?: {
  drivePath?: string
  forceOnlineLookup?: boolean
}): Promise<CdDiscInfo> {
  const addon = getAddon()
  const requestedDrive = options?.drivePath || getSettings().cdDrivePath || 'auto'
  const toc = await addon.readToc(requestedDrive)
  const discId = computeMusicBrainzDiscId(toc)

  if (!options?.forceOnlineLookup) {
    const cached = getCachedCdDisc(discId)
    if (cached && cached.tracks.length === toc.tracks.length) {
      return toCdDiscInfo(cached, toc.drivePath)
    }
  }

  const online = await fetchMusicBrainzDisc(discId, toc)
  const stored = online ?? buildFallbackStoredDisc(discId, toc)
  saveCachedCdDisc(stored)

  return toCdDiscInfo(stored, toc.drivePath)
}

export async function pollCdDisc(
  currentDiscId?: string,
  drivePath?: string
): Promise<CdPollResult> {
  const addon = getAddon()
  const requestedDrive = drivePath || getSettings().cdDrivePath || 'auto'
  const state = await addon.checkDriveState(requestedDrive)

  if (!state.hasDrive) {
    return { status: 'no-drive', drivePath: '' }
  }
  if (!state.hasDisc) {
    return { status: 'no-disc', drivePath: state.drivePath }
  }
  if (!state.mediaChanged && currentDiscId) {
    return { status: 'unchanged', drivePath: state.drivePath }
  }

  const disc = await loadCdDisc({ drivePath: state.drivePath, forceOnlineLookup: false })
  return { status: 'loaded', drivePath: state.drivePath, disc }
}

export async function searchCdMetadataCandidates(
  discId: string,
  trackCount: number,
  keyword?: string
): Promise<CdMetadataCandidate[]> {
  const trimmedKeyword = keyword?.trim() ?? ''

  if (!trimmedKeyword) {
    const url = `https://musicbrainz.org/ws/2/discid/${encodeURIComponent(discId)}?inc=recordings+artists+release-groups&fmt=json`
    const response = await fetchMusicBrainzThrottled(url)
    if (response.status === 404) return []
    if (!response.ok) {
      const msg = await formatMusicBrainzError('MusicBrainz 查询失败', response)
      console.error('[MusicBrainz]', msg)
      throw new Error(msg)
    }
    const data = (await response.json()) as { releases?: MusicBrainzRelease[] }
    return (data.releases ?? []).map((rel) => extractReleaseCandidate(rel, discId, trackCount))
  }

  const params = new URLSearchParams({
    query: trimmedKeyword,
    limit: '10',
    fmt: 'json'
  })
  const url = `https://musicbrainz.org/ws/2/release/?${params.toString()}`
  const response = await fetchMusicBrainzThrottled(url)
  if (!response.ok) {
    const msg = await formatMusicBrainzError('MusicBrainz 搜索失败', response)
    console.error('[MusicBrainz]', msg)
    throw new Error(msg)
  }
  const data = (await response.json()) as { releases?: MusicBrainzRelease[] }
  return (data.releases ?? []).map((rel) => extractReleaseCandidate(rel, discId, trackCount))
}

export async function fetchCdReleaseCandidateDetail(
  releaseId: string,
  discId: string,
  trackCount: number
): Promise<CdMetadataCandidate> {
  const url = `https://musicbrainz.org/ws/2/release/${encodeURIComponent(releaseId)}?inc=recordings+artists&fmt=json`
  const response = await fetchMusicBrainzThrottled(url)
  if (!response.ok) {
    const msg = await formatMusicBrainzError('获取专辑曲目失败', response)
    console.error('[MusicBrainz]', msg)
    throw new Error(msg)
  }
  const release = (await response.json()) as MusicBrainzRelease
  return extractReleaseCandidate(release, discId, trackCount)
}

export async function saveCdMetadata(payload: SaveCdMetadataPayload): Promise<CdDiscInfo> {
  const existing = getCachedCdDisc(payload.discId)
  let coverFile = payload.keepExistingCover ? (existing?.coverFile ?? '') : ''

  if (payload.coverReleaseId) {
    const downloaded = await downloadCoverForRelease(payload.coverReleaseId, payload.discId)
    if (downloaded) {
      coverFile = downloaded
    }
  }

  const stored: StoredCdDisc = {
    discId: payload.discId,
    title: payload.title.trim() || 'Audio CD',
    artist: payload.artist.trim(),
    releaseDate: payload.releaseDate.trim(),
    coverFile,
    trackCount: payload.tracks.length,
    source: payload.source,
    tracks: payload.tracks.map((t) => ({
      trackNumber: t.trackNumber,
      title: t.title.trim() || `Track ${String(t.trackNumber).padStart(2, '0')}`,
      artist: t.artist.trim(),
      startLsn: t.startLsn,
      sectors: t.sectors,
      duration: t.duration
    }))
  }

  saveCachedCdDisc(stored)
  return toCdDiscInfo(stored, payload.drivePath)
}

export async function ejectCdDrive(drivePath?: string): Promise<void> {
  const requestedDrive = drivePath || getSettings().cdDrivePath || 'auto'
  await getAddon().ejectDrive(requestedDrive)
}

export async function closeAllCdDrives(): Promise<void> {
  if (!cachedAddon) return
  try {
    await cachedAddon.closeDrive('')
  } catch {
    // ignore cleanup errors
  }
}

export function handleCdProtocol(request: Request): Promise<Response> | Response {
  const url = new URL(request.url)

  if (url.hostname === 'cover') {
    const filename = basename(decodeURIComponent(url.pathname))
    if (!filename) return new Response('Not Found', { status: 404 })
    const filePath = join(getCdCoversDir(), filename)
    if (!existsSync(filePath)) return new Response('Not Found', { status: 404 })
    return net.fetch(pathToFileURL(filePath).toString())
  }

  if (url.hostname === 'stream') {
    const match = /^\/(\d+)\/(\d+)\.wav$/.exec(url.pathname)
    const drivePath = url.searchParams.get('drive') ?? ''
    if (!match || !drivePath) {
      return new Response('Bad Request', { status: 400 })
    }

    const startLsn = Number(match[1])
    const totalSectors = Number(match[2])
    if (!Number.isInteger(startLsn) || !Number.isInteger(totalSectors) || totalSectors <= 0) {
      return new Response('Bad Request', { status: 400 })
    }

    const dataSize = totalSectors * SECTOR_SIZE
    const totalSize = WAV_HEADER_SIZE + dataSize
    const wavHeader = buildWavHeader(dataSize)

    const rangeHeader = request.headers.get('range')
    let rangeStart = 0
    let rangeEnd = totalSize - 1
    let isPartial = false

    if (rangeHeader) {
      const rangeMatch = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim())
      if (rangeMatch) {
        isPartial = true
        if (rangeMatch[1]) {
          rangeStart = Math.min(totalSize - 1, Number(rangeMatch[1]))
        }
        if (rangeMatch[2]) {
          rangeEnd = Math.min(totalSize - 1, Number(rangeMatch[2]))
        }
        if (rangeStart > rangeEnd) {
          return new Response(null, {
            status: 416,
            headers: { 'Content-Range': `bytes */${totalSize}` }
          })
        }
      }
    }

    const contentLength = rangeEnd - rangeStart + 1
    const headers: Record<string, string> = {
      'Content-Type': 'audio/wav',
      'Accept-Ranges': 'bytes',
      'Content-Length': String(contentLength)
    }
    if (isPartial) {
      headers['Content-Range'] = `bytes ${rangeStart}-${rangeEnd}/${totalSize}`
    }

    if (request.method === 'HEAD') {
      return new Response(null, { status: isPartial ? 206 : 200, headers })
    }

    const addon = getAddon()
    let cursor = rangeStart
    let cancelled = false

    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (cancelled || cursor > rangeEnd) {
          controller.close()
          return
        }

        try {
          if (cursor < WAV_HEADER_SIZE) {
            const headerEnd = Math.min(WAV_HEADER_SIZE - 1, rangeEnd)
            controller.enqueue(wavHeader.subarray(cursor, headerEnd + 1))
            cursor = headerEnd + 1
            if (cursor > rangeEnd) {
              controller.close()
            }
            return
          }

          const pcmOffset = cursor - WAV_HEADER_SIZE
          const sectorIndex = Math.floor(pcmOffset / SECTOR_SIZE)
          const offsetInSector = pcmOffset % SECTOR_SIZE
          const remainingSectors = totalSectors - sectorIndex
          const remainingBytes = rangeEnd - cursor + 1
          const neededSectors = Math.ceil((offsetInSector + remainingBytes) / SECTOR_SIZE)
          const count = Math.max(1, Math.min(READ_BATCH_SECTORS, remainingSectors, neededSectors))

          const rawBuf = await addon.readAudioSectors(drivePath, startLsn + sectorIndex, count)
          if (cancelled) return

          const sliceEnd = Math.min(rawBuf.length, offsetInSector + remainingBytes)
          const chunk = rawBuf.subarray(offsetInSector, sliceEnd)
          controller.enqueue(chunk)
          cursor += chunk.length

          if (cursor > rangeEnd) {
            controller.close()
          }
        } catch (error) {
          controller.error(error)
        }
      },
      cancel() {
        cancelled = true
      }
    })

    return new Response(stream, {
      status: isPartial ? 206 : 200,
      headers
    })
  }

  return new Response('Not Found', { status: 404 })
}
