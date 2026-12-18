<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { addTrackToPlaylist, ApiError, deleteTrack, fetchTracks, getCoverUrl } from '../api/client'
import type { Playlist, Track } from '../api/types'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import EditTrackDialog from '../components/EditTrackDialog.vue'
import TrackContextMenu from '../components/TrackContextMenu.vue'
import { usePlayer } from '../composables/usePlayer'
import { usePlaylists } from '../composables/usePlaylists'
import { useSettings } from '../composables/useSettings'
import { useToast } from '../composables/useToast'
import { useTrackSelection } from '../composables/useTrackSelection'
import { formatAudioFormat, formatBitrate, formatDuration, formatTrackMeta } from '../utils/format'

const router = useRouter()
const { settings, isLoaded } = useSettings()
const { loadPlaylists } = usePlaylists()
const { currentTrack, playFromList, syncUpdatedTrack, removeTracksFromQueue } = usePlayer()
const { showToast } = useToast()

const tracks = ref<Track[]>([])
const isLoading = ref(false)
const errorMessage = ref('')
const searchQuery = ref('')
const isBatchBusy = ref(false)

const filteredTracks = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase()
  if (!keyword) return tracks.value

  return tracks.value.filter((track) => {
    const title = track.title.toLowerCase()
    const artist = track.artist.toLowerCase()
    const album = (track.album ?? '').toLowerCase()
    return title.includes(keyword) || artist.includes(keyword) || album.includes(keyword)
  })
})

const {
  selectedCount,
  isAllSelected,
  isSelected,
  clearSelection,
  toggleOne,
  toggleSelectAll,
  resolveContextTargets
} = useTrackSelection(filteredTracks)

const contextMenu = ref<{
  visible: boolean
  x: number
  y: number
  targets: Track[]
}>({
  visible: false,
  x: 0,
  y: 0,
  targets: []
})

const isEditDialogOpen = ref(false)
const editingTrack = ref<Track | null>(null)

const isDeleteDialogOpen = ref(false)
const deletingTracks = ref<Track[]>([])
const isDeleting = ref(false)
const deleteError = ref('')

const deleteConfirmMessage = computed(() => {
  if (deletingTracks.value.length <= 1) {
    return `确定要从音乐库永久删除「${deletingTracks.value[0]?.title ?? ''}」吗？该操作将同时删除音频文件并从所有歌单中移除。`
  }
  return `确定要从音乐库永久删除选中的 ${deletingTracks.value.length} 首曲目吗？该操作将同时删除音频文件并从所有歌单中移除。`
})

const countText = computed(() => {
  if (searchQuery.value.trim()) {
    return `匹配 ${filteredTracks.value.length} / ${tracks.value.length} 首曲目`
  }
  return `共 ${tracks.value.length} 首曲目`
})

async function loadTracks(): Promise<void> {
  isLoading.value = true
  errorMessage.value = ''
  try {
    tracks.value = await fetchTracks()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载音乐库失败'
  } finally {
    isLoading.value = false
  }
}

function openContextMenu(event: MouseEvent, track: Track): void {
  contextMenu.value = {
    visible: true,
    x: event.clientX,
    y: event.clientY,
    targets: resolveContextTargets(track)
  }
}

function closeContextMenu(): void {
  contextMenu.value.visible = false
  contextMenu.value.targets = []
}

function handleEditFromMenu(): void {
  const target = contextMenu.value.targets[0]
  closeContextMenu()
  if (!target) return
  editingTrack.value = target
  isEditDialogOpen.value = true
}

function handleTrackUpdated(updated: Track): void {
  tracks.value = tracks.value.map((item) => (item.hash === updated.hash ? updated : item))
  syncUpdatedTrack(updated)
  showToast('已保存曲目信息', 'success')
}

async function addTracksToPlaylistBatch(targetPlaylist: Playlist, targets: Track[]): Promise<void> {
  if (targets.length === 0 || isBatchBusy.value) return
  isBatchBusy.value = true
  let added = 0
  let skipped = 0
  let failed = 0

  try {
    for (const track of targets) {
      try {
        await addTrackToPlaylist(targetPlaylist.id, track.hash)
        added += 1
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) {
          skipped += 1
        } else {
          failed += 1
        }
      }
    }

    if (added > 0) {
      void loadPlaylists()
    }

    if (targets.length === 1) {
      if (added === 1) {
        showToast(`已添加到「${targetPlaylist.name}」`, 'success')
      } else if (skipped === 1) {
        showToast(`该曲目已在「${targetPlaylist.name}」中`, 'info')
      } else {
        showToast('添加到歌单失败', 'error')
      }
      return
    }

    const parts: string[] = []
    if (added > 0) parts.push(`成功添加 ${added} 首`)
    if (skipped > 0) parts.push(`${skipped} 首已在歌单中`)
    if (failed > 0) parts.push(`${failed} 首失败`)
    showToast(
      `「${targetPlaylist.name}」：${parts.join('，')}`,
      failed > 0 && added === 0 ? 'error' : 'success'
    )
  } finally {
    isBatchBusy.value = false
  }
}

