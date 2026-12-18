export interface Track {
  hash: string
  title: string
  artist: string
  album: string | null
  duration: number
  bitrate: number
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
