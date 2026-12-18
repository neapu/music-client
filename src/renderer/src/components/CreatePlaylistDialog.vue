<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Playlist } from '../api/types'
import { usePlaylists } from '../composables/usePlaylists'

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  playlist?: Playlist | null
}>()

const emit = defineEmits<{
  created: [playlist: Playlist]
  updated: [playlist: Playlist]
}>()

const { addPlaylist, updatePlaylistName } = usePlaylists()

const nameInput = ref('')
const isSubmitting = ref(false)
const errorText = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const pointerDownOnBackdrop = ref(false)

const isEditMode = computed(() => Boolean(props.playlist))

watch(open, async (isOpen) => {
  if (isOpen) {
    nameInput.value = props.playlist?.name ?? ''
    errorText.value = ''
    await nextTick()
    inputRef.value?.focus()
    inputRef.value?.select()
  }
})

const close = (): void => {
  if (isSubmitting.value) return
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

const handleSubmit = async (): Promise<void> => {
  const trimmed = nameInput.value.trim()
  if (!trimmed) {
    errorText.value = '请输入歌单名称'
    return
  }

  isSubmitting.value = true
  errorText.value = ''
  try {
    if (props.playlist) {
      const updated = await updatePlaylistName(props.playlist.id, trimmed)
      open.value = false
      emit('updated', updated)
    } else {
      const created = await addPlaylist(trimmed)
      open.value = false
      emit('created', created)
    }
  } catch (error) {
    errorText.value =
      error instanceof Error ? error.message : isEditMode.value ? '修改歌单失败' : '创建歌单失败'
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="playlist-dialog-title"
      @mousedown="handleBackdropMouseDown"
      @click="handleBackdropClick"
      @keydown.esc="close"
    >
      <div class="dialog-panel">
        <header class="dialog-header">
          <h2 id="playlist-dialog-title">{{ isEditMode ? '编辑歌单' : '新建歌单' }}</h2>
          <button
            type="button"
            class="dialog-close"
            aria-label="关闭"
            :disabled="isSubmitting"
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
        </header>

        <form class="dialog-form" @submit.prevent="handleSubmit">
          <label class="field-label" for="playlist-name-input">歌单名称</label>
          <input
            id="playlist-name-input"
            ref="inputRef"
            v-model="nameInput"
            type="text"
            class="field-input"
            placeholder="例如：我的最爱"
            maxlength="100"
            :disabled="isSubmitting"
          />
          <p v-if="errorText" class="field-error">{{ errorText }}</p>

          <div class="dialog-actions">
            <button type="button" class="ghost-btn" :disabled="isSubmitting" @click="close">
              取消
            </button>
            <button type="submit" class="primary-btn" :disabled="isSubmitting">
              {{
                isSubmitting
                  ? isEditMode
                    ? '保存中...'
                    : '创建中...'
                  : isEditMode
                    ? '保存'
                    : '创建'
              }}
            </button>
          </div>
        </form>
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
  max-width: 380px;
  padding: 20px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.35);
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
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

.dialog-close:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.dialog-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.field-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-muted);
}

.field-input {
  height: 38px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
  transition: border-color 0.15s ease;
}

.field-input:focus {
  border-color: var(--color-accent);
}

.field-error {
  font-size: 12px;
  color: #f43f5e;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 8px;
}

.ghost-btn,
.primary-btn {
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

.primary-btn {
  border: none;
  background-color: var(--color-accent);
  color: #ffffff;
  font-weight: 600;
}

.primary-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.ghost-btn:disabled,
.primary-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
