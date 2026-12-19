import { BrowserWindow, dialog } from 'electron'
import { createHash } from 'crypto'
import { createReadStream, readFileSync, statSync } from 'fs'
import http from 'http'
import https from 'https'
import { basename, extname } from 'path'
import { parseFile } from 'music-metadata'
import { DEFAULT_SETTINGS } from '../shared/settings'
import type {
  ParsedAudioFile,
  SelectedCoverImage,
  UploadTrackPayload,
  UploadTrackResult
} from '../shared/upload'
import { getSettings } from './db'

const AUDIO_EXTENSIONS = [
  'mp3',
  'flac',
  'm4a',
  'mp4',
  'aac',
  'ogg',
  'opus',
  'wav',
  'wma',
  'ape',
  'aif',
  'aiff',
  'webm'
]

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.wav': 'audio/wav',
  '.wma': 'audio/x-ms-wma',
  '.ape': 'audio/x-ape',
  '.aif': 'audio/aiff',
  '.aiff': 'audio/aiff',
  '.webm': 'audio/webm'
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif'
}

const ALLOWED_COVER_MIMES = new Set(Object.values(IMAGE_MIME_BY_EXT))
const MAX_COVER_BYTES = 10 * 1024 * 1024
const MAX_TRACK_BYTES = 1024 * 1024 * 1024

function normalizeCoverMime(format?: string): string | null {
  if (!format) return null
  const lower = format.toLowerCase().trim()
  if (lower === 'image/jpg') return 'image/jpeg'
  if (ALLOWED_COVER_MIMES.has(lower)) return lower
  return null
}

function getApiBaseUrl(): string {
  const raw = getSettings().serverUrl.trim() || DEFAULT_SETTINGS.serverUrl
  return raw.replace(/\/+$/, '')
}

function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

function postBinaryStream(
  urlStr: string,
  contentType: string,
  contentLength: number,
  body: Buffer | NodeJS.ReadableStream
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr)
    const transport = url.protocol === 'https:' ? https : http

    const req = transport.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(contentLength)
        }
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            text: Buffer.concat(chunks).toString('utf8')
          })
        })
      }
    )

    req.on('error', reject)

    if (Buffer.isBuffer(body)) {
      req.end(body)
    } else {
      body.on('error', (err) => {
        req.destroy(err)
      })
      body.pipe(req)
    }
  })
}

function parseErrorMessage(text: string, fallback: string): string {
  try {
    const data = JSON.parse(text) as { error?: string }
    if (data?.error) return data.error
  } catch {
    // ignore
  }
  return fallback
}

function decodeDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl)
  if (!match) return null
  const mimeType = normalizeCoverMime(match[1])
  if (!mimeType) return null
  return {
    mimeType,
    buffer: Buffer.from(match[2], 'base64')
  }
}

export async function parseAudioFiles(filePaths: string[]): Promise<ParsedAudioFile[]> {
  const parsed: ParsedAudioFile[] = []

  for (const filePath of filePaths) {
    const ext = extname(filePath).toLowerCase()
    const mimeType = AUDIO_MIME_BY_EXT[ext]
    if (!mimeType) {
      continue
    }

    const fileName = basename(filePath)
    const fallbackTitle = basename(filePath, ext)
    const stat = statSync(filePath)
    if (!stat.isFile()) {
      continue
    }

    let title = fallbackTitle
    let artist = ''
    let album = ''
    let duration = 0
    let bitrate = 0
    let sampleRate: number | null = null
    let bitsPerSample: number | null = null
    let codec: string | null = null
    let lossless: boolean | null = null
    let coverDataUrl: string | null = null
    let coverMimeType: string | null = null

    try {
      const metadata = await parseFile(filePath, { duration: true })
      const common = metadata.common
      const format = metadata.format

      if (common.title?.trim()) {
        title = common.title.trim()
      }
      if (common.artist?.trim()) {
        artist = common.artist.trim()
      } else if (common.artists && common.artists.length > 0) {
        artist = common.artists.join(', ').trim()
      }
      if (common.album?.trim()) {
        album = common.album.trim()
      }
      if (typeof format.duration === 'number' && Number.isFinite(format.duration)) {
        duration = Math.max(0, Math.round(format.duration * 100) / 100)
      }
      if (typeof format.bitrate === 'number' && Number.isFinite(format.bitrate)) {
        bitrate = Math.max(0, Math.round(format.bitrate / 1000))
      }
      if (
        typeof format.sampleRate === 'number' &&
        Number.isFinite(format.sampleRate) &&
        format.sampleRate > 0
      ) {
        sampleRate = Math.round(format.sampleRate)
      }
      if (
        typeof format.bitsPerSample === 'number' &&
        Number.isFinite(format.bitsPerSample) &&
        format.bitsPerSample > 0
      ) {
        bitsPerSample = Math.round(format.bitsPerSample)
      }
      if (typeof format.codec === 'string' && format.codec.trim()) {
        codec = format.codec.trim().slice(0, 64)
      }
      if (typeof format.lossless === 'boolean') {
        lossless = format.lossless
      }

      const picture = common.picture?.[0]
      if (picture && picture.data.length > 0 && picture.data.length <= MAX_COVER_BYTES) {
        const picMime = normalizeCoverMime(picture.format)
        if (picMime) {
          coverMimeType = picMime
          coverDataUrl = `data:${picMime};base64,${Buffer.from(picture.data).toString('base64')}`
        }
      }
    } catch {
      // Fall back to filename and default numeric values when tags cannot be parsed
    }

    parsed.push({
      filePath,
      fileName,
      fileSize: stat.size,
      mimeType,
      title,
      artist,
      album,
      duration,
      bitrate,
      sampleRate,
      bitsPerSample,
      codec,
      lossless,
      coverDataUrl,
      coverMimeType
    })
  }

  return parsed
}

