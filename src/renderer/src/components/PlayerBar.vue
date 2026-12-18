<script setup lang="ts">
import { computed, ref } from 'vue'
import { getCoverUrl } from '../api/client'
import { usePlayer } from '../composables/usePlayer'
import { formatDuration } from '../utils/format'
import NowPlayingOverlay from './NowPlayingOverlay.vue'
import PlayQueuePopover from './PlayQueuePopover.vue'

const {
  queue,
  currentTrack,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  playMode,
  stopAfterCurrent,
  togglePlay,
  playNext,
  playPrev,
  seek,
  setVolume,
  toggleMute,
  cyclePlayMode,
  toggleStopAfterCurrent
} = usePlayer()

const isQueueOpen = ref(false)
const isNowPlayingOpen = ref(false)
const isSeeking = ref(false)
const seekingTime = ref(0)

const handleToggleNowPlaying = (): void => {
  if (!currentTrack.value) return
  isNowPlayingOpen.value = !isNowPlayingOpen.value
}

const displayedTime = computed(() => (isSeeking.value ? seekingTime.value : currentTime.value))

const progressPercent = computed(() => {
  if (duration.value <= 0) return 0
  return Math.min(100, Math.max(0, (displayedTime.value / duration.value) * 100))
})

const effectiveVolume = computed(() => (isMuted.value ? 0 : volume.value))

const coverUrl = computed(() => {
  if (!currentTrack.value) return ''
  if (currentTrack.value.coverUrl) return currentTrack.value.coverUrl
  return currentTrack.value.cover_hash ? getCoverUrl(currentTrack.value.cover_hash) : ''
})

const playModeLabel = computed(() => {
  if (playMode.value === 'single') return '单曲循环'
  if (playMode.value === 'shuffle') return '随机播放'
  return '列表循环'
})

const handleSeekInput = (event: Event): void => {
  if (!currentTrack.value) return
  isSeeking.value = true
  seekingTime.value = Number((event.target as HTMLInputElement).value)
}

const handleSeekCommit = (event: Event): void => {
  if (!currentTrack.value) {
    isSeeking.value = false
    return
  }
  const value = Number((event.target as HTMLInputElement).value)
  isSeeking.value = false
  seek(value)
}

const handleVolumeChange = (event: Event): void => {
  const target = event.target as HTMLInputElement
  setVolume(Number(target.value))
}
</script>

