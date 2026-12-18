<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { usePlaylists } from '../composables/usePlaylists'
import { useSettings } from '../composables/useSettings'
import CreatePlaylistDialog from './CreatePlaylistDialog.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import type { Playlist } from '../api/types'

const route = useRoute()
const router = useRouter()
const isCollapsed = ref(false)

const isPlaylistDialogOpen = ref(false)
const editingPlaylist = ref<Playlist | null>(null)

const isDeleteDialogOpen = ref(false)
const deletingPlaylist = ref<Playlist | null>(null)
const isDeleting = ref(false)
const deleteError = ref('')

const contextMenu = ref<{
  visible: boolean
  x: number
  y: number
  playlist: Playlist | null
}>({
  visible: false,
  x: 0,
  y: 0,
  playlist: null
})

const { playlists, isLoading, errorMessage, loadPlaylists, removePlaylist } = usePlaylists()
const { settings, isLoaded } = useSettings()

const openCreateDialog = (): void => {
  editingPlaylist.value = null
  isPlaylistDialogOpen.value = true
}

const handlePlaylistCreated = (created: Playlist): void => {
  void router.push(`/playlist/${created.id}`)
}

const closeContextMenu = (): void => {
  if (contextMenu.value.visible) {
    contextMenu.value.visible = false
    contextMenu.value.playlist = null
  }
}

const openContextMenu = (event: MouseEvent, playlist: Playlist): void => {
  const menuWidth = 132
  const menuHeight = 76
  const x = Math.min(event.clientX, window.innerWidth - menuWidth - 8)
  const y = Math.min(event.clientY, window.innerHeight - menuHeight - 8)
  contextMenu.value = {
    visible: true,
    x: Math.max(8, x),
    y: Math.max(8, y),
    playlist
  }
}

const handleEditFromMenu = (): void => {
  const target = contextMenu.value.playlist
  closeContextMenu()
  if (!target) return
  editingPlaylist.value = target
  isPlaylistDialogOpen.value = true
}

const handleDeleteFromMenu = (): void => {
  const target = contextMenu.value.playlist
  closeContextMenu()
  if (!target) return
  deletingPlaylist.value = target
  deleteError.value = ''
  isDeleteDialogOpen.value = true
}

const confirmDelete = async (): Promise<void> => {
  const target = deletingPlaylist.value
  if (!target) return

  isDeleting.value = true
  deleteError.value = ''
  try {
    await removePlaylist(target.id)
    isDeleteDialogOpen.value = false
    if (route.name === 'playlist' && route.params.id === String(target.id)) {
      void router.push('/library')
    }
  } catch (error) {
    deleteError.value = error instanceof Error ? error.message : '删除歌单失败'
  } finally {
    isDeleting.value = false
  }
}

const handleGlobalKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape') {
    closeContextMenu()
  }
}

onMounted(() => {
  if (isLoaded.value) {
    void loadPlaylists()
  }
  window.addEventListener('mousedown', closeContextMenu)
  window.addEventListener('blur', closeContextMenu)
  window.addEventListener('keydown', handleGlobalKeydown)
})

onUnmounted(() => {
  window.removeEventListener('mousedown', closeContextMenu)
  window.removeEventListener('blur', closeContextMenu)
  window.removeEventListener('keydown', handleGlobalKeydown)
})

watch([isLoaded, () => settings.value.serverUrl], ([loaded]) => {
  if (loaded) {
    void loadPlaylists()
  }
})

const fixedItems: Array<{
  key: 'library' | 'cd' | 'upload' | 'settings'
  label: string
  to: string
}> = [
  { key: 'library', label: '音乐库', to: '/library' },
  { key: 'cd', label: 'CD播放', to: '/cd' },
  { key: 'upload', label: '上传音乐', to: '/upload' },
  { key: 'settings', label: '设置', to: '/settings' }
]
</script>

