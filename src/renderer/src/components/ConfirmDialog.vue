<script setup lang="ts">
import { ref } from 'vue'

const open = defineModel<boolean>('open', { default: false })

defineProps<{
  title: string
  message: string
  confirmText?: string
  loading?: boolean
  error?: string
}>()

const emit = defineEmits<{
  confirm: []
}>()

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
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      @mousedown="handleBackdropMouseDown"
      @click="handleBackdropClick"
      @keydown.esc="!loading && close()"
    >
      <div class="dialog-panel">
        <header class="dialog-header">
          <h2 id="confirm-dialog-title">{{ title }}</h2>
        </header>

        <p class="dialog-message">{{ message }}</p>
        <p v-if="error" class="dialog-error">{{ error }}</p>

        <div class="dialog-actions">
          <button type="button" class="ghost-btn" :disabled="loading" @click="close">取消</button>
          <button type="button" class="danger-btn" :disabled="loading" @click="emit('confirm')">
            {{ loading ? '删除中...' : (confirmText ?? '确认') }}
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
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background-color: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
}

.dialog-panel {
  width: 100%;
  max-width: 360px;
  padding: 20px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.35);
}

.dialog-header h2 {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text);
}

.dialog-message {
  margin-top: 10px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--color-text-muted);
}

.dialog-error {
  margin-top: 8px;
  font-size: 12px;
  color: #f43f5e;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
}

.ghost-btn,
.danger-btn {
  height: 34px;
  padding: 0 16px;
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

.ghost-btn:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.danger-btn {
  border: none;
  background-color: #e11d48;
  color: #ffffff;
  font-weight: 600;
}

.danger-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.ghost-btn:disabled,
.danger-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
