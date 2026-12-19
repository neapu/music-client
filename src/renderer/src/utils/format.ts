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

export function formatSampleRate(sampleRate?: number | null): string {
  if (typeof sampleRate !== 'number' || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return ''
  }
  if (sampleRate >= 1000) {
    const khz = Math.round((sampleRate / 1000) * 100) / 100
    return `${khz} kHz`
  }
  return `${Math.round(sampleRate)} Hz`
}

export function formatBitDepth(bitsPerSample?: number | null): string {
  if (typeof bitsPerSample !== 'number' || !Number.isFinite(bitsPerSample) || bitsPerSample <= 0) {
    return ''
  }
  return `${Math.round(bitsPerSample)}-bit`
}

export function formatCodecLabel(codec?: string | null, mimeType?: string): string {
  const raw = codec?.trim() ?? ''
  if (raw) {
    if (/^mpeg\s*1\s*layer\s*3$/i.test(raw) || /^mp3$/i.test(raw)) return 'MP3'
    if (/^mpeg-?4\/aac/i.test(raw) || /^aac\b/i.test(raw)) return 'AAC'
    if (/^alac$/i.test(raw)) return 'ALAC'
    if (/^flac$/i.test(raw)) return 'FLAC'
    if (/^opus$/i.test(raw)) return 'Opus'
    if (/^vorbis$/i.test(raw)) return 'Vorbis'
    if (/monkey/i.test(raw)) return 'APE'
    if (/^windows media audio/i.test(raw) || /^wma/i.test(raw)) return 'WMA'
    if (/^pcm$/i.test(raw)) return 'PCM'
    return raw
  }
  return mimeType ? formatAudioFormat(mimeType) : ''
}

export function formatCodecWithContainer(codec?: string | null, mimeType?: string): string {
  const codecLabel = formatCodecLabel(codec, mimeType)
  const containerLabel = mimeType ? formatAudioFormat(mimeType) : ''
  if (
    codecLabel &&
    containerLabel &&
    containerLabel !== 'AUDIO' &&
    !codecLabel.toUpperCase().includes(containerLabel.toUpperCase())
  ) {
    return `${codecLabel} (${containerLabel})`
  }
  return codecLabel || containerLabel
}

export interface AudioQualityTier {
  label: string
  variant: 'hires' | 'lossless' | 'lossy'
}

export function getAudioQualityTier(
  track: Pick<Track, 'lossless' | 'sample_rate' | 'bits_per_sample'>
): AudioQualityTier | null {
  if (track.lossless === true) {
    const isHiRes =
      (typeof track.bits_per_sample === 'number' && track.bits_per_sample >= 24) ||
      (typeof track.sample_rate === 'number' && track.sample_rate > 48000)
    return isHiRes
      ? { label: 'Hi-Res 无损', variant: 'hires' }
      : { label: '无损', variant: 'lossless' }
  }
  if (track.lossless === false) {
    return { label: '有损', variant: 'lossy' }
  }
  return null
}
