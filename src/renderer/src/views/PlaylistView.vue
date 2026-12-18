<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  addTrackToPlaylist,
  ApiError,
  deleteTrack,
  fetchPlaylistDetail,
  getCoverUrl,
  removeTrackFromPlaylist,
  reorderPlaylistTracks
} from '../api/client'
import type { Playlist, PlaylistDetail, Track } from '../api/types'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import EditTrackDialog from '../components/EditTrackDialog.vue'
import TrackContextMenu from '../components/TrackContextMenu.vue'
import { usePlayer } from '../composables/usePlayer'
import { usePlaylists } from '../composables/usePlaylists'
import { useSettings } from '../composables/useSettings'
import { useToast } from '../composables/useToast'
import { useTrackSelection } from '../composables/useTrackSelection'
import { formatAudioFormat, formatBitrate, formatDuration, formatTrackMeta } from '../utils/format'

const route = useRoute()
const { settings, isLoaded } = useSettings()
const { playlists, loadPlaylists } = usePlaylists()
const { currentTrack, playFromList, syncUpdatedTrack, removeTracksFromQueue } = usePlayer()
const { showToast } = useToast()

const playlist = ref<PlaylistDetail | null>(null)
const isLoading = ref(false)
const errorMessage = ref('')
const isBatchBusy = ref(false)

const playlistTracks = computed(() => playlist.value?.tracks ?? [])

const {
  selectedCount,
  isAllSelected,
  isSelected,
  clearSelection,
  toggleOne,
  toggleSelectAll,
  resolveContextTargets
} = useTrackSelection(playlistTracks)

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

const draggingIndex = ref<number | null>(null)
const dropTarget = ref<{ index: number; position: 'above' | 'below' } | null>(null)
const isReordering = ref(false)

const playlistId = computed(() => {
  const parsed = Number(route.params.id)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
})

const playlistCoverUrl = computed(() => {
  const firstWithCover = playlist.value?.tracks.find((track) => Boolean(track.cover_hash))
  return firstWithCover?.cover_hash ? getCoverUrl(firstWithCover.cover_hash) : ''
})

const deleteConfirmMessage = computed(() => {
  if (deletingTracks.value.length <= 1) {
    return `确定要从音乐库永久删除「${deletingTracks.value[0]?.title ?? ''}」吗？该操作将同时删除音频文件并从所有歌单中移除。`
  }
  return `确定要从音乐库永久删除选中的 ${deletingTracks.value.length} 首曲目吗？该操作将同时删除音频文件并从所有歌单中移除。`
})