<template>
  <aside class="sidebar" :class="{ 'is-collapsed': isCollapsed }" aria-label="侧边导航栏">
    <!-- Top: Fixed Navigation -->
    <div class="sidebar-top">
      <nav class="nav-list" aria-label="主导航">
        <button
          v-for="item in fixedItems"
          :key="item.key"
          type="button"
          class="nav-item"
          :class="{ 'is-active': route.name === item.key }"
          :title="isCollapsed ? item.label : undefined"
          @click="router.push(item.to)"
        >
          <!-- 音乐库 -->
          <svg
            v-if="item.key === 'library'"
            class="nav-icon"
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

          <!-- CD播放 -->
          <svg
            v-else-if="item.key === 'cd'"
            class="nav-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="2.5" />
            <path d="M12 6a6 6 0 0 1 6 6" />
          </svg>

          <!-- 上传音乐 -->
          <svg
            v-else-if="item.key === 'upload'"
            class="nav-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>

          <!-- 设置 -->
          <svg
            v-else
            class="nav-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path
              d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
            />
            <circle cx="12" cy="12" r="3" />
          </svg>

          <span v-if="!isCollapsed" class="nav-label">{{ item.label }}</span>
        </button>
      </nav>
    </div>

    <div class="sidebar-divider" />

    <!-- Bottom: Scrollable User Playlists -->
    <div class="sidebar-bottom">
      <div v-if="!isCollapsed" class="playlist-header">
        <span class="playlist-heading">我的歌单</span>
        <button
          type="button"
          class="add-playlist-btn"
          aria-label="新建歌单"
          title="新建歌单"
          @click="openCreateDialog"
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
            <path d="M12 5v14" />
            <path d="M5 12h14" />
          </svg>
        </button>
      </div>

      <div v-if="isCollapsed" class="playlist-collapsed">
        <button
          type="button"
          class="nav-item"
          :class="{ 'is-active': route.name === 'playlist' }"
          title="我的歌单"
          aria-label="展开我的歌单"
          @click="isCollapsed = false"
        >
          <svg
            class="nav-icon"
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
      </div>

      <div
        v-else
        class="playlist-scroll"
        role="list"
        aria-label="歌单列表"
        @scroll="closeContextMenu"
      >
        <div v-if="isLoading && playlists.length === 0" class="playlist-status">加载中...</div>
        <div v-else-if="errorMessage && playlists.length === 0" class="playlist-status">
          <span class="playlist-error">{{ errorMessage }}</span>
          <button type="button" class="retry-btn" @click="loadPlaylists">重试</button>
        </div>
        <div v-else-if="playlists.length === 0" class="playlist-status">暂无歌单</div>
        <button
          v-for="playlist in playlists"
          :key="playlist.id"
          type="button"
          role="listitem"
          class="nav-item playlist-item"
          :class="{
            'is-active': route.name === 'playlist' && route.params.id === String(playlist.id)
          }"
          @click="router.push(`/playlist/${playlist.id}`)"
          @contextmenu.prevent="openContextMenu($event, playlist)"
        >
          <svg
            class="nav-icon"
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
          <span class="nav-label">{{ playlist.name }}</span>
          <span class="playlist-count">{{ playlist.track_count }}</span>
        </button>
      </div>
    </div>

    <!-- Bottom Footer: Collapse Toggle -->
    <div class="sidebar-footer">
      <button
        type="button"
        class="toggle-btn"
        :aria-label="isCollapsed ? '展开侧边栏' : '收起侧边栏'"
        :title="isCollapsed ? '展开侧边栏' : '收起侧边栏'"
        @click="isCollapsed = !isCollapsed"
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
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16" />
          <path v-if="!isCollapsed" d="m15 10-2 2 2 2" />
          <path v-else d="m13 10 2 2-2 2" />
        </svg>
      </button>
    </div>

    <!-- Playlist Context Menu -->
    <Teleport to="body">
      <div
        v-if="contextMenu.visible"
        class="context-menu"
        role="menu"
        :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
        @mousedown.stop
      >
        <button type="button" class="context-menu-item" role="menuitem" @click="handleEditFromMenu">
          编辑
        </button>
        <button
          type="button"
          class="context-menu-item context-menu-item--danger"
          role="menuitem"
          @click="handleDeleteFromMenu"
        >
          删除
        </button>
      </div>
    </Teleport>

    <CreatePlaylistDialog
      v-model:open="isPlaylistDialogOpen"
      :playlist="editingPlaylist"
      @created="handlePlaylistCreated"
    />

    <ConfirmDialog
      v-model:open="isDeleteDialogOpen"
      title="删除歌单"
      :message="`确定要删除歌单「${deletingPlaylist?.name ?? ''}」吗？歌单内的曲目不会被删除。`"
      confirm-text="删除"
      :loading="isDeleting"
      :error="deleteError"
      @confirm="confirmDelete"
    />
  </aside>
