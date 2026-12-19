<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { deleteTrackLyrics, fetchTrackLyrics, getCoverUrl, saveTrackLyrics } from '../api/client'
import type { Track } from '../api/types'
import { usePlayer } from '../composables/usePlayer'
import { useSettings } from '../composables/useSettings'
import { useToast } from '../composables/useToast'
import {
  formatAudioFormat,
  formatBitDepth,
  formatBitrate,
  formatCodecLabel,
  formatCodecWithContainer,
  formatSampleRate,
  formatTrackMeta,
  getAudioQualityTier
} from '../utils/format'
import {
  buildBilingualLrc,
  convertLyricsToSimplified,
  findActiveLineIndex,
  isAlreadyTranslated,
  parseLrc,
  stripLyricsTranslation
} from '../utils/lrc'
import LyricsEditorDialog from './LyricsEditorDialog.vue'
import LyricsSearchDialog from './LyricsSearchDialog.vue'

const open = defineModel<boolean>('open', { default: false })

const { currentTrack, currentTime, seek } = usePlayer()
const { settings, backgroundUrl } = useSettings()
const { showToast } = useToast()

const rawLyrics = ref('')
const isLoadingLyrics = ref(false)
const isConverting = ref(false)
const isTranslating = ref(false)
const isClearingTranslation = ref(false)
const lyricsError = ref('')
const isSearchDialogOpen = ref(false)
const isEditorDialogOpen = ref(false)
const lyricsScrollRef = ref<HTMLDivElement | null>(null)
const lineRefs = ref<Array<HTMLElement | null>>([])

let loadToken = 0
let userScrolling = false
let userScrollTimer: ReturnType<typeof setTimeout> | null = null

const coverUrl = computed(() => {
  if (!currentTrack.value) return ''
  if (currentTrack.value.coverUrl) return currentTrack.value.coverUrl
  return currentTrack.value.cover_hash ? getCoverUrl(currentTrack.value.cover_hash) : ''
})

const qualityTier = computed(() =>
  currentTrack.value ? getAudioQualityTier(currentTrack.value) : null
)

const primaryCodecBadge = computed(() => {
  const track = currentTrack.value
  if (!track) return ''
  return formatCodecLabel(track.codec, track.mime_type)
})

const containerBadge = computed(() => {
  const track = currentTrack.value
  if (!track) return ''
  const container = formatAudioFormat(track.mime_type)
  const codec = primaryCodecBadge.value
  if (
    !container ||
    container === 'AUDIO' ||
    codec.toUpperCase().includes(container.toUpperCase())
  ) {
    return ''
  }
  return container
})

interface QualitySpecItem {
  label: string
  value: string
}

const qualitySpecs = computed<QualitySpecItem[]>(() => {
  const track = currentTrack.value
  if (!track) return []

  const items: QualitySpecItem[] = []
  const codecText = formatCodecWithContainer(track.codec, track.mime_type)
  if (codecText) {
    items.push({ label: '编码格式', value: codecText })
  }
  const bitrateText = formatBitrate(track.bitrate)
  if (bitrateText) {
    items.push({ label: '码率', value: bitrateText })
  }
  const sampleRateText = formatSampleRate(track.sample_rate)
  if (sampleRateText) {
    items.push({ label: '采样率', value: sampleRateText })
  }
  const bitDepthText = formatBitDepth(track.bits_per_sample)
  if (bitDepthText) {
    items.push({ label: '位深', value: bitDepthText })
  }
  return items
})

const parsedLyrics = computed(() => parseLrc(rawLyrics.value))
const hasLyrics = computed(() => parsedLyrics.value.lines.length > 0)
const alreadyTranslated = computed(() => isAlreadyTranslated(rawLyrics.value, parsedLyrics.value))

const activeLineIndex = computed(() => {
  if (!parsedLyrics.value.hasTimestamps) return -1
  return findActiveLineIndex(parsedLyrics.value.lines, currentTime.value)
})

