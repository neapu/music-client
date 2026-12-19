export interface ParsedAudioFile {
  filePath: string
  fileName: string
  fileSize: number
  mimeType: string
  title: string
  artist: string
  album: string
  duration: number
  bitrate: number
  sampleRate: number | null
  bitsPerSample: number | null
  codec: string | null
  lossless: boolean | null
  coverDataUrl: string | null
  coverMimeType: string | null
}

export interface SelectedCoverImage {
  dataUrl: string
  mimeType: string
}

export interface UploadTrackPayload {
  filePath: string
  mimeType: string
  title: string
  artist: string
  album: string
  duration: number
  bitrate: number
  sampleRate: number | null
  bitsPerSample: number | null
  codec: string | null
  lossless: boolean | null
  coverDataUrl: string | null
  coverMimeType: string | null
}

export interface UploadTrackResult {
  status: 'created' | 'duplicate'
  hash: string
  title: string
}