</template>

<style scoped>
.sidebar {
  display: flex;
  flex-direction: column;
  width: 220px;
  height: 100%;
  background-color: var(--color-titlebar-bg);
  border-right: 1px solid var(--color-border);
  user-select: none;
  flex-shrink: 0;
  transition: width 0.2s ease;
  overflow: hidden;
}

.sidebar.is-collapsed {
  width: 64px;
}

/* Top section */
.sidebar-top {
  display: flex;
  flex-direction: column;
  padding: 10px 10px 8px;
  flex-shrink: 0;
}

.sidebar-footer {
  display: flex;
  justify-content: flex-end;
  padding: 6px 10px 8px;
  border-top: 1px solid var(--color-border);
  flex-shrink: 0;
}

.sidebar.is-collapsed .sidebar-footer {
  justify-content: center;
}

.toggle-btn {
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
    background-color 0.15s ease,
    color 0.15s ease;
}

.toggle-btn svg {
  width: 17px;
  height: 17px;
}

.toggle-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.nav-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: default;
  flex-shrink: 0;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.sidebar.is-collapsed .nav-item {
  justify-content: center;
  padding: 0;
}

.nav-item:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.nav-item.is-active {
  background-color: rgba(29, 185, 84, 0.14);
  color: var(--color-accent);
}

.nav-icon {
  width: 17px;
  height: 17px;
  flex-shrink: 0;
}

.nav-label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Divider */
.sidebar-divider {
  height: 1px;
  margin: 4px 12px;
  background-color: var(--color-border);
  flex-shrink: 0;
}

/* Bottom playlists section */
.sidebar-bottom {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  padding: 8px 10px 10px;
}

.playlist-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 6px 8px;
  flex-shrink: 0;
}

.playlist-heading {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--color-text-muted);
}

.add-playlist-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: default;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.add-playlist-btn svg {
  width: 14px;
  height: 14px;
}

.add-playlist-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.playlist-collapsed {
  display: flex;
  flex-direction: column;
}

.playlist-scroll {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding-right: 2px;
}

.playlist-scroll::-webkit-scrollbar {
  width: 4px;
}

.playlist-count {
  margin-left: auto;
  font-size: 11px;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.playlist-status {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  font-size: 12px;
  color: var(--color-text-muted);
}

.playlist-error {
  word-break: break-word;
}

.retry-btn {
  padding: 3px 10px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: transparent;
  color: var(--color-text);
  font-size: 12px;
  cursor: default;
}

.retry-btn:hover {
  background-color: var(--color-hover);
}

.context-menu {
  position: fixed;
  z-index: 120;
  display: flex;
  flex-direction: column;
  min-width: 124px;
  padding: 4px;
  border-radius: 8px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
  user-select: none;
}

.context-menu-item {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 7px 12px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  text-align: left;
  cursor: default;
  transition: background-color 0.12s ease;
}

.context-menu-item:hover {
  background-color: var(--color-hover);
}

.context-menu-item--danger:hover {
  background-color: rgba(225, 29, 72, 0.16);
  color: #f43f5e;
}
</style>
