<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { CdDiscInfo, CdMetadataCandidate, SaveCdMetadataPayload } from '../../../shared/cd'
import { formatDuration } from '../utils/format'

interface EditableTrack {
  trackNumber: number
  title: string
  artist: string
  startLsn: number
  sectors: number
  duration: number
}

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  disc: CdDiscInfo | null
}>()

const emit = defineEmits<{
  saved: [disc: CdDiscInfo]
}>()

const keywordInput = ref('')
const candidates = ref<CdMetadataCandidate[]>([])
const selectedReleaseId = ref<string | null>(null)
const loadingReleaseId = ref<string | null>(null)
const isSearching = ref(false)
const hasSearched = ref(false)
const searchMode = ref<'discid' | 'keyword'>('discid')
const searchError = ref('')

const formTitle = ref('')
const formArtist = ref('')
const formReleaseDate = ref('')
const formTracks = ref<EditableTrack[]>([])
const formSource = ref<'musicbrainz' | 'cdtext' | 'manual'>('manual')
const selectedCoverReleaseId = ref<string | undefined>(undefined)
const selectedCoverPreviewUrl = ref('')
const useCandidateCover = ref(true)
const previewCoverFailed = ref(false)

const isSaving = ref(false)
const saveError = ref('')
const pointerDownOnBackdrop = ref(false)

const displayedCoverUrl = computed(() => {
  if (previewCoverFailed.value) return ''
  if (selectedCoverReleaseId.value && useCandidateCover.value && selectedCoverPreviewUrl.value) {
    return selectedCoverPreviewUrl.value
  }
  return props.disc?.coverUrl || ''
})

function initFormFromDisc(disc: CdDiscInfo): void {
  formTitle.value = disc.title
  formArtist.value = disc.artist
  formReleaseDate.value = disc.releaseDate
  formSource.value = disc.source
  selectedCoverReleaseId.value = undefined
  selectedCoverPreviewUrl.value = ''
  useCandidateCover.value = true
  previewCoverFailed.value = false
  formTracks.value = disc.tracks.map((track) => ({
    trackNumber: track.trackNumber,
    title: track.title,
    artist: track.artist,
    startLsn: track.startLsn,
    sectors: track.sectors,
    duration: track.duration
  }))
}

