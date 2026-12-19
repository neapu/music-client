<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { CdDiscInfo } from '../../../shared/cd'
import type { Track } from '../api/types'
import CdMetadataDialog from '../components/CdMetadataDialog.vue'
import { usePlayer } from '../composables/usePlayer'
import { useSettings } from '../composables/useSettings'
import { useToast } from '../composables/useToast'
import { formatDuration } from '../utils/format'

const POLL_INTERVAL_MS = 2500

const { settings } = useSettings()
const { currentTrack, playFromList, syncUpdatedTrack, stopCdPlayback } = usePlayer()
const { showToast } = useToast()

const disc = ref<CdDiscInfo | null>(null)
const isInitialChecking = ref(true)
const isEjecting = ref(false)
const statusMessage = ref('正在自动检测光驱与光盘...')
const metadataDialogOpen = ref(false)

let pollTimer: ReturnType<typeof setInterval> | null = null
let isPolling = false
let isUnmounted = false

function buildPlayableTracks(targetDisc: CdDiscInfo): Track[] {
  return targetDisc.tracks.map((t) => ({
    hash: `cd:${targetDisc.discId}:${t.trackNumber}`,
    title: t.title,
    artist: t.artist,
    album: targetDisc.title,
    duration: t.duration,
    bitrate: 1411,
    sample_rate: 44100,
    bits_per_sample: 16,
    codec: 'PCM (CDDA)',
    lossless: true,
    mime_type: 'audio/wav',
    cover_hash: null,
    created_at: '',
    streamUrl: t.streamUrl,
    coverUrl: targetDisc.coverUrl || undefined,
    cdMeta: {
      discId: targetDisc.discId,
      trackNumber: t.trackNumber
    }
  }))
}

const playableTracks = computed<Track[]>(() => {
  if (!disc.value) return []
  return buildPlayableTracks(disc.value)
})

async function pollDriveStatus(): Promise<void> {
  if (isPolling || isUnmounted || isEjecting.value) return
  isPolling = true

  try {
    const result = await window.api.cd.pollDisc(disc.value?.discId, settings.value.cdDrivePath)
    if (isUnmounted) return

    if (result.status === 'no-drive') {
      const previousDiscId = disc.value?.discId
      disc.value = null
      metadataDialogOpen.value = false
      stopCdPlayback(previousDiscId)
      statusMessage.value = '未检测到光驱设备（自动检测中...）'
    } else if (result.status === 'no-disc') {
      const previousDiscId = disc.value?.discId
      disc.value = null
      metadataDialogOpen.value = false
      stopCdPlayback(previousDiscId)
      statusMessage.value = '光驱中未放入音频光盘，请插入 CD（自动检测中...）'
    } else if (result.status === 'loaded' && result.disc) {
      if (disc.value && disc.value.discId !== result.disc.discId) {
        stopCdPlayback(disc.value.discId)
      }
      disc.value = result.disc
      statusMessage.value = ''
    }
  } catch (error) {
    if (isUnmounted) return
    if (!disc.value) {
      statusMessage.value =
        error instanceof Error ? error.message : '检测光驱状态失败，稍后自动重试'
    }
  } finally {
    isPolling = false
    if (!isUnmounted) {
      isInitialChecking.value = false
    }
  }
}

async function handleEject(): Promise<void> {
  if (isEjecting.value) return
  isEjecting.value = true
  const previousDiscId = disc.value?.discId
  const targetDrive = disc.value?.drivePath || settings.value.cdDrivePath
  stopCdPlayback(previousDiscId)
  try {
    await window.api.cd.eject(targetDrive)
    disc.value = null
    metadataDialogOpen.value = false
    statusMessage.value = '光盘已弹出，插入新光盘后将自动识别'
    showToast('已弹出光驱', 'info')
  } catch (error) {
    showToast(error instanceof Error ? error.message : '弹出光驱失败', 'error')
  } finally {
    isEjecting.value = false
  }
}

function handleMetadataSaved(updatedDisc: CdDiscInfo): void {
  disc.value = updatedDisc
  const updatedTracks = buildPlayableTracks(updatedDisc)
  for (const track of updatedTracks) {
    syncUpdatedTrack(track)
  }
  showToast(`已保存光盘信息：${updatedDisc.title}`, 'success')
}

function handlePlayTrack(track: Track): void {
  playFromList(playableTracks.value, track.hash)
}

watch(
  () => settings.value.cdDrivePath,
  () => {
    disc.value = null
    isInitialChecking.value = true
    statusMessage.value = '正在切换光驱并检测光盘...'
    void pollDriveStatus()
  }
)

onMounted(() => {
  void pollDriveStatus()
  pollTimer = setInterval(() => {
    void pollDriveStatus()
  }, POLL_INTERVAL_MS)
})

onUnmounted(() => {
  isUnmounted = true
  if (pollTimer !== null) {
    clearInterval(pollTimer)
    pollTimer = null
  }
})
</script>