<template>
  <footer class="player-bar" aria-label="播放控制栏">
    <!-- Left: Track Info -->
    <div class="player-track">
      <button
        type="button"
        class="track-cover"
        :class="{ 'is-interactive': Boolean(currentTrack) }"
        :disabled="!currentTrack"
        :aria-label="isNowPlayingOpen ? '收起播放页' : '展开播放页'"
        :title="currentTrack ? (isNowPlayingOpen ? '收起播放页' : '展开播放页') : undefined"
        @click="handleToggleNowPlaying"
      >
        <img
          v-if="coverUrl"
          :src="coverUrl"
          :alt="currentTrack?.title ?? ''"
          class="track-cover-img"
        />
        <svg
          v-else
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
        <span v-if="currentTrack" class="cover-hover-mask" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path v-if="!isNowPlayingOpen" d="m18 15-6-6-6 6" />
            <path v-else d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      <div class="track-meta">
        <div class="track-title" :title="currentTrack?.title">
          {{ currentTrack ? currentTrack.title : '未在播放' }}
        </div>
        <div class="track-artist" :title="currentTrack?.artist">
          {{ currentTrack ? currentTrack.artist || '未知艺术家' : '双击歌曲开始聆听' }}
        </div>
      </div>
    </div>

    <!-- Center: Playback Controls & Progress -->
    <div class="player-center">
      <div class="transport-controls">
        <button
          type="button"
          class="icon-btn mode-btn"
          :class="{ 'is-active': playMode !== 'list' }"
          :aria-label="playModeLabel"
          :title="playModeLabel"
          @click="cyclePlayMode"
        >
          <svg
            v-if="playMode === 'shuffle'"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M16 3h5v5" />
            <path d="M4 20 21 3" />
            <path d="M21 16v5h-5" />
            <path d="M15 15 21 21" />
            <path d="M4 4l5 5" />
          </svg>
          <template v-else>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m17 2 4 4-4 4" />
              <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
              <path d="m7 22-4-4 4-4" />
              <path d="M21 13v1a4 4 0 0 1-4 4H3" />
            </svg>
            <span v-if="playMode === 'single'" class="mode-badge">1</span>
          </template>
        </button>

        <button
          type="button"
          class="icon-btn"
          aria-label="上一首"
          title="上一首"
          :disabled="queue.length === 0"
          @click="playPrev"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">
            <path
              d="M6 5a1 1 0 0 1 1 1v12a1 1 0 1 1-2 0V6a1 1 0 0 1 1-1Zm12.45 1.15a1 1 0 0 1 .55.89v9.92a1 1 0 0 1-1.55.83l-7.5-4.96a1 1 0 0 1 0-1.66l7.5-4.96a1 1 0 0 1 1-.06Z"
            />
          </svg>
        </button>

        <button
          type="button"
          class="play-btn"
          :aria-label="isPlaying ? '暂停' : '播放'"
          :title="isPlaying ? '暂停' : '播放'"
          :disabled="!currentTrack && queue.length === 0"
          @click="togglePlay"
        >
          <svg v-if="!isPlaying" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5.14v14l11-7-11-7Z" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="6.5" y="5" width="4" height="14" rx="1" />
            <rect x="13.5" y="5" width="4" height="14" rx="1" />
          </svg>
        </button>

        <button
          type="button"
          class="icon-btn"
          aria-label="下一首"
          title="下一首"
          :disabled="queue.length === 0"
          @click="playNext"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">
            <path
              d="M18 5a1 1 0 0 0-1 1v12a1 1 0 1 0 2 0V6a1 1 0 0 0-1-1ZM5.55 6.15A1 1 0 0 0 5 7.04v9.92a1 1 0 0 0 1.55.83l7.5-4.96a1 1 0 0 0 0-1.66l-7.5-4.96a1 1 0 0 0-1-.06Z"
            />
          </svg>
        </button>

        <button
          type="button"
          class="icon-btn"
          :class="{ 'is-active': stopAfterCurrent }"
          :aria-label="stopAfterCurrent ? '已开启：播放本音轨后停止' : '播放本音轨后停止'"
          :title="stopAfterCurrent ? '已开启：播放本音轨后停止' : '播放本音轨后停止'"
          @click="toggleStopAfterCurrent"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="4" y="6" width="11" height="12" rx="2" />
            <path d="M19 6v12" />
          </svg>
        </button>
      </div>

      <div class="progress-row">
        <span class="time-label">{{ formatDuration(displayedTime) }}</span>
        <div class="slider-wrap" :style="{ '--progress': `${progressPercent}%` }">
          <input
            type="range"
            class="range-input"
            min="0"
            :max="duration || 0"
            step="0.1"
            :value="displayedTime"
            :disabled="!currentTrack || duration <= 0"
            aria-label="播放进度"
            @input="handleSeekInput"
            @change="handleSeekCommit"
          />
        </div>
        <span class="time-label">{{ formatDuration(duration) }}</span>
      </div>
    </div>

    <!-- Right: Extra Controls & Volume -->
    <div class="player-actions">
      <button
        type="button"
        class="icon-btn"
        :class="{ 'is-active': isQueueOpen }"
        aria-label="播放列表"
        title="播放列表"
        @mousedown.stop
        @click="isQueueOpen = !isQueueOpen"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 6h13" />
          <path d="M3 12h13" />
          <path d="M3 18h9" />
          <path d="M19 10v8" />
          <circle cx="17" cy="18" r="2" />
        </svg>
      </button>

      <div class="volume-control">
        <button
          type="button"
          class="icon-btn"
          :aria-label="isMuted || volume === 0 ? '取消静音' : '静音'"
          :title="isMuted || volume === 0 ? '取消静音' : '静音'"
          @click="toggleMute"
        >
          <svg
            v-if="effectiveVolume === 0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <path d="m22 9-6 6" />
            <path d="m16 9 6 6" />
          </svg>
          <svg
            v-else-if="effectiveVolume < 50"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          </svg>
          <svg
            v-else
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M11 5 6 9H2v6h4l5 4V5Z" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        </button>

        <div class="slider-wrap volume-slider" :style="{ '--progress': `${effectiveVolume}%` }">
          <input
            type="range"
            class="range-input"
            min="0"
            max="100"
            :value="effectiveVolume"
            aria-label="音量"
            @input="handleVolumeChange"
          />
        </div>
      </div>
    </div>

    <NowPlayingOverlay v-model:open="isNowPlayingOpen" />
    <PlayQueuePopover v-model:open="isQueueOpen" />
  </footer>