watch(open, (isOpen) => {
  if (!isOpen || !props.disc) return
  initFormFromDisc(props.disc)
  keywordInput.value = ''
  candidates.value = []
  selectedReleaseId.value = null
  loadingReleaseId.value = null
  hasSearched.value = false
  searchError.value = ''
  saveError.value = ''
  void handleSearchByDiscId()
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

function applyCandidateToForm(candidate: CdMetadataCandidate): void {
  formTitle.value = candidate.title || formTitle.value
  formArtist.value = candidate.artist || formArtist.value
  formReleaseDate.value = candidate.releaseDate || ''
  formSource.value = 'musicbrainz'
  selectedCoverReleaseId.value = candidate.releaseId
  selectedCoverPreviewUrl.value = candidate.coverPreviewUrl
  useCandidateCover.value = true
  previewCoverFailed.value = false

  if (candidate.tracks.length > 0) {
    const byNumber = new Map(candidate.tracks.map((t) => [t.trackNumber, t]))
    formTracks.value = formTracks.value.map((track, idx) => {
      const matched = byNumber.get(track.trackNumber) ?? candidate.tracks[idx]
      if (!matched) return track
      return {
        ...track,
        title: matched.title || track.title,
        artist: matched.artist || candidate.artist || track.artist
      }
    })
  }
}

async function handleSelectCandidate(candidate: CdMetadataCandidate): Promise<void> {
  if (!props.disc || loadingReleaseId.value) return
  selectedReleaseId.value = candidate.releaseId
  searchError.value = ''

  if (candidate.tracks.length > 0) {
    applyCandidateToForm(candidate)
    return
  }

  loadingReleaseId.value = candidate.releaseId
  try {
    const detailed = await window.api.cd.fetchReleaseDetail(
      candidate.releaseId,
      props.disc.discId,
      props.disc.tracks.length
    )
    const idx = candidates.value.findIndex((item) => item.releaseId === candidate.releaseId)
    if (idx !== -1) {
      candidates.value[idx] = detailed
    }
    if (selectedReleaseId.value === candidate.releaseId) {
      applyCandidateToForm(detailed)
    }
  } catch (error) {
    console.error('[CD Metadata] 获取候选发行版曲目详情失败:', error)
    searchError.value = error instanceof Error ? error.message : '获取候选发行版曲目详情失败'
  } finally {
    loadingReleaseId.value = null
  }
}

async function handleSearchByDiscId(): Promise<void> {
  if (!props.disc || isSearching.value) return
  isSearching.value = true
  searchMode.value = 'discid'
  searchError.value = ''
  hasSearched.value = true
  try {
    const list = await window.api.cd.searchMetadata(props.disc.discId, props.disc.tracks.length)
    candidates.value = list
    selectedReleaseId.value = null
    if (list.length === 1) {
      await handleSelectCandidate(list[0])
    }
  } catch (error) {
    console.error('[CD Metadata] 按 DiscID 查询失败:', error)
    candidates.value = []
    searchError.value = error instanceof Error ? error.message : '按 DiscID 查询失败'
  } finally {
    isSearching.value = false
  }
}

async function handleSearchByKeyword(): Promise<void> {
  if (!props.disc || isSearching.value) return
  const keyword = keywordInput.value.trim()
  if (!keyword) {
    await handleSearchByDiscId()
    return
  }
  isSearching.value = true
  searchMode.value = 'keyword'
  searchError.value = ''
  hasSearched.value = true
  try {
    const list = await window.api.cd.searchMetadata(
      props.disc.discId,
      props.disc.tracks.length,
      keyword
    )
    candidates.value = list
    selectedReleaseId.value = null
  } catch (error) {
    console.error('[CD Metadata] 关键词搜索失败:', error)
    candidates.value = []
    searchError.value = error instanceof Error ? error.message : '关键词搜索失败'
  } finally {
    isSearching.value = false
  }
}

function applyAlbumArtistToAllTracks(): void {
  const artist = formArtist.value.trim()
  formTracks.value = formTracks.value.map((track) => ({
    ...track,
    artist
  }))
}

function handleToggleCandidateCover(): void {
  previewCoverFailed.value = false
}

async function handleSave(): Promise<void> {
  if (!props.disc || isSaving.value) return
  isSaving.value = true
  saveError.value = ''

  const payload: SaveCdMetadataPayload = {
    discId: props.disc.discId,
    drivePath: props.disc.drivePath,
    title: formTitle.value.trim() || '未知专辑',
    artist: formArtist.value.trim(),
    releaseDate: formReleaseDate.value.trim(),
    source: selectedReleaseId.value ? formSource.value : 'manual',
    coverReleaseId:
      selectedCoverReleaseId.value && useCandidateCover.value
        ? selectedCoverReleaseId.value
        : undefined,
    keepExistingCover: !(selectedCoverReleaseId.value && useCandidateCover.value),
    tracks: formTracks.value.map((track) => ({
      trackNumber: track.trackNumber,
      title: track.title.trim() || `Track ${String(track.trackNumber).padStart(2, '0')}`,
      artist: track.artist.trim(),
      startLsn: track.startLsn,
      sectors: track.sectors,
      duration: track.duration
    }))
  }

  try {
    const updated = await window.api.cd.saveMetadata(payload)
    open.value = false
    emit('saved', updated)
  } catch (error) {
    console.error('[CD Metadata] 保存光盘信息失败:', error)
    saveError.value = error instanceof Error ? error.message : '保存光盘信息失败'
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && disc"
      class="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cd-meta-dialog-title"
      @mousedown="handleBackdropMouseDown"
      @click="handleBackdropClick"
      @keydown.esc="close"
    >
      <div class="dialog-panel">
        <header class="dialog-header">
          <div class="header-left">
            <h2 id="cd-meta-dialog-title">查询与编辑光盘信息</h2>
            <span class="disc-id-badge" :title="`MusicBrainz DiscID: ${disc.discId}`">
              DiscID: {{ disc.discId }}
            </span>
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

        <form class="search-bar" @submit.prevent="handleSearchByKeyword">
          <input
            v-model="keywordInput"
            type="text"
            class="field-input"
            placeholder="输入专辑名或艺术家关键词搜索 MusicBrainz（留空则按 DiscID 精确查询）"
            :disabled="isSearching"
          />
          <button type="submit" class="primary-btn" :disabled="isSearching">
            {{ isSearching && searchMode === 'keyword' ? '搜索中...' : '关键词搜索' }}
          </button>
          <button
            type="button"
            class="ghost-btn"
            :disabled="isSearching"
            @click="handleSearchByDiscId"
          >
            {{ isSearching && searchMode === 'discid' ? '查询中...' : '按 DiscID 查询' }}
          </button>
        </form>

        <p v-if="searchError" class="error-text">{{ searchError }}</p>

        <div class="dialog-body">
          <!-- Left: Candidate Releases -->
          <section class="candidates-pane">
            <div class="pane-head">
              <span>候选发行版</span>
              <span v-if="candidates.length > 0" class="pane-count"
                >{{ candidates.length }} 个</span
              >
            </div>

            <div class="candidates-scroll">
              <div v-if="isSearching" class="pane-status">
                正在查询 MusicBrainz...
                <br />
                （已启用 1 次/秒 限流保护）
              </div>
              <div v-else-if="hasSearched && candidates.length === 0" class="pane-status">
                未找到匹配的发行版，可尝试使用关键词搜索或在右侧手动编辑
              </div>
              <button
                v-for="item in candidates"
                :key="item.releaseId"
                type="button"
                class="candidate-item"
                :class="{ 'is-active': item.releaseId === selectedReleaseId }"
                :disabled="loadingReleaseId !== null"
                @click="handleSelectCandidate(item)"
              >
                <div class="candidate-top">
                  <span class="candidate-title" :title="item.title">{{ item.title }}</span>
                  <span
                    v-if="loadingReleaseId === item.releaseId"
                    class="candidate-badge is-loading"
                  >
                    加载中...
                  </span>
                  <span
                    v-else-if="item.trackCount > 0"
                    class="candidate-badge"
                    :class="{ 'is-match': item.trackCount === disc.tracks.length }"
                  >
                    {{ item.trackCount }} 首
                  </span>
                </div>
                <span class="candidate-artist" :title="item.artist">
                  {{ item.artist || '未知艺术家' }}
                </span>
                <div class="candidate-meta">
                  <span>{{ item.releaseDate || '未知日期' }}</span>
                  <span v-if="item.country">{{ item.country }}</span>
                </div>
              </button>
            </div>
          </section>

          <!-- Right: Fine-tuning Form -->
          <section class="editor-pane">
            <div class="album-editor">
              <div class="cover-preview">
                <img
                  v-if="displayedCoverUrl"
                  :src="displayedCoverUrl"
                  :alt="formTitle"
                  class="cover-preview-img"
                  @error="previewCoverFailed = true"
                />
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

              <div class="album-fields">
                <label class="field-row">
                  <span class="field-label">专辑</span>
                  <input
                    v-model="formTitle"
                    type="text"
                    class="field-input field-input--sm"
                    placeholder="专辑名称"
                    :disabled="isSaving"
                  />
                </label>

                <div class="field-pair">
                  <label class="field-row">
                    <span class="field-label">艺术家</span>
                    <input
                      v-model="formArtist"
                      type="text"
                      class="field-input field-input--sm"
                      placeholder="专辑艺术家"
                      :disabled="isSaving"
                    />
                  </label>

                  <label class="field-row field-row--date">
                    <span class="field-label">日期</span>
                    <input
                      v-model="formReleaseDate"
                      type="text"
                      class="field-input field-input--sm"
                      placeholder="YYYY-MM-DD"
                      :disabled="isSaving"
                    />
                  </label>
                </div>

                <label v-if="selectedCoverReleaseId" class="cover-toggle">
                  <input
                    v-model="useCandidateCover"
                    type="checkbox"
                    :disabled="isSaving"
                    @change="handleToggleCandidateCover"
                  />
                  <span>保存时同步下载候选发行版封面（若可用）</span>
                </label>
              </div>
            </div>

            <div class="tracks-editor">
              <div class="pane-head">
                <span>音轨微调（{{ formTracks.length }} 首）</span>
                <button
                  type="button"
                  class="text-action-btn"
                  :disabled="isSaving || !formArtist.trim()"
                  @click="applyAlbumArtistToAllTracks"
                >
                  统一填充专辑艺术家
                </button>
              </div>

              <div class="tracks-scroll">
                <div v-for="track in formTracks" :key="track.trackNumber" class="track-edit-row">
                  <span class="track-edit-num">
                    {{ String(track.trackNumber).padStart(2, '0') }}
                  </span>
                  <input
                    v-model="track.title"
                    type="text"
                    class="field-input field-input--xs"
                    placeholder="曲目名称"
                    :disabled="isSaving"
                  />
                  <input
                    v-model="track.artist"
                    type="text"
                    class="field-input field-input--xs"
                    placeholder="艺术家"
                    :disabled="isSaving"
                  />
                  <span class="track-edit-duration">{{ formatDuration(track.duration) }}</span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <p v-if="saveError" class="error-text">{{ saveError }}</p>

        <footer class="dialog-footer">
          <span class="source-hint">
            MusicBrainz 请求已限流 ≤ 1 次/秒，保存后将写入本地数据库
          </span>
          <div class="footer-actions">
            <button type="button" class="ghost-btn" :disabled="isSaving" @click="close">
              取消
            </button>
            <button
              type="button"
              class="primary-btn"
              :disabled="isSaving || loadingReleaseId !== null"
              @click="handleSave"
            >
              {{ isSaving ? '保存中...' : '保存光盘信息' }}
            </button>
          </div>
        </footer>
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
  gap: 12px;
  width: 100%;
  max-width: 920px;
  height: min(650px, 88vh);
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
  gap: 12px;
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.dialog-header h2 {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text);
  white-space: nowrap;
}

.disc-id-badge {
  padding: 2px 8px;
  border-radius: 6px;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
  flex-shrink: 0;
}

.dialog-close svg {
  width: 12px;
  height: 12px;
}

.dialog-close:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.search-bar {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.field-input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
}

.field-input--sm {
  height: 30px;
  padding: 0 10px;
  font-size: 12px;
}

.field-input--xs {
  height: 28px;
  padding: 0 8px;
  font-size: 12px;
  border-radius: 6px;
}

.field-input:focus {
  border-color: var(--color-accent);
}

.dialog-body {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 12px;
  flex: 1;
  min-height: 0;
}

.candidates-pane,
.editor-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-radius: 10px;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  overflow: hidden;
}

.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border);
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.pane-count {
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.candidates-scroll {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-height: 0;
  padding: 6px;
  overflow-y: auto;
  overflow-x: hidden;
}

.pane-status {
  padding: 20px 12px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-muted);
  text-align: center;
}

.candidate-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--color-text);
  text-align: left;
  flex-shrink: 0;
  cursor: default;
  transition:
    background-color 0.12s ease,
    border-color 0.12s ease;
}

