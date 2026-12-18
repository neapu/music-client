<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { Playlist } from '../api/types'
import { usePlaylists } from '../composables/usePlaylists'

const props = defineProps<{
  visible: boolean
  x: number
  y: number
  mode: 'library' | 'playlist'
  currentPlaylistId?: number | null
  selectedCount?: number
}>()

const isBatch = computed(() => (props.selectedCount ?? 1) > 1)

const emit = defineEmits<{
  close: []
  edit: []
  addToPlaylist: [playlist: Playlist]
  removeFromPlaylist: []
  deleteFromLibrary: []
  clearSelection: []
}>()

const { playlists } = usePlaylists()
const showSubmenu = ref(false)
let closeSubmenuTimer: ReturnType<typeof setTimeout> | null = null

const cancelCloseSubmenu = (): void => {
  if (closeSubmenuTimer !== null) {
    clearTimeout(closeSubmenuTimer)
    closeSubmenuTimer = null
  }
}

const openSubmenu = (): void => {
  cancelCloseSubmenu()
  showSubmenu.value = true
}

const scheduleCloseSubmenu = (): void => {
  cancelCloseSubmenu()
  closeSubmenuTimer = setTimeout(() => {
    showSubmenu.value = false
    closeSubmenuTimer = null
  }, 160)
}

const hideSubmenuImmediately = (): void => {
  cancelCloseSubmenu()
  showSubmenu.value = false
}

const MENU_WIDTH = 160
const SUBMENU_WIDTH = 176

const menuPosition = computed(() => {
  const menuHeight = props.mode === 'playlist' ? 160 : 124
  const left = Math.max(8, Math.min(props.x, window.innerWidth - MENU_WIDTH - 8))
  const top = Math.max(8, Math.min(props.y, window.innerHeight - menuHeight - 8))
  return { left, top }
})

const submenuOnLeft = computed(() => {
  return menuPosition.value.left + MENU_WIDTH + SUBMENU_WIDTH > window.innerWidth - 8
})

watch(
  () => props.visible,
  (visible) => {
    if (!visible) {
      hideSubmenuImmediately()
    }
  }
)

const handleGlobalClose = (): void => {
  if (props.visible) {
    emit('close')
  }
}

const handleKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape' && props.visible) {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('mousedown', handleGlobalClose)
  window.addEventListener('blur', handleGlobalClose)
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  cancelCloseSubmenu()
  window.removeEventListener('mousedown', handleGlobalClose)
  window.removeEventListener('blur', handleGlobalClose)
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="context-menu"
      role="menu"
      :style="{ left: `${menuPosition.left}px`, top: `${menuPosition.top}px` }"
      @mousedown.stop
    >
      <div v-if="isBatch" class="menu-header">已选 {{ selectedCount }} 首曲目</div>

      <button
        v-if="!isBatch"
        type="button"
        class="menu-item"
        role="menuitem"
        @mouseenter="hideSubmenuImmediately"
        @click="emit('edit')"
      >
        编辑
      </button>

      <div
        class="submenu-trigger-wrap"
        @mouseenter="openSubmenu"
        @mouseleave="scheduleCloseSubmenu"
      >
        <button
          type="button"
          class="menu-item menu-item--submenu"
          role="menuitem"
          aria-haspopup="menu"
          :aria-expanded="showSubmenu"
        >
          <span>添加到歌单</span>
          <svg
            class="submenu-arrow"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M4.5 2.5 8 6l-3.5 3.5" />
          </svg>
        </button>

        <div
          v-if="showSubmenu"
          class="submenu-wrap"
          :class="{ 'submenu-wrap--left': submenuOnLeft }"
          @mouseenter="openSubmenu"
          @mouseleave="scheduleCloseSubmenu"
        >
          <div class="submenu" role="menu">
            <div v-if="playlists.length === 0" class="submenu-empty">暂无歌单</div>
            <button
              v-for="pl in playlists"
              :key="pl.id"
              type="button"
              class="menu-item submenu-item"
              role="menuitem"
              :title="pl.name"
              :disabled="mode === 'playlist' && currentPlaylistId === pl.id"
              @click="emit('addToPlaylist', pl)"
            >
              <span class="submenu-label">{{ pl.name }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="menu-divider" />

      <button
        v-if="mode === 'playlist'"
        type="button"
        class="menu-item"
        role="menuitem"
        @mouseenter="hideSubmenuImmediately"
        @click="emit('removeFromPlaylist')"
      >
        从歌单移除
      </button>

      <button
        type="button"
        class="menu-item menu-item--danger"
        role="menuitem"
        @mouseenter="hideSubmenuImmediately"
        @click="emit('deleteFromLibrary')"
      >
        从音乐库删除
      </button>

      <template v-if="isBatch">
        <div class="menu-divider" />
        <button
          type="button"
          class="menu-item"
          role="menuitem"
          @mouseenter="hideSubmenuImmediately"
          @click="emit('clearSelection')"
        >
          取消选择
        </button>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.context-menu {
  position: fixed;
  z-index: 130;
  display: flex;
  flex-direction: column;
  width: 160px;
  padding: 4px;
  border-radius: 8px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.36);
  user-select: none;
}

.menu-header {
  padding: 5px 12px 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-muted);
  border-bottom: 1px solid var(--color-border);
  margin-bottom: 4px;
}

.menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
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

.menu-item:hover:not(:disabled) {
  background-color: var(--color-hover);
}

.menu-item:disabled {
  opacity: 0.45;
}

.menu-item--danger:hover:not(:disabled) {
  background-color: rgba(225, 29, 72, 0.16);
  color: #f43f5e;
}

.menu-divider {
  height: 1px;
  margin: 4px 6px;
  background-color: var(--color-border);
}

.submenu-trigger-wrap {
  position: relative;
}

.submenu-arrow {
  width: 12px;
  height: 12px;
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.submenu-wrap {
  position: absolute;
  top: -4px;
  left: 100%;
  z-index: 131;
  padding-left: 4px;
}

.submenu-wrap--left {
  left: auto;
  right: 100%;
  padding-left: 0;
  padding-right: 4px;
}

.submenu {
  display: flex;
  flex-direction: column;
  width: 176px;
  max-height: 240px;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 4px;
  border-radius: 8px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.36);
}

.submenu-item {
  min-width: 0;
  flex-shrink: 0;
  overflow: hidden;
}

.submenu-label {
  display: block;
  min-width: 0;
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.submenu-empty {
  padding: 8px 12px;
  font-size: 12px;
  color: var(--color-text-muted);
}
</style>