async function handleAddToPlaylistFromMenu(targetPlaylist: Playlist): Promise<void> {
  const targets = [...contextMenu.value.targets]
  closeContextMenu()
  await addTracksToPlaylistBatch(targetPlaylist, targets)
}

function handleDeleteFromMenu(): void {
  const targets = [...contextMenu.value.targets]
  closeContextMenu()
  if (targets.length === 0) return
  deletingTracks.value = targets
  deleteError.value = ''
  isDeleteDialogOpen.value = true
}

function handleClearSelectionFromMenu(): void {
  closeContextMenu()
  clearSelection()
}

async function confirmDeleteTracks(): Promise<void> {
  const targets = [...deletingTracks.value]
  if (targets.length === 0) return

  isDeleting.value = true
  deleteError.value = ''
  const deletedHashes = new Set<string>()
  let lastError = ''

  try {
    for (const track of targets) {
      try {
        await deleteTrack(track.hash)
        deletedHashes.add(track.hash)
      } catch (error) {
        lastError = error instanceof Error ? error.message : '删除曲目失败'
      }
    }

    if (deletedHashes.size > 0) {
      tracks.value = tracks.value.filter((item) => !deletedHashes.has(item.hash))
      removeTracksFromQueue(deletedHashes)
      void loadPlaylists()
      clearSelection()
    }

    if (deletedHashes.size === targets.length) {
      isDeleteDialogOpen.value = false
      showToast(
        targets.length === 1 ? '已从音乐库删除' : `已从音乐库删除 ${deletedHashes.size} 首曲目`,
        'success'
      )
    } else {
      deleteError.value =
        lastError || `部分曲目删除失败（已删除 ${deletedHashes.size}/${targets.length}）`
    }
  } finally {
    isDeleting.value = false
  }
}

watch(
  [isLoaded, () => settings.value.serverUrl],
  ([loaded]) => {
    if (loaded) {
      void loadTracks()
    }
  },
  { immediate: true }
)
</script>