.candidate-item:hover:not(:disabled) {
  background-color: var(--color-hover);
}

.candidate-item.is-active {
  background-color: var(--color-accent-soft);
  border-color: var(--color-accent);
}

.candidate-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.candidate-title {
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.candidate-badge {
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  background-color: var(--color-hover);
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.candidate-badge.is-match {
  background-color: var(--color-accent-soft);
  color: var(--color-accent);
}

.candidate-badge.is-loading {
  color: var(--color-accent);
}

.candidate-artist {
  font-size: 12px;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.candidate-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: var(--color-text-muted);
}

.album-editor {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px;
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.cover-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 76px;
  height: 76px;
  border-radius: 8px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  color: var(--color-accent);
  overflow: hidden;
  flex-shrink: 0;
}

.cover-preview-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cover-preview svg {
  width: 32px;
  height: 32px;
}

.album-fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.field-pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 150px;
  gap: 8px;
}

.field-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.field-label {
  width: 40px;
  font-size: 12px;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.field-row--date .field-label {
  width: 30px;
}

.cover-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--color-text-muted);
}

.tracks-editor {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.text-action-btn {
  border: none;
  background: transparent;
  color: var(--color-accent);
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

.text-action-btn:hover:not(:disabled) {
  text-decoration: underline;
}

.text-action-btn:disabled {
  opacity: 0.45;
}

.tracks-scroll {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  min-height: 0;
  padding: 8px 12px;
  overflow-y: auto;
  overflow-x: hidden;
}

.track-edit-row {
  display: grid;
  grid-template-columns: 26px minmax(0, 1.3fr) minmax(0, 1fr) 44px;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.track-edit-num {
  font-size: 12px;
  color: var(--color-text-muted);
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.track-edit-duration {
  font-size: 11px;
  color: var(--color-text-muted);
  text-align: right;
  font-variant-numeric: tabular-nums;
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
  padding: 0 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: default;
  white-space: nowrap;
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
}
</style>
