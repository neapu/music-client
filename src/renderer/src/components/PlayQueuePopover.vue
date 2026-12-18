<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { usePlayer } from '../composables/usePlayer'
import { formatDuration } from '../utils/format'

const open = defineModel<boolean>('open', { default: false })

const { queue, currentIndex, isPlaying, playAtIndex, removeFromQueueAt, clearQueue } = usePlayer()

const close = (): void => {
  open.value = false
}

const handleKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape' && open.value) {
    close()
  }
}

onMounted(() => {
  window.addEventListener('mousedown', close)
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('mousedown', close)
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="queue-popover" role="dialog" aria-label="当前播放列表" @mousedown.stop>
      <header class="queue-header">
        <div class="queue-title-group">
          <span class="queue-title">播放列表</span>
          <span class="queue-count">{{ queue.length }} 首</span>
        </div>
        <button v-if="queue.length > 0" type="button" class="clear-btn" @click="clearQueue">
          清空
        </button>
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
    </div>
  </Teleport>
</template>

<style scoped>
.queue-popover {
  position: fixed;
  right: 16px;
  bottom: 84px;
  z-index: 140;
  display: flex;
  flex-direction: column;
  width: 340px;
  max-height: 420px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 14px 38px rgba(0, 0, 0, 0.38);
  backdrop-filter: blur(14px);
  overflow: hidden;
  user-select: none;
}

.queue-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.queue-title-group {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.queue-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
}

.queue-count {
  font-size: 12px;
  color: var(--color-text-muted);
}

.clear-btn {
  padding: 3px 8px;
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

.queue-empty {
  padding: 28px 16px;
  text-align: center;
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
  padding: 4px;
}

.queue-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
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
  gap: 1px;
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
