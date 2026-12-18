<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { usePlayer } from '../composables/usePlayer'
import { formatDuration } from '../utils/format'

const open = defineModel<boolean>('open', { default: false })

const { queue, currentIndex, isPlaying, playAtIndex, removeFromQueueAt, clearQueue } = usePlayer()
const pointerDownOnBackdrop = ref(false)

const close = (): void => {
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

const handleKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape' && open.value) {
    close()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="queue-drawer">
      <div
        v-if="open"
        class="queue-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="当前播放列表"
        @mousedown="handleBackdropMouseDown"
        @click="handleBackdropClick"
      >
        <aside class="queue-drawer">
          <header class="queue-header">
            <div class="queue-title-group">
              <span class="queue-title">播放列表</span>
              <span class="queue-count">{{ queue.length }} 首</span>
            </div>
            <div class="queue-header-actions">
              <button v-if="queue.length > 0" type="button" class="clear-btn" @click="clearQueue">
                清空
              </button>
              <button
                type="button"
                class="close-btn"
                aria-label="关闭播放列表"
                title="关闭"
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
            </div>
          </header>

          <div v-if="queue.length === 0" class="queue-empty">当前播放列表为空</div>

          <div v-else class="queue-list">
            <div
              v-for="(track, index) in queue"
              :key="`${track.hash}-${index}`"
              class="queue-item"
              :class="{ 'is-active': index === currentIndex }"
              @dblclick="playAtIndex(index)"
            >
              <span class="queue-index">
                <template v-if="index === currentIndex && isPlaying">▶</template>
                <template v-else>{{ index + 1 }}</template>
              </span>

              <div class="queue-meta" @click="playAtIndex(index)">
                <span class="queue-track-title">{{ track.title }}</span>
                <span class="queue-track-artist">{{ track.artist || '未知艺术家' }}</span>
              </div>

              <span class="queue-duration">{{ formatDuration(track.duration) }}</span>

              <button
                type="button"
                class="remove-btn"
                aria-label="从播放列表移除"
                title="从播放列表移除"
                @click.stop="removeFromQueueAt(index)"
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
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.queue-backdrop {
  position: fixed;
  top: 40px;
  right: 0;
  bottom: 76px;
  left: 0;
  z-index: 120;
  display: flex;
  justify-content: flex-end;
  background-color: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(2px);
}

.queue-drawer {
  display: flex;
  flex-direction: column;
  width: 360px;
  max-width: 85vw;
  height: 100%;
  background-color: var(--color-surface);
  border-left: 1px solid var(--color-border);
  box-shadow: -12px 0 36px rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(16px);
  overflow: hidden;
  user-select: none;
}

.queue-drawer-enter-active,
.queue-drawer-leave-active {
  transition: opacity 0.2s ease;
}

.queue-drawer-enter-active .queue-drawer,
.queue-drawer-leave-active .queue-drawer {
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.queue-drawer-enter-from,
.queue-drawer-leave-to {
  opacity: 0;
}

.queue-drawer-enter-from .queue-drawer,
.queue-drawer-leave-to .queue-drawer {
  transform: translateX(100%);
}

.queue-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.queue-title-group {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.queue-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text);
}

.queue-count {
  font-size: 12px;
  color: var(--color-text-muted);
}

.queue-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.clear-btn {
  padding: 4px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 12px;
  cursor: default;
}

.clear-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  cursor: default;
}

.close-btn svg {
  width: 11px;
  height: 11px;
}

.close-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.queue-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 28px 16px;
  font-size: 13px;
  color: var(--color-text-muted);
}

.queue-list {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 6px;
}

.queue-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  flex-shrink: 0;
  transition: background-color 0.12s ease;
}

.queue-item:hover {
  background-color: var(--color-hover);
}

.queue-item.is-active {
  background-color: var(--color-accent-soft);
}

.queue-index {
  width: 20px;
  font-size: 11px;
  text-align: center;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.queue-item.is-active .queue-index,
.queue-item.is-active .queue-track-title {
  color: var(--color-accent);
}

.queue-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.queue-track-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.queue-track-artist {
  font-size: 11px;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.queue-duration {
  font-size: 11px;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.remove-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--color-text-muted);
  opacity: 0;
  cursor: default;
  flex-shrink: 0;
}

.queue-item:hover .remove-btn {
  opacity: 1;
}

.remove-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.remove-btn svg {
  width: 10px;
  height: 10px;
}
</style>