export async function selectAndParseAudioFiles(
  win: BrowserWindow | null
): Promise<ParsedAudioFile[]> {
  const options: Electron.OpenDialogOptions = {
    title: '选择音频文件',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: '音频文件',
        extensions: AUDIO_EXTENSIONS
      }
    ]
  }

  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)

  if (result.canceled || result.filePaths.length === 0) {
    return []
  }

  return parseAudioFiles(result.filePaths)
}

export async function selectCoverImage(
  win: BrowserWindow | null
): Promise<SelectedCoverImage | null> {
  const options: Electron.OpenDialogOptions = {
    title: '选择封面图片',
    properties: ['openFile'],
    filters: [
      {
        name: '图片文件',
        extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif']
      }
    ]
  }

  const result = win
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options)

  if (result.canceled || result.filePaths.length === 0) {
    return null
  }

  const filePath = result.filePaths[0]
  const ext = extname(filePath).toLowerCase()
  const mimeType = IMAGE_MIME_BY_EXT[ext]
  if (!mimeType) {
    throw new Error('不支持的图片格式')
  }

  const stat = statSync(filePath)
  if (stat.size > MAX_COVER_BYTES) {
    throw new Error('封面图片不能超过 10 MiB')
  }

  const buffer = readFileSync(filePath)
  return {
    mimeType,
    dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`
  }
}

export async function uploadCoverDataUrl(coverDataUrl: string): Promise<string> {
  const decoded = decodeDataUrl(coverDataUrl)
  if (!decoded) {
    throw new Error('不支持的封面图片格式')
  }
  if (decoded.buffer.length > MAX_COVER_BYTES) {
    throw new Error('封面图片不能超过 10 MiB')
  }

  const baseUrl = getApiBaseUrl()
  const computedCoverHash = createHash('sha256').update(decoded.buffer).digest('hex')
  const coverUrl = `${baseUrl}/api/v1/covers?hash=${computedCoverHash}`
  const coverRes = await postBinaryStream(
    coverUrl,
    decoded.mimeType,
    decoded.buffer.length,
    decoded.buffer
  )
  if (coverRes.status !== 200 && coverRes.status !== 201) {
    throw new Error(parseErrorMessage(coverRes.text, `上传封面失败 (${coverRes.status})`))
  }
  return computedCoverHash
}

export async function uploadTrackToServer(payload: UploadTrackPayload): Promise<UploadTrackResult> {
  const title = payload.title.trim()
  if (!title) {
    throw new Error('曲目标题不能为空')
  }

  const stat = statSync(payload.filePath)
  if (stat.size > MAX_TRACK_BYTES) {
    throw new Error('音频文件不能超过 1 GiB')
  }

  const baseUrl = getApiBaseUrl()
  let coverHash: string | undefined

  if (payload.coverDataUrl) {
    coverHash = await uploadCoverDataUrl(payload.coverDataUrl)
  }

  const fileHash = await computeFileSha256(payload.filePath)
  const params = new URLSearchParams({
    hash: fileHash,
    title,
    artist: payload.artist.trim(),
    duration: String(Math.max(0, Number(payload.duration) || 0)),
    bitrate: String(Math.max(0, Number(payload.bitrate) || 0))
  })

  const trimmedAlbum = payload.album.trim()
  if (trimmedAlbum) {
    params.set('album', trimmedAlbum)
  }
  if (
    typeof payload.sampleRate === 'number' &&
    Number.isInteger(payload.sampleRate) &&
    payload.sampleRate > 0
  ) {
    params.set('sample_rate', String(payload.sampleRate))
  }
  if (
    typeof payload.bitsPerSample === 'number' &&
    Number.isInteger(payload.bitsPerSample) &&
    payload.bitsPerSample > 0
  ) {
    params.set('bits_per_sample', String(payload.bitsPerSample))
  }
  const trimmedCodec = payload.codec?.trim()
  if (trimmedCodec) {
    params.set('codec', trimmedCodec.slice(0, 64))
  }
  if (typeof payload.lossless === 'boolean') {
    params.set('lossless', String(payload.lossless))
  }
  if (coverHash) {
    params.set('cover_hash', coverHash)
  }

  const trackUrl = `${baseUrl}/api/v1/tracks?${params.toString()}`
  const stream = createReadStream(payload.filePath)
  const trackRes = await postBinaryStream(trackUrl, payload.mimeType, stat.size, stream)

  if (trackRes.status !== 200 && trackRes.status !== 201) {
    throw new Error(parseErrorMessage(trackRes.text, `上传曲目失败 (${trackRes.status})`))
  }

  const created = JSON.parse(trackRes.text) as { hash: string; title: string }
  return {
    status: trackRes.status === 201 ? 'created' : 'duplicate',
    hash: created.hash,
    title: created.title
  }
}
