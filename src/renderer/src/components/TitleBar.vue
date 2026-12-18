<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const isMaximized = ref(false)
let unsubscribe: (() => void) | undefined

onMounted(async () => {
  isMaximized.value = await window.api.window.isMaximized()
  unsubscribe = window.api.window.onMaximizedChange((maximized) => {
    isMaximized.value = maximized
  })
})

onUnmounted(() => {
  unsubscribe?.()
})

const handleMinimize = (): void => {
  window.api.window.minimize()
}

const handleToggleMaximize = (): void => {
  window.api.window.toggleMaximize()
}

const handleClose = (): void => {
  window.api.window.close()
}
</script>

<template>
  <header class="titlebar">
    <div class="titlebar-slot">
      <slot />
    </div>

    <div class="titlebar-controls">
      <button
        type="button"
        class="control-btn"
        aria-label="最小化"
        title="最小化"
        @click="handleMinimize"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 6h8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
        </svg>
      </button>

      <button
        type="button"
        class="control-btn"
        :aria-label="isMaximized ? '还原' : '最大化'"
        :title="isMaximized ? '还原' : '最大化'"
        @click="handleToggleMaximize"
      >
        <svg v-if="!isMaximized" viewBox="0 0 12 12" aria-hidden="true">
          <rect
            x="2.25"
            y="2.25"
            width="7.5"
            height="7.5"
            rx="1"
            fill="none"
            stroke="currentColor"
            stroke-width="1.2"
          />
        </svg>
        <svg v-else viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M4 2.25h4.75a1 1 0 0 1 1 1V8M2.25 4.25h5.5a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5h-5.5a.5.5 0 0 1-.5-.5v-5a.5.5 0 0 1 .5-.5Z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.15"
          />
        </svg>
      </button>

      <button
        type="button"
        class="control-btn control-btn--close"
        aria-label="关闭"
        title="关闭"
        @click="handleClose"
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M2.5 2.5l7 7M9.5 2.5l-7 7"
            stroke="currentColor"
            stroke-width="1.2"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>
  </header>
</template>

<style scoped>
.titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 40px;
  background-color: var(--color-titlebar-bg);
  border-bottom: 1px solid var(--color-border);
  user-select: none;
  -webkit-app-region: drag;
  flex-shrink: 0;
}

.titlebar-slot {
  flex: 1;
  display: flex;
  align-items: center;
  min-width: 0;
  padding: 0 12px;
}

.titlebar-controls {
  display: flex;
  align-items: stretch;
  height: 100%;
  -webkit-app-region: no-drag;
}

.control-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 100%;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.control-btn svg {
  width: 12px;
  height: 12px;
}

.control-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.control-btn--close:hover {
  background-color: #e81123;
  color: #ffffff;
}
</style>