async function loadDetail(): Promise<void> {
  clearSelection()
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
  if (playlist.value) {
    playlist.value.tracks = playlist.value.tracks.map((item) =>
      item.hash === updated.hash ? updated : item
    )
  }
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

async function removeTracksBatch(targets: Track[]): Promise<void> {
  const current = playlist.value
  if (!current || targets.length === 0 || isBatchBusy.value) return

  isBatchBusy.value = true
  const removedHashes = new Set<string>()
  let failed = 0

  try {
    for (const track of targets) {
      try {
        await removeTrackFromPlaylist(current.id, track.hash)
        removedHashes.add(track.hash)
      } catch {
        failed += 1
      }
    }

    if (removedHashes.size > 0) {
      current.tracks = current.tracks.filter((item) => !removedHashes.has(item.hash))
      current.track_count = current.tracks.length
      void loadPlaylists()
      clearSelection()
    }

    if (targets.length === 1) {
      if (removedHashes.size === 1) {
        showToast('已从歌单移除', 'success')
      } else {
        showToast('从歌单移除失败', 'error')
      }
      return
    }

    if (failed === 0) {
      showToast(`已从歌单移除 ${removedHashes.size} 首曲目`, 'success')
    } else {
      showToast(`已移除 ${removedHashes.size} 首，${failed} 首失败`, 'error')
    }
  } finally {
    isBatchBusy.value = false
  }
}

async function handleRemoveFromPlaylistMenu(): Promise<void> {
  const targets = [...contextMenu.value.targets]
  closeContextMenu()
  await removeTracksBatch(targets)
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
  const current = playlist.value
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
      if (current) {
        current.tracks = current.tracks.filter((item) => !deletedHashes.has(item.hash))
        current.track_count = current.tracks.length
      }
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

function handleDragStart(event: DragEvent, index: number): void {
  if (isReordering.value) {
    event.preventDefault()
    return
  }
  closeContextMenu()
  draggingIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

function handleDragOver(event: DragEvent, index: number): void {
  if (draggingIndex.value === null) return
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'move'
  }
  const el = event.currentTarget as HTMLElement | null
  if (!el) return
  const rect = el.getBoundingClientRect()
  const position = event.clientY < rect.top + rect.height / 2 ? 'above' : 'below'
  dropTarget.value = { index, position }
}

function handleDragLeave(index: number): void {
  if (dropTarget.value?.index === index) {
    dropTarget.value = null
  }
}

function handleDragEnd(): void {
  draggingIndex.value = null
  dropTarget.value = null
}

async function handleDrop(index: number): Promise<void> {
  const fromIndex = draggingIndex.value
  const current = playlist.value
  const target = dropTarget.value

  draggingIndex.value = null
  dropTarget.value = null

  if (fromIndex === null || !current || !target) return

  let insertIndex = target.position === 'above' ? index : index + 1
  if (fromIndex < insertIndex) {
    insertIndex -= 1
  }
  if (fromIndex === insertIndex) return

  const previousTracks = [...current.tracks]
  const nextTracks = [...current.tracks]
  const [moved] = nextTracks.splice(fromIndex, 1)
  nextTracks.splice(insertIndex, 0, moved)

  current.tracks = nextTracks
  isReordering.value = true
  try {
    const updated = await reorderPlaylistTracks(
      current.id,
      nextTracks.map((t) => t.hash)
    )
    playlist.value = updated
  } catch (error) {
    current.tracks = previousTracks
    showToast(error instanceof Error ? error.message : '更新排序失败', 'error')
  } finally {
    isReordering.value = false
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
        <div class="playlist-cover">
          <img
            v-if="playlistCoverUrl"
            :src="playlistCoverUrl"
            :alt="playlist.name"
            class="playlist-cover-img"
          />
          <svg
            v-else
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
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
        </div>
        <div class="playlist-info">
          <span class="playlist-tag">歌单</span>
          <h1>{{ playlist.name }}</h1>
          <p class="playlist-meta">{{ playlist.track_count }} 首曲目</p>
        </div>
      </header>

      <div v-if="playlist.tracks.length === 0" class="state-box">该歌单暂无曲目</div>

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
            v-for="(track, index) in playlist.tracks"
            :key="track.hash"
            class="track-row"
            :class="{
              'is-selected': isSelected(track.hash),
              'is-playing': currentTrack?.hash === track.hash,
              'is-dragging': draggingIndex === index,
              'drop-above':
                dropTarget?.index === index &&
                dropTarget.position === 'above' &&
                draggingIndex !== index,
              'drop-below':
                dropTarget?.index === index &&
                dropTarget.position === 'below' &&
                draggingIndex !== index
            }"
            draggable="true"
            @dblclick="playFromList(playlist.tracks, track.hash)"
            @contextmenu.prevent="openContextMenu($event, track)"
            @dragstart="handleDragStart($event, index)"
            @dragover.prevent="handleDragOver($event, index)"
            @dragleave="handleDragLeave(index)"
            @drop.prevent="handleDrop(index)"
            @dragend="handleDragEnd"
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
        mode="playlist"
        :current-playlist-id="playlist.id"
        :selected-count="contextMenu.targets.length"
        @close="closeContextMenu"
        @edit="handleEditFromMenu"
        @add-to-playlist="handleAddToPlaylistFromMenu"
        @remove-from-playlist="handleRemoveFromPlaylistMenu"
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
    </template>
  </section>
</template>

<style scoped>
.playlist-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  height: 100%;
  padding: 28px 32px 24px;
  overflow: hidden;
  user-select: none;
}

.playlist-header {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-shrink: 0;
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
  overflow: hidden;
  flex-shrink: 0;
}

.playlist-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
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
  transition:
    background-color 0.12s ease,
    opacity 0.12s ease;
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

.track-row.is-dragging {
  opacity: 0.45;
}

.track-row.drop-above {
  box-shadow: inset 0 2px 0 var(--color-accent);
}

.track-row.drop-below {
  box-shadow: inset 0 -2px 0 var(--color-accent);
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

.retry-btn {
  padding: 6px 14px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  cursor: default;
}

.retry-btn:hover {
  background-color: var(--color-hover);
}
</style>
