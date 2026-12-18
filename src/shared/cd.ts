export interface CdDriveInfo {
  path: string
  vendor: string
  model: string
  hasDisc: boolean
}

export interface CdTrackToc {
  trackNumber: number
  startLsn: number
  endLsn: number
  startLba: number
  sectors: number
  duration: number
  title: string
  performer: string
}

export interface CdToc {
  drivePath: string
  firstTrack: number
  lastTrack: number
  leadoutLba: number
  discTitle: string
  discPerformer: string
  tracks: CdTrackToc[]
}

export interface CdTrackInfo {
  discId: string
  trackNumber: number
  title: string
  artist: string
  startLsn: number
  sectors: number
  duration: number
  streamUrl: string
}

export interface CdDriveState {
  drivePath: string
  hasDrive: boolean
  hasDisc: boolean
  mediaChanged: boolean
}

export interface CdMetadataCandidateTrack {
  trackNumber: number
  title: string
  artist: string
}

export interface CdMetadataCandidate {
  releaseId: string
  title: string
  artist: string
  releaseDate: string
  country: string
  trackCount: number
  coverPreviewUrl: string
  tracks: CdMetadataCandidateTrack[]
}

export interface SaveCdMetadataPayload {
  discId: string
  drivePath: string
  title: string
  artist: string
  releaseDate: string
  source: 'musicbrainz' | 'cdtext' | 'manual'
  coverReleaseId?: string
  keepExistingCover?: boolean
  tracks: Array<{
    trackNumber: number
    title: string
    artist: string
    startLsn: number
    sectors: number
    duration: number
  }>
}

export interface CdPollResult {
  status: 'no-drive' | 'no-disc' | 'unchanged' | 'loaded'
  drivePath: string
  disc?: CdDiscInfo
}

export interface CdDiscInfo {
  discId: string
  drivePath: string
  title: string
  artist: string
  releaseDate: string
  coverUrl: string
  trackCount: number
  source: 'musicbrainz' | 'cdtext' | 'manual'
  tracks: CdTrackInfo[]
}
