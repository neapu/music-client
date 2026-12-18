<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { fetchPlaylistDetail, getCoverUrl } from '../api/client'
import type { PlaylistDetail } from '../api/types'
import { usePlaylists } from '../composables/usePlaylists'
import { useSettings } from '../composables/useSettings'

const route = useRoute()
const { settings, isLoaded } = useSettings()
const { playlists } = usePlaylists()

const playlist = ref<PlaylistDetail | null>(null)
const isLoading = ref(false)
const errorMessage = ref('')

const playlistId = computed(() => {
  const parsed = Number(route.params.id)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
})

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

async function loadDetail(): Promise<void> {
  if (!playlistId.value) {
    playlist.value = null
    errorMessage.value = '无效的歌单 ID'
    return
  }

  isLoading.value = true
  errorMessage.value = ''
  try {
    playlist.value = await fetchPlaylistDetail(playlistId.value)
  } catch (error) {
    playlist.value = null
    errorMessage.value = error instanceof Error ? error.message : '加载歌单详情失败'
  } finally {
    isLoading.value = false
  }
}

watch(
  [playlistId, isLoaded, () => settings.value.serverUrl],
  ([id, loaded]) => {
    if (loaded && id) {
      void loadDetail()
    }
  },
  { immediate: true }
)

watch(
  () => playlists.value.find((item) => item.id === playlistId.value)?.name,
  (updatedName) => {
    if (updatedName && playlist.value) {
      playlist.value.name = updatedName
    }
  }
)
</script>

<template>
  <section class="playlist-page">
    <div v-if="isLoading" class="state-box">正在加载歌单...</div>

    <div v-else-if="errorMessage" class="state-box">
      <p>{{ errorMessage }}</p>
      <button type="button" class="retry-btn" @click="loadDetail">重新加载</button>
    </div>

    <template v-else-if="playlist">
      <header class="playlist-header">
        <div class="playlist-cover" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M3 6h13" />
            <path d="M3 12h13" />
            <path d="M3 18h9" />
            <path d="M19 10v8" />
            <circle cx="17" cy="18" r="2" />
          </svg>
        </div>
        <div class="playlist-info">
          <span class="playlist-tag">歌单</span>
          <h1>{{ playlist.name }}</h1>
          <p class="playlist-meta">{{ playlist.track_count }} 首曲目</p>
        </div>
      </header>

      <div v-if="playlist.tracks.length === 0" class="state-box">该歌单暂无曲目</div>

      <div v-else class="track-table">
        <div class="track-row track-row--head">
          <span class="col-index">#</span>
          <span class="col-title">曲目</span>
          <span class="col-album">专辑</span>
          <span class="col-duration">时长</span>
        </div>

        <div v-for="(track, index) in playlist.tracks" :key="track.hash" class="track-row">
          <span class="col-index">{{ index + 1 }}</span>

          <div class="col-title">
            <img
              v-if="track.cover_hash"
              class="track-thumb"
              :src="getCoverUrl(track.cover_hash)"
              :alt="track.title"
              loading="lazy"
            />
            <div v-else class="track-thumb track-thumb--placeholder" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
            </div>

            <div class="track-text">
              <span class="track-name">{{ track.title }}</span>
              <span class="track-artist">{{ track.artist || '未知艺术家' }}</span>
            </div>
          </div>

          <span class="col-album">{{ track.album || '-' }}</span>
          <span class="col-duration">{{ formatDuration(track.duration) }}</span>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.playlist-page {
  display: flex;
  flex-direction: column;
  gap: 24px;
  width: 100%;
  padding: 28px 32px 40px;
}

.playlist-header {
  display: flex;
  align-items: center;
  gap: 20px;
}

.playlist-cover {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96px;
  height: 96px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  color: var(--color-accent);
  flex-shrink: 0;
}

.playlist-cover svg {
  width: 36px;
  height: 36px;
}

.playlist-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.playlist-tag {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-accent);
}

.playlist-info h1 {
  font-size: 26px;
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.playlist-meta {
  font-size: 13px;
  color: var(--color-text-muted);
}

.track-table {
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  overflow: hidden;
}

.track-row {
  display: grid;
  grid-template-columns: 44px minmax(180px, 2fr) minmax(120px, 1.2fr) 68px;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  font-size: 13px;
  color: var(--color-text);
  border-top: 1px solid var(--color-border);
  transition: background-color 0.12s ease;
}

.track-row:first-child {
  border-top: none;
}

.track-row:not(.track-row--head):hover {
  background-color: var(--color-hover);
}

.track-row--head {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-muted);
}

.col-index {
  text-align: center;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.col-title {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.track-thumb {
  width: 38px;
  height: 38px;
  border-radius: 6px;
  object-fit: cover;
  flex-shrink: 0;
}

.track-thumb--placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
}

.track-thumb--placeholder svg {
  width: 16px;
  height: 16px;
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

.col-album {
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.col-duration {
  text-align: right;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.state-box {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 20px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  font-size: 14px;
  color: var(--color-text-muted);
}

.retry-btn {
  padding: 6px 14px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  cursor: pointer;
}

.retry-btn:hover {
  background-color: var(--color-hover);
}
</style>