<template>
  <section class="cd-page">
    <header class="cd-header">
      <div v-if="disc" class="disc-summary">
        <div class="disc-cover">
          <img v-if="disc.coverUrl" :src="disc.coverUrl" :alt="disc.title" class="disc-cover-img" />
          <svg
            v-else
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="2.5" />
            <path d="M12 6a6 6 0 0 1 6 6" />
          </svg>
        </div>

        <div class="disc-info">
          <span class="disc-tag">AUDIO CD · {{ disc.drivePath }}</span>
          <h1 :title="disc.title">{{ disc.title }}</h1>
          <p class="disc-meta">
            {{ disc.artist || '未知艺术家' }}
            <template v-if="disc.releaseDate"> · {{ disc.releaseDate }}</template>
            · {{ disc.trackCount }} 首音轨
          </p>
          <span class="disc-id" :title="`MusicBrainz DiscID: ${disc.discId}`">
            DiscID: {{ disc.discId }}
          </span>
        </div>
      </div>

      <div v-else class="disc-placeholder-head">
        <h1>CD播放</h1>
        <p>自动检测光驱状态，插入音频 CD 后自动加载音轨并支持无损 PCM 直出播放</p>
      </div>

      <div class="cd-actions">
        <button
          v-if="disc"
          type="button"
          class="primary-btn"
          :disabled="isEjecting"
          @click="metadataDialogOpen = true"
        >
          查询 / 编辑光盘信息
        </button>

        <button
          type="button"
          class="ghost-btn"
          :disabled="isEjecting || isInitialChecking"
          @click="handleEject"
        >
          {{ isEjecting ? '弹出中...' : '弹出光驱' }}
        </button>
      </div>
    </header>

    <div v-if="isInitialChecking && !disc" class="state-box">
      <span class="poll-dot" aria-hidden="true" />
      <span>正在读取光驱与光盘信息...</span>
    </div>

    <div v-else-if="!disc" class="state-box">
      <span class="poll-dot" aria-hidden="true" />
      <span>{{ statusMessage }}</span>
    </div>

    <div v-else class="track-table">
      <div class="track-row track-row--head">
        <span class="col-index">#</span>
        <span class="col-title">音轨</span>
        <span class="col-quality">音质</span>
        <span class="col-duration">时长</span>
      </div>

      <div class="track-list-scroll">
        <div
          v-for="(track, index) in playableTracks"
          :key="track.hash"
          class="track-row"
          :class="{ 'is-playing': currentTrack?.hash === track.hash }"
          @dblclick="handlePlayTrack(track)"
        >
          <span class="col-index">{{ index + 1 }}</span>

          <div class="col-title">
            <div class="track-text">
              <span class="track-name">{{ track.title }}</span>
              <span class="track-artist">{{ track.artist || '未知艺术家' }}</span>
            </div>
          </div>

          <div class="col-quality">
            <span class="format-badge">CDDA</span>
            <span class="bitrate-text">1411 kbps</span>
          </div>

          <span class="col-duration">{{ formatDuration(track.duration) }}</span>
        </div>
      </div>
    </div>

    <CdMetadataDialog v-model:open="metadataDialogOpen" :disc="disc" @saved="handleMetadataSaved" />
  </section>
</template>

<style scoped>
.cd-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
  width: 100%;
  height: 100%;
  padding: 28px 32px 24px;
  overflow: hidden;
  user-select: none;
}

.cd-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  flex-shrink: 0;
}

.disc-summary {
  display: flex;
  align-items: center;
  gap: 18px;
  min-width: 0;
  flex: 1;
}

.disc-cover {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96px;
  height: 96px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  color: var(--color-accent);
  overflow: hidden;
  flex-shrink: 0;
}

.disc-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.disc-cover svg {
  width: 40px;
  height: 40px;
}

.disc-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.disc-tag {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--color-accent);
}

.disc-info h1,
.disc-placeholder-head h1 {
  font-size: 22px;
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.disc-meta,
.disc-placeholder-head p {
  font-size: 13px;
  color: var(--color-text-muted);
}

.disc-id {
  font-size: 11px;
  color: var(--color-text-muted);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}

.cd-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.primary-btn {
  height: 36px;
  padding: 0 14px;
  border: none;
  border-radius: 8px;
  background-color: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  cursor: default;
}

.primary-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.ghost-btn {
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  cursor: default;
}

.ghost-btn:hover:not(:disabled) {
  background-color: var(--color-hover);
}

.primary-btn:disabled,
.ghost-btn:disabled {
  opacity: 0.55;
}

.track-table {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  backdrop-filter: blur(12px);
  overflow: hidden;
}

.track-list-scroll {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}

.track-row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) 136px 68px;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  font-size: 13px;
  color: var(--color-text);
  border-top: 1px solid var(--color-border);
  flex-shrink: 0;
  transition: background-color 0.12s ease;
}

.track-row--head {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-muted);
  border-top: none;
  border-bottom: 1px solid var(--color-border);
}

.track-list-scroll .track-row:first-child {
  border-top: none;
}

.track-row:not(.track-row--head):hover {
  background-color: var(--color-hover);
}

.track-row.is-playing .track-name,
.track-row.is-playing .col-index {
  color: var(--color-accent);
}

.col-index {
  text-align: center;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.col-title {
  display: flex;
  align-items: center;
  min-width: 0;
}

.track-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.track-name {
  font-weight: 500;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.track-artist {
  font-size: 12px;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.col-quality {
  display: flex;
  align-items: center;
  gap: 6px;
}

.format-badge {
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 11px;
  font-weight: 600;
}

.bitrate-text {
  font-size: 12px;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.col-duration {
  text-align: right;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.state-box {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 20px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  font-size: 14px;
  color: var(--color-text-muted);
}

.poll-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--color-accent);
  flex-shrink: 0;
  animation: poll-pulse 1.8s ease-in-out infinite;
}

@keyframes poll-pulse {
  0%,
  100% {
    opacity: 0.35;
    transform: scale(0.9);
  }
  50% {
    opacity: 1;
    transform: scale(1.1);
  }
}
</style>