<template>
  <section class="library-page">
    <header class="library-header">
      <div class="library-title-group">
        <h1>音乐库</h1>
        <span class="library-count">{{ countText }}</span>
      </div>

      <div class="library-toolbar">
        <div class="search-box">
          <svg
            class="search-icon"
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
          <input
            v-model="searchQuery"
            type="text"
            class="search-input"
            placeholder="搜索曲名、艺术家或专辑..."
            aria-label="搜索音乐库"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="clear-btn"
            aria-label="清除搜索"
            title="清除搜索"
            @click="searchQuery = ''"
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
        </div>

        <button type="button" class="primary-btn" @click="router.push('/upload')">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span>上传音乐</span>
        </button>
      </div>
    </header>

    <div v-if="isLoading" class="state-box">正在加载音乐库...</div>

    <div v-else-if="errorMessage" class="state-box">
      <p>{{ errorMessage }}</p>
      <button type="button" class="ghost-btn" @click="loadTracks">重新加载</button>
    </div>

    <div v-else-if="tracks.length === 0" class="state-box">
      <p>音乐库暂无曲目</p>
      <button type="button" class="primary-btn" @click="router.push('/upload')">上传音乐</button>
    </div>

    <div v-else-if="filteredTracks.length === 0" class="state-box">
      <p>未找到与「{{ searchQuery.trim() }}」匹配的曲目</p>
      <button type="button" class="ghost-btn" @click="searchQuery = ''">清除搜索</button>
    </div>

    <div v-else class="track-table" :class="{ 'has-selection': selectedCount > 0 }">
      <div class="track-row track-row--head">
        <span class="col-index">
          <input
            type="checkbox"
            class="row-checkbox"
            :checked="isAllSelected"
            :indeterminate="selectedCount > 0 && !isAllSelected"
            aria-label="全选"
            @change="toggleSelectAll"
          />
        </span>
        <span class="col-title">曲目</span>
        <span class="col-quality">音质</span>
        <span class="col-duration">时长</span>
      </div>

      <div class="track-list-scroll">
        <div
          v-for="(track, index) in filteredTracks"
          :key="track.hash"
          class="track-row"
          :class="{
            'is-selected': isSelected(track.hash),
            'is-playing': currentTrack?.hash === track.hash
          }"
          @dblclick="playFromList(filteredTracks, track.hash)"
          @contextmenu.prevent="openContextMenu($event, track)"
        >
          <span class="col-index" @dblclick.stop>
            <span class="index-num">{{ index + 1 }}</span>
            <input
              type="checkbox"
              class="row-checkbox row-checkbox--item"
              :checked="isSelected(track.hash)"
              :aria-label="`选择 ${track.title}`"
              @click="toggleOne(track.hash, index, $event.shiftKey)"
            />
          </span>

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
              <span class="track-artist">{{ formatTrackMeta(track) }}</span>
            </div>
          </div>

          <div class="col-quality">
            <span class="format-badge">{{ formatAudioFormat(track.mime_type) }}</span>
            <span v-if="formatBitrate(track.bitrate)" class="bitrate-text">
              {{ formatBitrate(track.bitrate) }}
            </span>
          </div>

          <span class="col-duration">{{ formatDuration(track.duration) }}</span>
        </div>
      </div>
    </div>

    <TrackContextMenu
      :visible="contextMenu.visible"
      :x="contextMenu.x"
      :y="contextMenu.y"
      mode="library"
      :selected-count="contextMenu.targets.length"
      @close="closeContextMenu"
      @edit="handleEditFromMenu"
      @add-to-playlist="handleAddToPlaylistFromMenu"
      @delete-from-library="handleDeleteFromMenu"
      @clear-selection="handleClearSelectionFromMenu"
    />

    <EditTrackDialog
      v-model:open="isEditDialogOpen"
      :track="editingTrack"
      @updated="handleTrackUpdated"
    />

    <ConfirmDialog
      v-model:open="isDeleteDialogOpen"
      title="从音乐库删除"
      :message="deleteConfirmMessage"
      confirm-text="删除"
      :loading="isDeleting"
      :error="deleteError"
      @confirm="confirmDeleteTracks"
    />
  </section>
</template>

<style scoped>
.library-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  height: 100%;
  padding: 28px 32px 24px;
  overflow: hidden;
  user-select: none;
}

.library-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  flex-shrink: 0;
}

.library-title-group {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.library-title-group h1 {
  font-size: 22px;
  font-weight: 600;
  color: var(--color-text);
}

.library-count {
  font-size: 13px;
  color: var(--color-text-muted);
}

.library-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
}

.search-box {
  position: relative;
  display: flex;
  align-items: center;
  width: 260px;
}

.search-icon {
  position: absolute;
  left: 11px;
  width: 15px;
  height: 15px;
  color: var(--color-text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  height: 36px;
  padding: 0 30px 0 34px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background-color: var(--color-surface);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
  transition: border-color 0.15s ease;
}

.search-input::placeholder {
  color: var(--color-text-muted);
}

.search-input:focus {
  border-color: var(--color-accent);
}

.clear-btn {
  position: absolute;
  right: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: default;
}

.clear-btn svg {
  width: 10px;
  height: 10px;
}

.clear-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.primary-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border: none;
  border-radius: 8px;
  background-color: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  cursor: default;
  flex-shrink: 0;
  transition: opacity 0.15s ease;
}

.primary-btn svg {
  width: 15px;
  height: 15px;
}

.primary-btn:hover {
  opacity: 0.9;
}

.ghost-btn {
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  cursor: default;
}

.ghost-btn:hover {
  background-color: var(--color-hover);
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

.track-row.is-selected {
  background-color: var(--color-accent-soft);
}

.track-row.is-playing .track-name,
.track-row.is-playing .index-num {
  color: var(--color-accent);
}

.col-index {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.row-checkbox {
  width: 15px;
  height: 15px;
  accent-color: var(--color-accent);
  cursor: default;
}

.row-checkbox--item {
  display: none;
}

.track-table.has-selection .index-num,
.track-row:hover .index-num {
  display: none;
}

.track-table.has-selection .row-checkbox--item,
.track-row:hover .row-checkbox--item {
  display: block;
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

.col-quality {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--color-text-muted);
}

.format-badge {
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  flex-shrink: 0;
}

.bitrate-text {
  font-size: 12px;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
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
</style>
