<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { getCoverUrl, updateTrack } from '../api/client'
import type { Track, TrackPatch } from '../api/types'

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  track: Track | null
}>()

const emit = defineEmits<{
  updated: [track: Track]
}>()

const titleInput = ref('')
const artistInput = ref('')
const albumInput = ref('')
const coverState = ref<'keep' | 'replace' | 'clear'>('keep')
const newCoverDataUrl = ref<string | null>(null)
const isSubmitting = ref(false)
const errorText = ref('')
const titleInputRef = ref<HTMLInputElement | null>(null)
const pointerDownOnBackdrop = ref(false)

const previewCoverUrl = computed(() => {
  if (coverState.value === 'clear') return ''
  if (coverState.value === 'replace') return newCoverDataUrl.value ?? ''
  if (props.track?.cover_hash) return getCoverUrl(props.track.cover_hash)
  return ''
})

watch(open, async (isOpen) => {
  if (isOpen && props.track) {
    titleInput.value = props.track.title
    artistInput.value = props.track.artist
    albumInput.value = props.track.album ?? ''
    coverState.value = 'keep'
    newCoverDataUrl.value = null
    errorText.value = ''
    await nextTick()
    titleInputRef.value?.focus()
    titleInputRef.value?.select()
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

const handlePickCover = async (): Promise<void> => {
  try {
    const selected = await window.api.upload.selectCover()
    if (selected) {
      newCoverDataUrl.value = selected.dataUrl
      coverState.value = 'replace'
    }
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '选择封面失败'
  }
}

const handleClearCover = (): void => {
  newCoverDataUrl.value = null
  coverState.value = 'clear'
}

const handleSubmit = async (): Promise<void> => {
  if (!props.track) return
  const trimmedTitle = titleInput.value.trim()
  if (!trimmedTitle) {
    errorText.value = '曲目标题不能为空'
    return
  }

  isSubmitting.value = true
  errorText.value = ''
  try {
    const patch: TrackPatch = {
      title: trimmedTitle,
      artist: artistInput.value.trim(),
      album: albumInput.value.trim() || null
    }

    if (coverState.value === 'replace' && newCoverDataUrl.value) {
      patch.cover_hash = await window.api.upload.uploadCover(newCoverDataUrl.value)
    } else if (coverState.value === 'clear') {
      patch.cover_hash = null
    }

    const updated = await updateTrack(props.track.hash, patch)
    open.value = false
    emit('updated', updated)
  } catch (error) {
    errorText.value = error instanceof Error ? error.message : '保存曲目信息失败'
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
      aria-labelledby="edit-track-title"
      @mousedown="handleBackdropMouseDown"
      @click="handleBackdropClick"
      @keydown.esc="close"
    >
      <div class="dialog-panel">
        <header class="dialog-header">
          <h2 id="edit-track-title">编辑曲目信息</h2>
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
          <div class="cover-editor">
            <div class="cover-preview">
              <img v-if="previewCoverUrl" :src="previewCoverUrl" alt="曲目封面" class="cover-img" />
              <div v-else class="cover-placeholder" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              </div>
            </div>

            <div class="cover-buttons">
              <button
                type="button"
                class="ghost-btn"
                :disabled="isSubmitting"
                @click="handlePickCover"
              >
                更换封面
              </button>
              <button
                v-if="previewCoverUrl"
                type="button"
                class="ghost-btn"
                :disabled="isSubmitting"
                @click="handleClearCover"
              >
                清除封面
              </button>
            </div>
          </div>

          <label class="field">
            <span class="field-label">标题 *</span>
            <input
              ref="titleInputRef"
              v-model="titleInput"
              type="text"
              class="field-input"
              placeholder="曲目标题"
              :disabled="isSubmitting"
            />
          </label>

          <label class="field">
            <span class="field-label">艺术家</span>
            <input
              v-model="artistInput"
              type="text"
              class="field-input"
              placeholder="艺术家名称"
              :disabled="isSubmitting"
            />
          </label>

          <label class="field">
            <span class="field-label">专辑</span>
            <input
              v-model="albumInput"
              type="text"
              class="field-input"
              placeholder="专辑名称（可选）"
              :disabled="isSubmitting"
            />
          </label>

          <p v-if="errorText" class="field-error">{{ errorText }}</p>

          <div class="dialog-actions">
            <button type="button" class="ghost-btn" :disabled="isSubmitting" @click="close">
              取消
            </button>
            <button type="submit" class="primary-btn" :disabled="isSubmitting">
              {{ isSubmitting ? '保存中...' : '保存' }}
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
  max-width: 420px;
  padding: 20px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.35);
  user-select: none;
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
  gap: 12px;
}

.cover-editor {
  display: flex;
  align-items: center;
  gap: 14px;
}

.cover-preview {
  width: 72px;
  height: 72px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  flex-shrink: 0;
}

.cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cover-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: var(--color-text-muted);
}

.cover-placeholder svg {
  width: 24px;
  height: 24px;
}

.cover-buttons {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-muted);
}

.field-input {
  height: 36px;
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
  margin-top: 6px;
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
