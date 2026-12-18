import type { Track } from '../api/types'

const FORMAT_LABEL_BY_MIME: Record<string, string> = {
  'audio/mpeg': 'MP3',
  'audio/mp3': 'MP3',
  'audio/flac': 'FLAC',
  'audio/x-flac': 'FLAC',
  'audio/mp4': 'M4A',
  'audio/m4a': 'M4A',
  'audio/x-m4a': 'M4A',
  'audio/aac': 'AAC',
  'audio/ogg': 'OGG',
  'application/ogg': 'OGG',
  'audio/vorbis': 'OGG',
  'audio/opus': 'OPUS',
  'audio/wav': 'WAV',
  'audio/x-wav': 'WAV',
  'audio/wave': 'WAV',
  'audio/vnd.wave': 'WAV',
  'audio/x-ms-wma': 'WMA',
  'audio/x-ape': 'APE',
  'audio/aiff': 'AIFF',
  'audio/x-aiff': 'AIFF',
  'audio/webm': 'WEBM'
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function formatTrackMeta(track: Track): string {
  const artist = track.artist || '未知艺术家'
  return track.album ? `${artist} · ${track.album}` : artist
}

export function formatAudioFormat(mimeType: string): string {
  const normalized = mimeType.toLowerCase().split(';')[0].trim()
  if (FORMAT_LABEL_BY_MIME[normalized]) {
    return FORMAT_LABEL_BY_MIME[normalized]
  }
  const subtype = normalized.split('/')[1] ?? normalized
  return subtype.replace(/^x-/, '').toUpperCase() || 'AUDIO'
}

export function formatBitrate(bitrate: number): string {
  if (!Number.isFinite(bitrate) || bitrate <= 0) return ''
  return `${Math.round(bitrate)} kbps`
}
