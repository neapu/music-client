<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { ParsedAudioFile } from '../../../shared/upload'

type ItemStatus = 'pending' | 'uploading' | 'created' | 'duplicate' | 'error'

interface UploadQueueItem extends ParsedAudioFile {
  id: string
  status: ItemStatus
  errorMessage: string
}

const router = useRouter()

const items = ref<UploadQueueItem[]>([])
const isSelecting = ref(false)
const isUploadingAll = ref(false)
const isDragging = ref(false)
let dragDepth = 0

const pendingCount = computed(
  () => items.value.filter((item) => item.status === 'pending' || item.status === 'error').length
)

const completedCount = computed(
  () =>
    items.value.filter((item) => item.status === 'created' || item.status === 'duplicate').length
)

const isAnyUploading = computed(
  () => isUploadingAll.value || items.value.some((item) => item.status === 'uploading')
)

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function appendParsedFiles(selected: ParsedAudioFile[]): void {
  if (selected.length === 0) return

  const existingPaths = new Set(items.value.map((item) => item.filePath))
  const newItems: UploadQueueItem[] = selected
    .filter((file) => !existingPaths.has(file.filePath))
    .map((file) => ({
      ...file,
      id: `${file.filePath}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      status: 'pending',
      errorMessage: ''
    }))

  items.value = [...items.value, ...newItems]
}

async function handleSelectFiles(): Promise<void> {
  if (isSelecting.value) return
  isSelecting.value = true
  try {
    const selected = await window.api.upload.selectAudio()
    appendParsedFiles(selected)
  } finally {
    isSelecting.value = false
  }
}

function handleDragEnter(event: DragEvent): void {
  if (isAnyUploading.value) return
  if (event.dataTransfer?.types.includes('Files')) {
    dragDepth += 1
    isDragging.value = true
  }
}

function handleDragOver(event: DragEvent): void {
  if (isAnyUploading.value) return
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
}

function handleDragLeave(): void {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) {
    isDragging.value = false
  }
}

async function handleDrop(event: DragEvent): Promise<void> {
  dragDepth = 0
  isDragging.value = false
  if (isAnyUploading.value || isSelecting.value) return

  const droppedFiles = event.dataTransfer?.files
  if (!droppedFiles || droppedFiles.length === 0) return

  const filePaths = Array.from(droppedFiles)
    .map((file) => window.api.upload.getPathForFile(file))
    .filter((path) => Boolean(path))

  if (filePaths.length === 0) return

  isSelecting.value = true
  try {
    const parsed = await window.api.upload.parseAudioPaths(filePaths)
    appendParsedFiles(parsed)
  } finally {
    isSelecting.value = false
  }
}

async function handlePickCover(item: UploadQueueItem): Promise<void> {
  try {
    const cover = await window.api.upload.selectCover()
    if (cover) {
      item.coverDataUrl = cover.dataUrl
      item.coverMimeType = cover.mimeType
    }
  } catch (error) {
    item.errorMessage = error instanceof Error ? error.message : '读取封面失败'
  }
}

function handleClearCover(item: UploadQueueItem): void {
  item.coverDataUrl = null
  item.coverMimeType = null
}

function handleRemoveItem(id: string): void {
  items.value = items.value.filter((item) => item.id !== id)
}

function handleClearAll(): void {
  if (isAnyUploading.value) return
  items.value = []
}

async function uploadSingleItem(item: UploadQueueItem): Promise<void> {
  if (!item.title.trim()) {
    item.status = 'error'
    item.errorMessage = '曲目标题不能为空'
    return
  }

  item.status = 'uploading'
  item.errorMessage = ''

  try {
    const res = await window.api.upload.uploadTrack({
      filePath: item.filePath,
      mimeType: item.mimeType,
      title: item.title.trim(),
      artist: item.artist.trim(),
      album: item.album.trim(),
      duration: item.duration,
      bitrate: item.bitrate,
      coverDataUrl: item.coverDataUrl,
      coverMimeType: item.coverMimeType
    })
    item.status = res.status
  } catch (error) {
    item.status = 'error'
    item.errorMessage = error instanceof Error ? error.message : '上传失败'
  }
}

async function handleUploadAll(): Promise<void> {
  if (isAnyUploading.value || pendingCount.value === 0) return
  isUploadingAll.value = true
  try {
    for (const item of items.value) {
      if (item.status === 'pending' || item.status === 'error') {
        await uploadSingleItem(item)
      }
    }
  } finally {
    isUploadingAll.value = false
  }
}
</script>

<template>
  <section
    class="upload-page"
    :class="{ 'is-dragging': isDragging }"
    @dragenter.prevent="handleDragEnter"
    @dragover.prevent="handleDragOver"
    @dragleave.prevent="handleDragLeave"
    @drop.prevent="handleDrop"
  >
    <div v-if="items.length === 0" class="empty-wrap">
      <div class="empty-dropzone" :class="{ 'is-dragging': isDragging }">
        <div class="empty-icon" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        </div>
        <h2>{{ isDragging ? '松开鼠标添加音频文件' : '选择或拖拽本地音频文件' }}</h2>
        <p>支持 MP3、FLAC、M4A、AAC、OGG、OPUS、WAV、AIFF、APE、WMA 等格式，可一次多选或拖入</p>
        <button
          type="button"
          class="primary-btn"
          :disabled="isSelecting"
          @click="handleSelectFiles"
        >
          {{ isSelecting ? '正在解析元数据...' : '选择音乐文件' }}
        </button>
      </div>
    </div>

    <template v-else>
      <div class="upload-toolbar">
        <button
          type="button"
          class="ghost-btn"
          :disabled="isSelecting || isAnyUploading"
          @click="handleSelectFiles"
        >
          {{ isSelecting ? '解析中...' : '选择音乐文件' }}
        </button>

        <button type="button" class="ghost-btn" :disabled="isAnyUploading" @click="handleClearAll">
          清空列表
        </button>

        <button
          v-if="pendingCount > 0"
          type="button"
          class="primary-btn"
          :disabled="isAnyUploading"
          @click="handleUploadAll"
        >
          {{ isUploadingAll ? '上传中...' : `确认上传 (${pendingCount})` }}
        </button>

        <button
          v-else-if="completedCount > 0"
          type="button"
          class="primary-btn"
          @click="router.push('/library')"
        >
          前往音乐库
        </button>
      </div>

      <div class="upload-list-scroll">
        <div class="upload-list">
          <article v-for="item in items" :key="item.id" class="upload-card">
            <div class="cover-column">
              <div class="cover-box">
                <img
                  v-if="item.coverDataUrl"
                  :src="item.coverDataUrl"
                  :alt="item.title || item.fileName"
                  class="cover-img"
                />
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

              <div class="cover-actions">
                <button
                  type="button"
                  class="mini-btn"
                  :disabled="
                    item.status === 'uploading' ||
                    item.status === 'created' ||
                    item.status === 'duplicate'
                  "
                  @click="handlePickCover(item)"
                >
                  更换封面
                </button>
                <button
                  v-if="item.coverDataUrl"
                  type="button"
                  class="mini-btn"
                  :disabled="
                    item.status === 'uploading' ||
                    item.status === 'created' ||
                    item.status === 'duplicate'
                  "
                  @click="handleClearCover(item)"
                >
                  清除
                </button>
              </div>
            </div>

            <div class="meta-column">
              <div class="card-top">
                <div class="file-info">
                  <span class="file-name" :title="item.fileName">{{ item.fileName }}</span>
                  <span class="file-specs">
                    {{ formatFileSize(item.fileSize) }} · {{ formatDuration(item.duration) }}
                    <template v-if="item.bitrate > 0"> · {{ item.bitrate }} kbps</template>
                  </span>
                </div>

                <div class="card-status-group">
                  <span class="status-badge" :class="`status-badge--${item.status}`">
                    <template v-if="item.status === 'pending'">待上传</template>
                    <template v-else-if="item.status === 'uploading'">上传中...</template>
                    <template v-else-if="item.status === 'created'">已上传</template>
                    <template v-else-if="item.status === 'duplicate'">库中已存在</template>
                    <template v-else>上传失败</template>
                  </span>

                  <button
                    v-if="item.status === 'pending' || item.status === 'error'"
                    type="button"
                    class="mini-btn mini-btn--accent"
                    :disabled="isAnyUploading"
                    @click="uploadSingleItem(item)"
                  >
                    {{ item.status === 'error' ? '重试' : '上传' }}
                  </button>

                  <button
                    v-if="item.status !== 'uploading'"
                    type="button"
                    class="mini-btn"
                    @click="handleRemoveItem(item.id)"
                  >
                    移除
                  </button>
                </div>
              </div>

              <div class="fields-grid">
                <label class="field">
                  <span class="field-label">标题 *</span>
                  <input
                    v-model="item.title"
                    type="text"
                    class="field-input"
                    placeholder="曲目标题"
                    :disabled="
                      item.status === 'uploading' ||
                      item.status === 'created' ||
                      item.status === 'duplicate'
                    "
                  />
                </label>

                <label class="field">
                  <span class="field-label">艺术家</span>
                  <input
                    v-model="item.artist"
                    type="text"
                    class="field-input"
                    placeholder="艺术家名称"
                    :disabled="
                      item.status === 'uploading' ||
                      item.status === 'created' ||
                      item.status === 'duplicate'
                    "
                  />
                </label>

                <label class="field">
                  <span class="field-label">专辑</span>
                  <input
                    v-model="item.album"
                    type="text"
                    class="field-input"
                    placeholder="专辑名称（可选）"
                    :disabled="
                      item.status === 'uploading' ||
                      item.status === 'created' ||
                      item.status === 'duplicate'
                    "
                  />
                </label>
              </div>

              <p v-if="item.errorMessage" class="item-error">{{ item.errorMessage }}</p>
            </div>
          </article>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.upload-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  overflow: hidden;
  user-select: none;
}

.empty-wrap {
  flex: 1;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 28px 32px;
  overflow: auto;
}

.upload-toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 32px;
  border-bottom: 1px solid var(--color-border);
  background-color: var(--color-surface);
  backdrop-filter: blur(12px);
  flex-shrink: 0;
}

.upload-list-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 32px 32px;
}

.primary-btn {
  height: 36px;
  padding: 0 16px;
  border: none;
  border-radius: 8px;
  background-color: var(--color-accent);
  color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  cursor: default;
  transition: opacity 0.15s ease;
}

.primary-btn:hover:not(:disabled) {
  opacity: 0.9;
}

.ghost-btn {
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text);
  font-size: 13px;
  cursor: default;
  transition: background-color 0.15s ease;
}

.ghost-btn:hover:not(:disabled) {
  background-color: var(--color-hover);
}

.primary-btn:disabled,
.ghost-btn:disabled,
.mini-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.empty-dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
  padding: 56px 24px;
  border-radius: 14px;
  background-color: var(--color-surface);
  border: 1px dashed var(--color-border);
  backdrop-filter: blur(12px);
  text-align: center;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.empty-dropzone.is-dragging {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background-color: var(--color-accent-soft);
  color: var(--color-accent);
}

.empty-icon svg {
  width: 24px;
  height: 24px;
}

.empty-dropzone h2 {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text);
}

.empty-dropzone p {
  font-size: 13px;
  color: var(--color-text-muted);
}

.upload-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.upload-card {
  display: flex;
  gap: 18px;
  padding: 16px 18px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  backdrop-filter: blur(12px);
}

.cover-column {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 96px;
  flex-shrink: 0;
}

.cover-box {
  width: 96px;
  height: 96px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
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
  width: 28px;
  height: 28px;
}

.cover-actions {
  display: flex;
  gap: 4px;
  justify-content: center;
  flex-wrap: wrap;
}

.meta-column {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

.card-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.file-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.file-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-specs {
  font-size: 12px;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.card-status-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.status-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}

.status-badge--pending {
  background-color: var(--color-hover);
  color: var(--color-text-muted);
}

.status-badge--uploading {
  background-color: var(--color-accent-soft);
  color: var(--color-accent);
}

.status-badge--created,
.status-badge--duplicate {
  background-color: var(--color-accent-soft);
  color: var(--color-accent);
}

.status-badge--error {
  background-color: rgba(225, 29, 72, 0.16);
  color: #f43f5e;
}

.mini-btn {
  padding: 3px 8px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 12px;
  cursor: default;
}

.mini-btn:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.mini-btn--accent {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.fields-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.field-label {
  font-size: 12px;
  color: var(--color-text-muted);
}

.field-input {
  height: 34px;
  padding: 0 10px;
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

.field-input:disabled {
  opacity: 0.7;
}

.item-error {
  font-size: 12px;
  color: #f43f5e;
}
</style>