async function loadLyricsForTrack(track: Track): Promise<void> {
  const token = ++loadToken
  isLoadingLyrics.value = true
  lyricsError.value = ''
  rawLyrics.value = ''
  lineRefs.value = []

  try {
    const text = track.cdMeta
      ? await window.api.cd.getLyrics(track.cdMeta.discId, track.cdMeta.trackNumber)
      : await fetchTrackLyrics(track.hash)
    if (token !== loadToken) return
    rawLyrics.value = text ?? ''
  } catch (error) {
    if (token !== loadToken) return
    lyricsError.value = error instanceof Error ? error.message : '加载歌词失败'
  } finally {
    if (token === loadToken) {
      isLoadingLyrics.value = false
    }
  }
}

async function saveLyricsForTrack(track: Track, lyrics: string): Promise<void> {
  if (track.cdMeta) {
    await window.api.cd.saveLyrics(track.cdMeta.discId, track.cdMeta.trackNumber, lyrics)
  } else {
    await saveTrackLyrics(track.hash, lyrics)
  }
}

function scrollActiveLineIntoCenter(behavior: 'smooth' | 'auto' = 'smooth'): void {
  if (userScrolling || activeLineIndex.value < 0) return
  const container = lyricsScrollRef.value
  const lineEl = lineRefs.value[activeLineIndex.value]
  if (!container || !lineEl) return

  const targetTop = lineEl.offsetTop - container.clientHeight / 2 + lineEl.clientHeight / 2
  container.scrollTo({
    top: Math.max(0, targetTop),
    behavior
  })
}

function handleUserScroll(): void {
  userScrolling = true
  if (userScrollTimer !== null) {
    clearTimeout(userScrollTimer)
  }
  userScrollTimer = setTimeout(() => {
    userScrolling = false
    userScrollTimer = null
  }, 3000)
}

function handleLineClick(time: number | null): void {
  if (time === null) return
  userScrolling = false
  seek(time)
}

function handleLyricsSaved(nextLyrics: string): void {
  rawLyrics.value = nextLyrics
  lyricsError.value = ''
  showToast('歌词已保存', 'success')
  void nextTick(() => {
    scrollActiveLineIntoCenter('auto')
  })
}

async function handleDeleteLyrics(): Promise<void> {
  const track = currentTrack.value
  if (!track) return
  try {
    if (track.cdMeta) {
      await window.api.cd.deleteLyrics(track.cdMeta.discId, track.cdMeta.trackNumber)
    } else {
      await deleteTrackLyrics(track.hash)
    }
    rawLyrics.value = ''
    showToast('已删除歌词', 'success')
  } catch (error) {
    showToast(error instanceof Error ? error.message : '删除歌词失败', 'error')
  }
}

async function handleConvertToSimplified(): Promise<void> {
  const track = currentTrack.value
  if (!track || !rawLyrics.value || isConverting.value || isTranslating.value) return

  const simplified = convertLyricsToSimplified(rawLyrics.value)
  if (simplified === rawLyrics.value) {
    showToast('当前歌词已是简体', 'info')
    return
  }

  isConverting.value = true
  try {
    await saveLyricsForTrack(track, simplified)
    if (currentTrack.value?.hash === track.hash) {
      rawLyrics.value = simplified
    }
    showToast('已转换为简体并保存', 'success')
  } catch (error) {
    showToast(error instanceof Error ? error.message : '繁转简保存失败', 'error')
  } finally {
    isConverting.value = false
  }
}

async function handleClearTranslation(): Promise<void> {
  const track = currentTrack.value
  if (!track || !rawLyrics.value || !alreadyTranslated.value || isClearingTranslation.value) return

  const stripped = stripLyricsTranslation(rawLyrics.value)
  if (!stripped) {
    showToast('当前歌词仅包含译文或格式异常，无法清除翻译', 'error')
    return
  }

  const targetHash = track.hash
  isClearingTranslation.value = true
  try {
    await saveLyricsForTrack(track, stripped)
    if (currentTrack.value?.hash === targetHash) {
      rawLyrics.value = stripped
      void nextTick(() => {
        scrollActiveLineIntoCenter('auto')
      })
    }
    showToast('已清除译文，可重新编辑或翻译', 'success')
  } catch (error) {
    showToast(error instanceof Error ? error.message : '清除译文失败', 'error')
  } finally {
    isClearingTranslation.value = false
  }
}