</template>

<style scoped>
.player-bar {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) minmax(280px, 1.5fr) minmax(180px, 1fr);
  align-items: center;
  gap: 16px;
  height: 76px;
  padding: 0 16px;
  background-color: var(--color-titlebar-bg);
  border-top: 1px solid var(--color-border);
  user-select: none;
  flex-shrink: 0;
}

/* Left: Track info */
.player-track {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.track-cover {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  padding: 0;
  border-radius: 8px;
  background: linear-gradient(135deg, rgba(29, 185, 84, 0.22), rgba(255, 255, 255, 0.06));
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
  overflow: hidden;
  flex-shrink: 0;
  cursor: default;
}

.cover-hover-mask {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(0, 0, 0, 0.45);
  color: #ffffff;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.cover-hover-mask svg {
  width: 18px;
  height: 18px;
}

.track-cover.is-interactive:hover .cover-hover-mask {
  opacity: 1;
}

.track-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.track-cover svg {
  width: 20px;
  height: 20px;
}

.track-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.track-title {
  font-size: 13px;
  font-weight: 600;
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

/* Center: Transport & Progress */
.player-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  max-width: 520px;
  justify-self: center;
}

.transport-controls {
  display: flex;
  align-items: center;
  gap: 14px;
}

.play-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: none;
  border-radius: 50%;
  background-color: var(--color-text);
  color: var(--color-bg);
  cursor: default;
  transition:
    transform 0.15s ease,
    opacity 0.15s ease;
}

.play-btn:hover:not(:disabled) {
  transform: scale(1.06);
}

.play-btn:active:not(:disabled) {
  transform: scale(0.96);
}

.play-btn:disabled {
  opacity: 0.45;
}

.play-btn svg {
  width: 16px;
  height: 16px;
}

.progress-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.time-label {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
  min-width: 34px;
  text-align: center;
}

/* Right: Extra controls & Volume */
.player-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.volume-control {
  display: flex;
  align-items: center;
  gap: 4px;
}

.volume-slider {
  width: 88px;
}

/* Shared icon button */
.icon-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: default;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.icon-btn svg {
  width: 16px;
  height: 16px;
}

.icon-btn:hover:not(:disabled) {
  color: var(--color-text);
  background-color: var(--color-hover);
}

.icon-btn:disabled {
  opacity: 0.4;
}

.icon-btn.is-active {
  color: var(--color-accent);
}

.mode-badge {
  position: absolute;
  top: 3px;
  right: 3px;
  font-size: 8px;
  font-weight: 700;
  line-height: 1;
}

/* Custom Range Slider */
.slider-wrap {
  position: relative;
  flex: 1;
  height: 14px;
  display: flex;
  align-items: center;
}

.slider-wrap::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--color-accent) 0%,
    var(--color-accent) var(--progress, 0%),
    var(--color-slider-track) var(--progress, 0%),
    var(--color-slider-track) 100%
  );
  pointer-events: none;
}

.range-input {
  position: relative;
  width: 100%;
  height: 100%;
  margin: 0;
  appearance: none;
  -webkit-appearance: none;
  background: transparent;
  cursor: default;
}

.range-input::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
  opacity: 0;
  transition:
    opacity 0.15s ease,
    transform 0.15s ease;
}

.slider-wrap:hover .range-input:not(:disabled)::-webkit-slider-thumb,
.range-input:not(:disabled):focus-visible::-webkit-slider-thumb {
  opacity: 1;
}

.range-input:not(:disabled)::-webkit-slider-thumb:hover {
  transform: scale(1.15);
}
</style>
