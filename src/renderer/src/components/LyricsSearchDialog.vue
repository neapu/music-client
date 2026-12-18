<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { saveTrackLyrics, searchOnlineLyrics, type OnlineLyricsResult } from '../api/client'
import type { Track } from '../api/types'
import { formatDuration } from '../utils/format'

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  track: Track | null
  currentLyrics: string
}>()

const emit = defineEmits<{
  saved: [lyrics: string]
}>()

const activeTab = ref<'search' | 'manual'>('search')
const queryInput = ref('')
const searchInputRef = ref<HTMLInputElement | null>(null)
const results = ref<OnlineLyricsResult[]>([])
const selectedId = ref<number | null>(null)
const isSearching = ref(false)
const searchError = ref('')
const hasSearched = ref(false)

const manualText = ref('')
const isSaving = ref(false)
const saveError = ref('')
const pointerDownOnBackdrop = ref(false)

const selectedResult = computed(
  () => results.value.find((item) => item.id === selectedId.value) ?? null
)

const selectedLyricsContent = computed(() => {
  if (!selectedResult.value) return ''
  return (selectedResult.value.syncedLyrics || selectedResult.value.plainLyrics || '').trim()
})

watch(open, async (isOpen) => {
  if (!isOpen || !props.track) return
  activeTab.value = 'search'
  queryInput.value = [props.track.title, props.track.artist].filter(Boolean).join(' ').trim()
  manualText.value = props.currentLyrics
  results.value = []
  selectedId.value = null
  searchError.value = ''
  saveError.value = ''
  hasSearched.value = false

  await nextTick()
  searchInputRef.value?.focus()
  if (queryInput.value) {
    void handleSearch()
  }
})

const close = (): void => {
  if (isSaving.value) return
  open.value = false
}

const handleBackdropMouseDown = (event: MouseEvent): void => {
  pointerDownOnBackdrop.value = event.target === event.currentTarget
}

const handleBackdropClick = (event: MouseEvent): void => {
  if (pointerDownOnBackdrop.value && event.target === event.currentTarget) {
    close()
  }
  pointerDownOnBackdrop.value = false
}

async function handleSearch(): Promise<void> {
  const q = queryInput.value.trim()
  if (!q || isSearching.value) return

  isSearching.value = true
  searchError.value = ''
  hasSearched.value = true
  try {
    const list = await searchOnlineLyrics(q)
    results.value = list
    selectedId.value = list[0]?.id ?? null
  } catch (error) {
    results.value = []
    selectedId.value = null
    searchError.value = error instanceof Error ? error.message : '搜索歌词失败'
  } finally {
    isSearching.value = false
  }
}

async function persistLyrics(track: Track, lyrics: string): Promise<void> {
  if (track.cdMeta) {
    await window.api.cd.saveLyrics(track.cdMeta.discId, track.cdMeta.trackNumber, lyrics)
  } else {
    await saveTrackLyrics(track.hash, lyrics)
  }
}

async function handleApplySelected(): Promise<void> {
  if (!props.track || !selectedLyricsContent.value || isSaving.value) return

  isSaving.value = true
  saveError.value = ''
  try {
    await persistLyrics(props.track, selectedLyricsContent.value)
    open.value = false
    emit('saved', selectedLyricsContent.value)
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : '保存歌词失败'
  } finally {
    isSaving.value = false
  }
}