async function handleTranslateLyrics(): Promise<void> {
  const track = currentTrack.value
  if (!track || !hasLyrics.value || alreadyTranslated.value || isTranslating.value) return

  if (!settings.value.llmApiKey.trim()) {
    showToast('请先在「设置 - AI 歌词翻译」中配置 API Key', 'error')
    return
  }

  const parsedSnapshot = parsedLyrics.value
  const sourceLines = parsedSnapshot.lines.map((line) => line.texts[0] ?? '')
  const targetHash = track.hash

  isTranslating.value = true
  try {
    const translations = await window.api.lyrics.translate(sourceLines, {
      title: track.title,
      artist: track.artist
    })
    const bilingual = buildBilingualLrc(parsedSnapshot, translations)
    await saveLyricsForTrack(track, bilingual)
    if (currentTrack.value?.hash === targetHash) {
      rawLyrics.value = bilingual
      void nextTick(() => {
        scrollActiveLineIntoCenter('auto')
      })
    }
    showToast('歌词翻译完成并已保存', 'success')
  } catch (error) {
    showToast(error instanceof Error ? error.message : '翻译歌词失败', 'error')
  } finally {
    isTranslating.value = false
  }
}

function handleKeydown(event: KeyboardEvent): void {
  if (
    event.key === 'Escape' &&
    open.value &&
    !isSearchDialogOpen.value &&
    !isEditorDialogOpen.value
  ) {
    open.value = false
  }
}

watch(
  () => currentTrack.value?.hash,
  () => {
    const track = currentTrack.value
    if (!track) {
      rawLyrics.value = ''
      open.value = false
      return
    }
    void loadLyricsForTrack(track)
  },
  { immediate: true }
)

watch([activeLineIndex, open], ([index, isOpen]) => {
  if (isOpen && index >= 0) {
    void nextTick(() => {
      scrollActiveLineIntoCenter('smooth')
    })
  }
})

