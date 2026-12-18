<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

interface PlaylistItem {
  id: string
  name: string
}

const route = useRoute()
const router = useRouter()
const isCollapsed = ref(false)

const playlists = ref<PlaylistItem[]>([
  { id: '1', name: '我喜欢的音乐' },
  { id: '2', name: '深夜循环' },
  { id: '3', name: '工作专注 Pure' },
  { id: '4', name: '通勤歌单' },
  { id: '5', name: '周末放松' },
  { id: '6', name: '华语精选' },
  { id: '7', name: '独立摇滚' },
  { id: '8', name: '电子氛围' }
])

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
        <button type="button" class="add-playlist-btn" aria-label="新建歌单" title="新建歌单">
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

      <div class="playlist-scroll" role="list" aria-label="歌单列表">
        <button
          v-for="playlist in playlists"
          :key="playlist.id"
          type="button"
          role="listitem"
          class="nav-item playlist-item"
          :class="{ 'is-active': route.name === 'playlist' && route.params.id === playlist.id }"
          :title="isCollapsed ? playlist.name : undefined"
          @click="router.push(`/playlist/${playlist.id}`)"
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
          <span v-if="!isCollapsed" class="nav-label">{{ playlist.name }}</span>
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
  cursor: pointer;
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
  cursor: pointer;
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
  cursor: pointer;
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
</style>