async function handleSaveManual(): Promise<void> {
  if (!props.track || isSaving.value) return
  const trimmed = manualText.value.trim()
  if (!trimmed) {
    saveError.value = '歌词内容不能为空'
    return
  }

  isSaving.value = true
  saveError.value = ''
  try {
    await persistLyrics(props.track, trimmed)
    open.value = false
    emit('saved', trimmed)
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : '保存歌词失败'
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lyrics-dialog-title"
      @mousedown="handleBackdropMouseDown"
      @click="handleBackdropClick"
      @keydown.esc="close"
    >
      <div class="dialog-panel">
        <header class="dialog-header">
          <div class="header-left">
            <h2 id="lyrics-dialog-title">歌词管理</h2>
            <div class="tab-group" role="tablist">
              <button
                type="button"
                role="tab"
                class="tab-btn"
                :class="{ 'is-active': activeTab === 'search' }"
                :aria-selected="activeTab === 'search'"
                @click="activeTab = 'search'"
              >
                在线搜索
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                :class="{ 'is-active': activeTab === 'manual' }"
                :aria-selected="activeTab === 'manual'"
                @click="activeTab = 'manual'"
              >
                手动编辑
              </button>
            </div>
          </div>

          <button
            type="button"
            class="dialog-close"
            aria-label="关闭"
            :disabled="isSaving"
            @click="close"
          >
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path
                d="M2.5 2.5l7 7M9.5 2.5l-7 7"
                stroke="currentColor"
                stroke-width="1.3"
                stroke-linecap="round"
              />
            </svg>
          </button>
        </header>

        <!-- Online Search Tab -->
        <div v-if="activeTab === 'search'" class="search-tab">
          <form class="search-form" @submit.prevent="handleSearch">
            <input
              ref="searchInputRef"
              v-model="queryInput"
              type="text"
              class="field-input"
              placeholder="输入歌名、歌手关键词搜索歌词..."
              :disabled="isSearching"
            />
            <button type="submit" class="primary-btn" :disabled="isSearching || !queryInput.trim()">
              {{ isSearching ? '搜索中...' : '搜索' }}
            </button>
          </form>

          <p v-if="searchError" class="error-text">{{ searchError }}</p>

          <div class="search-body">
            <div class="results-pane">
              <div v-if="isSearching" class="pane-status">正在搜索在线歌词...</div>
              <div v-else-if="hasSearched && results.length === 0" class="pane-status">
                未找到匹配的歌词，可尝试精简关键词或切换至「手动编辑」
              </div>
              <button
                v-for="item in results"
                :key="item.id"
                type="button"
                class="result-item"
                :class="{ 'is-active': item.id === selectedId }"
                @click="selectedId = item.id"
              >
                <div class="result-top">
                  <span class="result-title">{{ item.trackName }}</span>
                  <span class="result-badge" :class="{ 'is-synced': Boolean(item.syncedLyrics) }">
                    {{ item.syncedLyrics ? '同步' : '纯文本' }}
                  </span>
                </div>
                <div class="result-meta">
                  <span class="result-artist">
                    {{ item.artistName }}{{ item.albumName ? ` · ${item.albumName}` : '' }}
                  </span>
                  <span v-if="item.duration > 0" class="result-duration">
                    {{ formatDuration(item.duration) }}
                  </span>
                </div>
              </button>
            </div>

            <div class="preview-pane">
              <div v-if="!selectedLyricsContent" class="pane-status">选择左侧结果预览歌词</div>
              <pre v-else class="lyrics-preview">{{ selectedLyricsContent }}</pre>
            </div>
          </div>

          <p v-if="saveError" class="error-text">{{ saveError }}</p>

          <footer class="dialog-footer">
            <span class="source-hint">数据来源：LRCLIB</span>
            <div class="footer-actions">
              <button type="button" class="ghost-btn" :disabled="isSaving" @click="close">
                取消
              </button>
              <button
                type="button"
                class="primary-btn"
                :disabled="isSaving || !selectedLyricsContent"
                @click="handleApplySelected"
              >
                {{ isSaving ? '保存中...' : '应用并保存' }}
              </button>
            </div>
          </footer>
        </div>

        <!-- Manual Edit Tab -->
        <div v-else class="manual-tab">
          <textarea
            v-model="manualText"
            class="manual-textarea"
            placeholder="在此粘贴或编辑 LRC 同步歌词 / 纯文本歌词，例如：&#10;[00:12.00]第一句歌词"
            :disabled="isSaving"
          />

          <p v-if="saveError" class="error-text">{{ saveError }}</p>

          <footer class="dialog-footer">
            <span class="source-hint">支持标准 LRC 时间标签（[mm:ss.xx]）或纯文本</span>
            <div class="footer-actions">
              <button type="button" class="ghost-btn" :disabled="isSaving" @click="close">
                取消
              </button>
              <button
                type="button"
                class="primary-btn"
                :disabled="isSaving || !manualText.trim()"
                @click="handleSaveManual"
              >
                {{ isSaving ? '保存中...' : '保存歌词' }}
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 150;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background-color: rgba(0, 0, 0, 0.58);
  backdrop-filter: blur(4px);
}

.dialog-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 720px;
  height: min(560px, 84vh);
  padding: 20px;
  border-radius: 14px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.42);
  user-select: none;
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.dialog-header h2 {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text);
}

.tab-group {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
}

.tab-btn {
  padding: 4px 12px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

.tab-btn.is-active {
  background-color: var(--color-surface);
  color: var(--color-text);
}

.dialog-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: default;
}

.dialog-close svg {
  width: 12px;
  height: 12px;
}

.dialog-close:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.search-tab,
.manual-tab {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
  min-height: 0;
}

.search-form {
  display: flex;
  gap: 10px;
  flex-shrink: 0;
}

.field-input {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
}

.field-input:focus {
  border-color: var(--color-accent);
}

.search-body {
  display: grid;
  grid-template-columns: minmax(220px, 0.95fr) minmax(0, 1.05fr);
  gap: 12px;
  flex: 1;
  min-height: 0;
}

.results-pane,
.preview-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  border-radius: 10px;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  padding: 6px;
}

.pane-status {
  padding: 18px 12px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-text-muted);
  text-align: center;
}

.result-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-text);
  text-align: left;
  flex-shrink: 0;
  cursor: default;
  transition: background-color 0.12s ease;
}

.result-item:hover {
  background-color: var(--color-hover);
}

.result-item.is-active {
  background-color: var(--color-accent-soft);
}

.result-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.result-title {
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result-badge {
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  background-color: var(--color-hover);
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.result-badge.is-synced {
  background-color: var(--color-accent-soft);
  color: var(--color-accent);
}

.result-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--color-text-muted);
}

.result-artist {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result-duration {
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.lyrics-preview {
  padding: 8px 10px;
  font-family: inherit;
  font-size: 12px;
  line-height: 1.7;
  color: var(--color-text);
  white-space: pre-wrap;
  word-break: break-word;
  user-select: text;
}

.manual-textarea {
  flex: 1;
  min-height: 0;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.6;
  resize: none;
  outline: none;
}

.manual-textarea:focus {
  border-color: var(--color-accent);
}

.error-text {
  font-size: 12px;
  color: #f43f5e;
  flex-shrink: 0;
}

.dialog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}

.source-hint {
  font-size: 12px;
  color: var(--color-text-muted);
}

.footer-actions {
  display: flex;
  gap: 10px;
}

.ghost-btn,
.primary-btn {
  height: 34px;
  padding: 0 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: default;
}

.ghost-btn {
  border: 1px solid var(--color-border);
  background: transparent;
  color: var(--color-text-muted);
}

.ghost-btn:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.primary-btn {
  border: none;
  background-color: var(--color-accent);
  color: #ffffff;
  font-weight: 600;
}

.primary-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.ghost-btn:disabled,
.primary-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>
