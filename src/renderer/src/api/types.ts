export interface Track {
  hash: string
  title: string
  artist: string
  album: string | null
  duration: number
  bitrate: number
  sample_rate?: number | null
  bits_per_sample?: number | null
  codec?: string | null
  lossless?: boolean | null
  mime_type: string
  cover_hash: string | null
  created_at: string
  streamUrl?: string
  coverUrl?: string
  cdMeta?: {
    discId: string
    trackNumber: number
  }
}

export interface TrackPatch {
  title?: string
  artist?: string
  album?: string | null
  cover_hash?: string | null
}

export interface Playlist {
  id: number
  name: string
  track_count: number
  created_at: string
}

export interface PlaylistDetail extends Playlist {
  tracks: Track[]
}
