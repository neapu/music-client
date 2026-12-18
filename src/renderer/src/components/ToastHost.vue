<script setup lang="ts">
import { useToast } from '../composables/useToast'

const { toasts } = useToast()
</script>

<template>
  <Teleport to="body">
    <div v-if="toasts.length > 0" class="toast-stack" aria-live="polite">
      <div
        v-for="item in toasts"
        :key="item.id"
        class="toast-item"
        :class="`toast-item--${item.type}`"
      >
        {{ item.message }}
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  right: 20px;
  bottom: 92px;
  z-index: 200;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
}

.toast-item {
  max-width: 320px;
  padding: 9px 14px;
  border-radius: 8px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  color: var(--color-text);
  font-size: 13px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
  backdrop-filter: blur(12px);
}

.toast-item--success {
  border-color: var(--color-accent);
}

.toast-item--error {
  border-color: #f43f5e;
  color: #f43f5e;
}
</style>
