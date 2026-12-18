<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useSettings } from '../composables/useSettings'

const open = defineModel<boolean>('open', { default: false })

const { settings } = useSettings()
const rememberTray = ref(false)
const pointerDownOnBackdrop = ref(false)

watch(open, (isOpen) => {
  if (isOpen) {
    rememberTray.value = false
  }
})

const closeDialog = (): void => {
  open.value = false
}

const handleBackdropMouseDown = (event: MouseEvent): void => {
  pointerDownOnBackdrop.value = event.target === event.currentTarget
}

const handleBackdropClick = (event: MouseEvent): void => {
  if (pointerDownOnBackdrop.value && event.target === event.currentTarget) {
    closeDialog()
  }
  pointerDownOnBackdrop.value = false
}

const handleMinimizeToTray = (): void => {
  const remember = rememberTray.value
  if (remember) {
    settings.value.closeBehavior = 'tray'
  }
  open.value = false
  window.api.window.resolveClose('tray', remember)
}

const handleExitApp = (): void => {
  open.value = false
  window.api.window.resolveClose('exit', false)
}

const handleKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape' && open.value) {
    closeDialog()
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
    <div
      v-if="open"
      class="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-dialog-title"
      @mousedown="handleBackdropMouseDown"
      @click="handleBackdropClick"
    >
      <div class="dialog-panel">
        <header class="dialog-header">
          <h2 id="close-dialog-title">关闭窗口</h2>
          <button type="button" class="dialog-close" aria-label="取消" @click="closeDialog">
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

        <p class="dialog-message">是否将应用缩小到系统托盘继续在后台运行？</p>

        <label class="remember-checkbox">
          <input v-model="rememberTray" type="checkbox" class="checkbox-input" />
          <span>以后都缩小到托盘</span>
        </label>

        <div class="dialog-actions">
          <button type="button" class="ghost-btn" @click="closeDialog">取消</button>
          <button type="button" class="ghost-btn ghost-btn--danger" @click="handleExitApp">
            直接退出
          </button>
          <button type="button" class="primary-btn" @click="handleMinimizeToTray">
            缩小到托盘
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 160;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background-color: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
}

.dialog-panel {
  width: 100%;
  max-width: 390px;
  padding: 20px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.38);
  user-select: none;
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.dialog-header h2 {
  font-size: 16px;
  font-weight: 600;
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

.dialog-close:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.dialog-message {
  margin-top: 12px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-text-muted);
}

.remember-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
  font-size: 13px;
  color: var(--color-text);
  cursor: default;
}

.checkbox-input {
  width: 15px;
  height: 15px;
  accent-color: var(--color-accent);
  cursor: default;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}

.ghost-btn,
.primary-btn {
  height: 34px;
  padding: 0 14px;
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

.ghost-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.ghost-btn--danger:hover {
  border-color: rgba(244, 63, 94, 0.4);
  background-color: rgba(225, 29, 72, 0.14);
  color: #f43f5e;
}

.primary-btn {
  border: none;
  background-color: var(--color-accent);
  color: #ffffff;
  font-weight: 600;
}

.primary-btn:hover {
  opacity: 0.9;
}
</style>