watch(open, (isOpen) => {
  if (isOpen && activeLineIndex.value >= 0) {
    userScrolling = false
    void nextTick(() => {
      scrollActiveLineIntoCenter('auto')
    })
  }
})

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  if (userScrollTimer !== null) {
    clearTimeout(userScrollTimer)
  }
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="now-playing">
      <section v-if="open && currentTrack" class="now-playing-sheet" aria-label="播放页">
        <!-- Reused App Background Layer -->
        <div
          v-if="backgroundUrl"
          class="np-bg-layer"
          :style="{
            backgroundImage: `url('${backgroundUrl}')`,
            filter: `blur(${settings.backgroundBlur}px)`,
            opacity: settings.backgroundOpacity / 100
          }"
          aria-hidden="true"
        />

        <div class="np-inner">
          <header class="np-topbar">
            <button
              type="button"
              class="topbar-btn"
              aria-label="收起播放页"
              title="收起播放页"
              @click="open = false"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
              <span>收起</span>
            </button>

            <div class="topbar-actions">
              <button
                v-if="hasLyrics"
                type="button"
                class="topbar-btn"
                :disabled="isConverting || isTranslating"
                @click="handleConvertToSimplified"
              >
                {{ isConverting ? '转换中...' : '繁转简' }}
              </button>

              <button
                v-if="hasLyrics && alreadyTranslated"
                type="button"
                class="topbar-btn"
                :disabled="isTranslating || isConverting || isClearingTranslation"
                @click="handleClearTranslation"
              >
                {{ isClearingTranslation ? '清除中...' : '清除翻译' }}
              </button>

              <button
                v-if="hasLyrics && !alreadyTranslated"
                type="button"
                class="topbar-btn"
                :disabled="isTranslating || isConverting || isClearingTranslation"
                @click="handleTranslateLyrics"
              >
                {{ isTranslating ? '翻译中...' : '翻译歌词' }}
              </button>

              <button
                type="button"
                class="topbar-btn"
                :disabled="isTranslating || isConverting"
                @click="isEditorDialogOpen = true"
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
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
                <span>编辑歌词</span>
              </button>

              <button
                type="button"
                class="topbar-btn"
                :disabled="isTranslating"
                @click="isSearchDialogOpen = true"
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
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <span>搜索歌词</span>
              </button>

              <button
                v-if="rawLyrics"
                type="button"
                class="topbar-btn topbar-btn--danger"
                :disabled="isTranslating || isConverting"
                @click="handleDeleteLyrics"
              >
                删除歌词
              </button>
            </div>
          </header>

          <div class="np-content">
            <!-- Left: Cover & Track Info -->
            <div class="np-left">
              <div class="np-cover">
                <img
                  v-if="coverUrl"
                  :src="coverUrl"
                  :alt="currentTrack.title"
                  class="np-cover-img"
                />
                <div v-else class="np-cover-placeholder" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.4"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                  </svg>
                </div>
              </div>

              <div class="np-meta">
                <h1 class="np-title" :title="currentTrack.title">{{ currentTrack.title }}</h1>
                <p class="np-subtitle" :title="formatTrackMeta(currentTrack)">
                  {{ formatTrackMeta(currentTrack) }}
                </p>
                <div
                  v-if="primaryCodecBadge || qualityTier || qualitySpecs.length > 0"
                  class="np-quality-card"
                  aria-label="音频质量详情"
                >
                  <div class="quality-card-head">
                    <div class="quality-head-left">
                      <span v-if="primaryCodecBadge" class="quality-badge">
                        {{ primaryCodecBadge }}
                      </span>
                      <span v-if="containerBadge" class="quality-container-tag">
                        {{ containerBadge }}
                      </span>
                    </div>
                    <span
                      v-if="qualityTier"
                      class="quality-tier"
                      :class="`quality-tier--${qualityTier.variant}`"
                    >
                      {{ qualityTier.label }}
                    </span>
                  </div>

                  <div v-if="qualitySpecs.length > 0" class="quality-specs-grid">
                    <div v-for="spec in qualitySpecs" :key="spec.label" class="quality-spec-item">
                      <span class="quality-spec-label">{{ spec.label }}</span>
                      <span class="quality-spec-value" :title="spec.value">{{ spec.value }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Right: Synced Lyrics -->
            <div class="np-right">
              <div v-if="isLoadingLyrics" class="lyrics-empty">正在加载歌词...</div>

              <div v-else-if="lyricsError" class="lyrics-empty">
                <p>{{ lyricsError }}</p>
                <button type="button" class="action-btn" @click="loadLyricsForTrack(currentTrack)">
                  重试
                </button>
              </div>

              <div v-else-if="parsedLyrics.lines.length === 0" class="lyrics-empty">
                <p>暂无歌词</p>
                <div class="lyrics-empty-actions">
                  <button type="button" class="action-btn" @click="isSearchDialogOpen = true">
                    在线搜索歌词
                  </button>
                  <button type="button" class="action-btn" @click="isEditorDialogOpen = true">
                    编辑 / 打轴歌词
                  </button>
                </div>
              </div>

              <div
                v-else
                ref="lyricsScrollRef"
                class="lyrics-scroll"
                @wheel.passive="handleUserScroll"
              >
                <div class="lyrics-spacer" />
                <div
                  v-for="(line, index) in parsedLyrics.lines"
                  :key="index"
                  :ref="
                    (el) => {
                      lineRefs[index] = el as HTMLElement | null
                    }
                  "
                  class="lyric-line"
                  :class="{
                    'is-active': index === activeLineIndex,
                    'is-clickable': line.time !== null
                  }"
                  @click="handleLineClick(line.time)"
                >
                  <p
                    v-for="(text, subIndex) in line.texts"
                    :key="subIndex"
                    class="lyric-text"
                    :class="subIndex === 0 ? 'lyric-text--original' : 'lyric-text--translation'"
                  >
                    {{ text }}
                  </p>
                </div>
                <div class="lyrics-spacer" />
              </div>
            </div>
          </div>
        </div>

        <LyricsSearchDialog
          v-model:open="isSearchDialogOpen"
          :track="currentTrack"
          :current-lyrics="rawLyrics"
          @saved="handleLyricsSaved"
        />

        <LyricsEditorDialog
          v-model:open="isEditorDialogOpen"
          :track="currentTrack"
          :current-lyrics="rawLyrics"
          @saved="handleLyricsSaved"
        />
      </section>
    </Transition>
  </Teleport>
</template>

<style scoped>
.now-playing-sheet {
  position: fixed;
  top: 40px;
  right: 0;
  bottom: 76px;
  left: 0;
  z-index: 110;
  background-color: var(--color-bg);
  color: var(--color-text);
  overflow: hidden;
  user-select: none;
}

.now-playing-enter-active,
.now-playing-leave-active {
  transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1);
}

.now-playing-enter-from,
.now-playing-leave-to {
  transform: translateY(100%);
}

.np-bg-layer {
  position: absolute;
  inset: -48px;
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  pointer-events: none;
  z-index: 0;
}

.np-inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  padding: 18px 36px 24px;
}

.np-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.topbar-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background-color: var(--color-surface);
  color: var(--color-text);
  font-size: 13px;
  backdrop-filter: blur(12px);
  cursor: default;
  transition: background-color 0.15s ease;
}

.topbar-btn svg {
  width: 15px;
  height: 15px;
}

.topbar-btn:hover:not(:disabled) {
  background-color: var(--color-hover);
}

.topbar-btn:disabled {
  opacity: 0.55;
}

.topbar-btn--done {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.topbar-btn--danger:hover:not(:disabled) {
  background-color: rgba(225, 29, 72, 0.16);
  color: #f43f5e;
}

.np-content {
  display: grid;
  grid-template-columns: minmax(260px, 42%) minmax(0, 58%);
  gap: 40px;
  flex: 1;
  min-height: 0;
  align-items: center;
  padding-top: 12px;
}

/* Left column */
.np-left {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  min-width: 0;
}

.np-cover {
  width: min(276px, 30vw, 38vh);
  aspect-ratio: 1;
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background-color: var(--color-surface);
  box-shadow: 0 22px 54px rgba(0, 0, 0, 0.36);
}

.np-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.np-cover-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--color-text-muted);
}

.np-cover-placeholder svg {
  width: 64px;
  height: 64px;
}

.np-meta {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  max-width: 340px;
  text-align: center;
}

.np-title {
  width: 100%;
  font-size: 21px;
  font-weight: 700;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.np-subtitle {
  width: 100%;
  font-size: 14px;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.np-quality-card {
  width: 100%;
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--color-border);
  background-color: var(--color-surface);
  backdrop-filter: blur(12px);
  display: flex;
  flex-direction: column;
  gap: 9px;
  text-align: left;
}

.quality-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.quality-head-left {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.quality-badge {
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.quality-container-tag {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-muted);
}

.quality-tier {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
}

.quality-tier--hires {
  background-color: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(245, 158, 11, 0.42);
  color: #f59e0b;
}

.quality-tier--lossless {
  background-color: var(--color-accent-soft);
  border: 1px solid color-mix(in srgb, var(--color-accent) 42%, transparent);
  color: var(--color-accent);
}

.quality-tier--lossy {
  background-color: var(--color-hover);
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
}

.quality-specs-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border);
}

.quality-spec-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.quality-spec-label {
  font-size: 11px;
  color: var(--color-text-muted);
  line-height: 1.2;
}

.quality-spec-value {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Right column: Lyrics */
.np-right {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  min-width: 0;
}

.lyrics-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  flex: 1;
  font-size: 15px;
  color: var(--color-text-muted);
}

.lyrics-empty-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.action-btn {
  height: 36px;
  padding: 0 18px;
  border: none;
  border-radius: 8px;
  background-color: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  cursor: default;
}

.action-btn:hover {
  opacity: 0.9;
}

.lyrics-scroll {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 0 20px;
  mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    #000000 12%,
    #000000 88%,
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    #000000 12%,
    #000000 88%,
    transparent 100%
  );
}

.lyrics-spacer {
  height: 38%;
}

.lyric-line {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 14px;
  border-radius: 10px;
  color: var(--color-text-muted);
  font-size: 16px;
  line-height: 1.55;
  transition:
    color 0.2s ease,
    font-size 0.2s ease,
    background-color 0.15s ease,
    opacity 0.2s ease;
  opacity: 0.72;
}

.lyric-line.is-clickable:hover {
  background-color: var(--color-hover);
  opacity: 1;
}

.lyric-line.is-active {
  color: var(--color-text);
  font-size: 19px;
  font-weight: 600;
  opacity: 1;
}

.lyric-line.is-active .lyric-text--original {
  color: var(--color-accent);
}

.lyric-text {
  word-break: break-word;
}

.lyric-text--translation {
  font-size: 0.84em;
  font-weight: 400;
  color: var(--color-text-muted);
}

.lyric-line.is-active .lyric-text--translation {
  color: var(--color-text);
  opacity: 0.88;
}
</style>
