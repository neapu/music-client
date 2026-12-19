<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { saveTrackLyrics } from '../api/client'
import type { Track } from '../api/types'
import { usePlayer } from '../composables/usePlayer'
import {
  formatTimecode,
  parseLrcForEditor,
  parseLrcTimestampInput,
  serializeEditorLinesToLrc,
  type EditableLyricLine
} from '../utils/lrc'

interface EditorRow extends EditableLyricLine {
  id: number
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25] as const
const OFFSET_OPTIONS = [
  { label: '0 ms', value: 0 },
  { label: '-100 ms', value: -100 },
  { label: '-150 ms', value: -150 },
  { label: '-250 ms', value: -250 }
] as const
const MAX_HISTORY = 50

const open = defineModel<boolean>('open', { default: false })

const props = defineProps<{
  track: Track | null
  currentLyrics: string
}>()

const emit = defineEmits<{
  saved: [lyrics: string]
}>()

const {
  isPlaying,
  duration,
  playbackRate,
  togglePlay,
  seek,
  getAccurateCurrentTime,
  setPlaybackRate
} = usePlayer()

const mode = ref<'sync' | 'source'>('sync')
const rows = ref<EditorRow[]>([])
const sourceText = ref('')
const selectedIndex = ref(0)
const showTranslation = ref(false)
const offsetMs = ref(-150)
const liveTime = ref(0)
const isSaving = ref(false)
const saveError = ref('')
const isDirty = ref(false)
const pointerDownOnBackdrop = ref(false)

const undoStack = ref<EditableLyricLine[][]>([])
const redoStack = ref<EditableLyricLine[][]>([])

const listScrollRef = ref<HTMLDivElement | null>(null)
const rowElMap = new Map<number, HTMLElement>()
let nextRowId = 1
let rafId: number | null = null

const canUndo = computed(() => undoStack.value.length > 0)
const canRedo = computed(() => redoStack.value.length > 0)

const timedCount = computed(() => rows.value.filter((row) => row.time !== null).length)
const hasTranslations = computed(() => rows.value.some((row) => Boolean(row.translation.trim())))

const progressPercent = computed(() => {
  if (duration.value <= 0) return 0
  return Math.max(0, Math.min(100, (liveTime.value / duration.value) * 100))
})

const playingRowIndex = computed(() => {
  let bestIdx = -1
  let bestTime = -1
  const now = liveTime.value + 0.08
  for (let i = 0; i < rows.value.length; i += 1) {
    const t = rows.value[i].time
    if (t !== null && t <= now && t >= bestTime) {
      bestTime = t
      bestIdx = i
    }
  }
  return bestIdx
})

function toEditorRows(lines: EditableLyricLine[]): EditorRow[] {
  return lines.map((line) => ({
    id: nextRowId++,
    time: line.time,
    text: line.text,
    translation: line.translation
  }))
}

function cloneSnapshot(source: EditorRow[]): EditableLyricLine[] {
  return source.map((row) => ({
    time: row.time,
    text: row.text,
    translation: row.translation
  }))
}

function pushUndoSnapshot(): void {
  undoStack.value.push(cloneSnapshot(rows.value))
  if (undoStack.value.length > MAX_HISTORY) {
    undoStack.value.shift()
  }
  redoStack.value = []
}

function handleUndo(): void {
  const prev = undoStack.value.pop()
  if (!prev) return
  redoStack.value.push(cloneSnapshot(rows.value))
  rows.value = toEditorRows(prev)
  selectedIndex.value = Math.min(selectedIndex.value, Math.max(0, rows.value.length - 1))
  isDirty.value = true
}

function handleRedo(): void {
  const next = redoStack.value.pop()
  if (!next) return
  undoStack.value.push(cloneSnapshot(rows.value))
  rows.value = toEditorRows(next)
  selectedIndex.value = Math.min(selectedIndex.value, Math.max(0, rows.value.length - 1))
  isDirty.value = true
}

function setRowRef(id: number, el: unknown): void {
  if (el instanceof HTMLElement) {
    rowElMap.set(id, el)
  } else {
    rowElMap.delete(id)
  }
}

function scrollSelectedRowIntoView(behavior: 'smooth' | 'auto' = 'smooth'): void {
  const row = rows.value[selectedIndex.value]
  const container = listScrollRef.value
  if (!row || !container) return
  const el = rowElMap.get(row.id)
  if (!el) return

  const targetTop = el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2
  container.scrollTo({
    top: Math.max(0, targetTop),
    behavior
  })
}

function startRafLoop(): void {
  if (rafId !== null) return
  const tick = (): void => {
    liveTime.value = getAccurateCurrentTime()
    rafId = requestAnimationFrame(tick)
  }
  tick()
}

function stopRafLoop(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
}

function initFromLyrics(raw: string): void {
  const parsed = parseLrcForEditor(raw)
  rows.value = toEditorRows(parsed)
  sourceText.value = raw
  selectedIndex.value = 0
  showTranslation.value = parsed.some((line) => Boolean(line.translation))
  mode.value = parsed.length > 0 ? 'sync' : 'source'
  undoStack.value = []
  redoStack.value = []
  saveError.value = ''
  isDirty.value = false
}

function switchMode(nextMode: 'sync' | 'source'): void {
  if (mode.value === nextMode) return
  if (nextMode === 'source') {
    sourceText.value = serializeEditorLinesToLrc(rows.value)
  } else {
    const parsed = parseLrcForEditor(sourceText.value)
    rows.value = toEditorRows(parsed)
    if (parsed.some((line) => Boolean(line.translation))) {
      showTranslation.value = true
    }
    selectedIndex.value = Math.min(selectedIndex.value, Math.max(0, rows.value.length - 1))
  }
  mode.value = nextMode
}

function computeStampedTime(): number {
  const raw = getAccurateCurrentTime() + offsetMs.value / 1000
  const maxTime = duration.value > 0 ? duration.value : Number.MAX_SAFE_INTEGER
  const clamped = Math.max(0, Math.min(maxTime, raw))
  return Math.round(clamped * 100) / 100
}

function stampRow(index: number, advance: boolean): void {
  if (index < 0 || index >= rows.value.length) return
  pushUndoSnapshot()
  rows.value[index].time = computeStampedTime()
  isDirty.value = true

  if (advance && index < rows.value.length - 1) {
    selectedIndex.value = index + 1
    void nextTick(() => {
      scrollSelectedRowIntoView('smooth')
    })
  }
}

function handleStampAndNext(): void {
  if (rows.value.length === 0) return
  stampRow(selectedIndex.value, true)
}

function nudgeRowTime(index: number, deltaSeconds: number): void {
  const row = rows.value[index]
  if (!row) return
  pushUndoSnapshot()
  const base = row.time ?? computeStampedTime()
  const maxTime = duration.value > 0 ? duration.value : Number.MAX_SAFE_INTEGER
  const next = Math.max(0, Math.min(maxTime, base + deltaSeconds))
  row.time = Math.round(next * 100) / 100
  isDirty.value = true
}

function clearRowTime(index: number): void {
  const row = rows.value[index]
  if (!row || row.time === null) return
  pushUndoSnapshot()
  row.time = null
  isDirty.value = true
}

function handleTimestampCommit(index: number, event: Event): void {
  const input = event.target as HTMLInputElement
  const row = rows.value[index]
  if (!row) return

  const trimmed = input.value.trim()
  if (!trimmed) {
    if (row.time !== null) {
      pushUndoSnapshot()
      row.time = null
      isDirty.value = true
    }
    return
  }

  const parsed = parseLrcTimestampInput(trimmed)
  if (parsed === null) {
    input.value = row.time !== null ? formatTimecode(row.time) : ''
    return
  }

  const rounded = Math.round(parsed * 100) / 100
  if (row.time !== rounded) {
    pushUndoSnapshot()
    row.time = rounded
    isDirty.value = true
  }
  input.value = formatTimecode(rounded)
}

function handleShiftAll(deltaSeconds: number): void {
  if (timedCount.value === 0) return
  pushUndoSnapshot()
  const maxTime = duration.value > 0 ? duration.value : Number.MAX_SAFE_INTEGER
  for (const row of rows.value) {
    if (row.time !== null) {
      const next = Math.max(0, Math.min(maxTime, row.time + deltaSeconds))
      row.time = Math.round(next * 100) / 100
    }
  }
  isDirty.value = true
}

function handleSortByTime(): void {
  if (rows.value.length <= 1) return
  pushUndoSnapshot()
  rows.value = [...rows.value].sort((a, b) => {
    if (a.time === null && b.time === null) return 0
    if (a.time === null) return 1
    if (b.time === null) return -1
    return a.time - b.time
  })
  isDirty.value = true
}

function handleClearAllTimestamps(): void {
  if (timedCount.value === 0) return
  pushUndoSnapshot()
  for (const row of rows.value) {
    row.time = null
  }
  isDirty.value = true
}

function handleClearAllTranslations(): void {
  if (!hasTranslations.value) return
  pushUndoSnapshot()
  for (const row of rows.value) {
    row.translation = ''
  }
  showTranslation.value = false
  isDirty.value = true
}

function handleInsertRowAfter(index: number): void {
  pushUndoSnapshot()
  const insertAt = Math.max(0, Math.min(rows.value.length, index + 1))
  rows.value.splice(insertAt, 0, {
    id: nextRowId++,
    time: null,
    text: '',
    translation: ''
  })
  selectedIndex.value = insertAt
  isDirty.value = true
  void nextTick(() => {
    scrollSelectedRowIntoView('smooth')
  })
}

function handleAddEmptyRow(): void {
  handleInsertRowAfter(rows.value.length - 1)
}

function handleDeleteRow(index: number): void {
  if (index < 0 || index >= rows.value.length) return
  pushUndoSnapshot()
  rows.value.splice(index, 1)
  selectedIndex.value = Math.min(selectedIndex.value, Math.max(0, rows.value.length - 1))
  isDirty.value = true
}

function handleJumpToRow(time: number | null): void {
  if (time === null) return
  seek(time)
  liveTime.value = time
}

function handleSeekDelta(deltaSeconds: number): void {
  const target = getAccurateCurrentTime() + deltaSeconds
  seek(target)
  liveTime.value = Math.max(0, Math.min(duration.value || target, target))
}

function handleProgressClick(event: MouseEvent): void {
  if (duration.value <= 0) return
  const bar = event.currentTarget as HTMLElement
  const rect = bar.getBoundingClientRect()
  if (rect.width <= 0) return
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
  const target = ratio * duration.value
  seek(target)
  liveTime.value = target
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if (!open.value) return

  const active = document.activeElement
  const inInput = isEditableElement(active)

  if (event.key === 'Escape') {
    event.preventDefault()
    if (inInput && active instanceof HTMLElement) {
      active.blur()
      return
    }
    close()
    return
  }

  if (mode.value !== 'sync') return

  const mod = event.ctrlKey || event.metaKey
  if (mod && !inInput) {
    if (event.key.toLowerCase() === 'z' && !event.shiftKey) {
      event.preventDefault()
      handleUndo()
      return
    }
    if (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey)) {
      event.preventDefault()
      handleRedo()
      return
    }
  }

  if (inInput) return

  if (event.key === 'Enter' || event.key === 't' || event.key === 'T') {
    event.preventDefault()
    handleStampAndNext()
  } else if (event.key === ' ') {
    event.preventDefault()
    togglePlay()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (selectedIndex.value > 0) {
      selectedIndex.value -= 1
      scrollSelectedRowIntoView('smooth')
    }
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (selectedIndex.value < rows.value.length - 1) {
      selectedIndex.value += 1
      scrollSelectedRowIntoView('smooth')
    }
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    handleSeekDelta(-2)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    handleSeekDelta(2)
  } else if (event.key === 'Backspace' || event.key === 'Delete') {
    event.preventDefault()
    clearRowTime(selectedIndex.value)
  }
}

const close = (): void => {
  if (isSaving.value) return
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

async function handleSave(): Promise<void> {
  if (!props.track || isSaving.value) return

  const finalLyrics =
    mode.value === 'source' ? sourceText.value.trim() : serializeEditorLinesToLrc(rows.value).trim()

  if (!finalLyrics) {
    saveError.value = '歌词内容不能为空'
    return
  }

  isSaving.value = true
  saveError.value = ''
  try {
    if (props.track.cdMeta) {
      await window.api.cd.saveLyrics(
        props.track.cdMeta.discId,
        props.track.cdMeta.trackNumber,
        finalLyrics
      )
    } else {
      await saveTrackLyrics(props.track.hash, finalLyrics)
    }
    isDirty.value = false
    open.value = false
    emit('saved', finalLyrics)
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : '保存歌词失败'
  } finally {
    isSaving.value = false
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    initFromLyrics(props.currentLyrics)
    startRafLoop()
    window.addEventListener('keydown', handleWindowKeydown)
  } else {
    stopRafLoop()
    window.removeEventListener('keydown', handleWindowKeydown)
    if (playbackRate.value !== 1) {
      setPlaybackRate(1)
    }
  }
})

onUnmounted(() => {
  stopRafLoop()
  window.removeEventListener('keydown', handleWindowKeydown)
  if (playbackRate.value !== 1) {
    setPlaybackRate(1)
  }
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && track"
      class="dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lyrics-editor-title"
      @mousedown="handleBackdropMouseDown"
      @click="handleBackdropClick"
    >
      <div class="dialog-panel">
        <!-- Header -->
        <header class="dialog-header">
          <div class="header-left">
            <h2 id="lyrics-editor-title">歌词编辑器</h2>
            <div class="tab-group" role="tablist">
              <button
                type="button"
                role="tab"
                class="tab-btn"
                :class="{ 'is-active': mode === 'sync' }"
                :aria-selected="mode === 'sync'"
                @click="switchMode('sync')"
              >
                打轴模式
              </button>
              <button
                type="button"
                role="tab"
                class="tab-btn"
                :class="{ 'is-active': mode === 'source' }"
                :aria-selected="mode === 'source'"
                @click="switchMode('source')"
              >
                LRC 源码
              </button>
            </div>
            <span class="track-pill" :title="`${track.title} - ${track.artist}`">
              {{ track.title }}
            </span>
          </div>

          <button
            type="button"
            class="dialog-close"
            aria-label="关闭"
            :disabled="isSaving"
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

        <!-- Built-in Mini Player Bar -->
        <section class="mini-player" aria-label="播放控制">
          <div class="mini-player-left">
            <button
              type="button"
              class="play-btn"
              :title="isPlaying ? '暂停 (Space)' : '播放 (Space)'"
              @click="togglePlay"
            >
              <svg v-if="isPlaying" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
              <svg v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path
                  d="M8 5.14v13.72a1 1 0 0 0 1.53.85l11-6.86a1 1 0 0 0 0-1.7l-11-6.86A1 1 0 0 0 8 5.14Z"
                />
              </svg>
            </button>

            <button type="button" class="nudge-btn" title="快退 3 秒" @click="handleSeekDelta(-3)">
              -3s
            </button>
            <button type="button" class="nudge-btn" title="快退 1 秒" @click="handleSeekDelta(-1)">
              -1s
            </button>
            <button type="button" class="nudge-btn" title="快进 1 秒" @click="handleSeekDelta(1)">
              +1s
            </button>
            <button type="button" class="nudge-btn" title="快进 3 秒" @click="handleSeekDelta(3)">
              +3s
            </button>
          </div>

          <div class="mini-progress-wrap">
            <span class="timecode-live">{{ formatTimecode(liveTime) }}</span>
            <div class="mini-progress-track" @click="handleProgressClick">
              <div class="mini-progress-fill" :style="{ width: `${progressPercent}%` }" />
            </div>
            <span class="timecode-total">{{ formatTimecode(duration) }}</span>
          </div>

          <div class="speed-group" aria-label="播放倍速">
            <button
              v-for="rate in SPEED_OPTIONS"
              :key="rate"
              type="button"
              class="speed-btn"
              :class="{ 'is-active': playbackRate === rate }"
              @click="setPlaybackRate(rate)"
            >
              {{ rate }}x
            </button>
          </div>
        </section>

        <!-- Sync Mode -->
        <template v-if="mode === 'sync'">
          <div class="sync-toolbar">
            <div class="toolbar-left">
              <button
                type="button"
                class="primary-btn stamp-btn"
                :disabled="rows.length === 0"
                @click="handleStampAndNext"
              >
                打时间戳并下一行 (Enter)
              </button>

              <label class="inline-select-label" title="补偿听到歌词后再按键的反应延迟">
                <span>提前量</span>
                <select v-model.number="offsetMs" class="mini-select">
                  <option v-for="opt in OFFSET_OPTIONS" :key="opt.value" :value="opt.value">
                    {{ opt.label }}
                  </option>
                </select>
              </label>

              <div class="shift-group" title="对所有已打点行进行整体时间偏移">
                <span class="shift-label">整体偏移</span>
                <button
                  type="button"
                  class="tool-btn"
                  :disabled="timedCount === 0"
                  @click="handleShiftAll(-0.5)"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  class="tool-btn"
                  :disabled="timedCount === 0"
                  @click="handleShiftAll(-0.1)"
                >
                  -0.1s
                </button>
                <button
                  type="button"
                  class="tool-btn"
                  :disabled="timedCount === 0"
                  @click="handleShiftAll(0.1)"
                >
                  +0.1s
                </button>
                <button
                  type="button"
                  class="tool-btn"
                  :disabled="timedCount === 0"
                  @click="handleShiftAll(0.5)"
                >
                  +0.5s
                </button>
              </div>
            </div>

            <div class="toolbar-right">
              <button
                type="button"
                class="tool-btn"
                :class="{ 'is-active': showTranslation }"
                @click="showTranslation = !showTranslation"
              >
                译文列
              </button>
              <button
                v-if="hasTranslations"
                type="button"
                class="tool-btn"
                @click="handleClearAllTranslations"
              >
                清除译文
              </button>
              <button
                type="button"
                class="tool-btn"
                :disabled="rows.length <= 1"
                @click="handleSortByTime"
              >
                按时间排序
              </button>
              <button
                type="button"
                class="tool-btn"
                :disabled="timedCount === 0"
                @click="handleClearAllTimestamps"
              >
                清空时间戳
              </button>
              <button
                type="button"
                class="tool-btn"
                :disabled="!canUndo"
                title="撤销 (Ctrl+Z)"
                @click="handleUndo"
              >
                撤销
              </button>
              <button
                type="button"
                class="tool-btn"
                :disabled="!canRedo"
                title="重做 (Ctrl+Y)"
                @click="handleRedo"
              >
                重做
              </button>
              <button type="button" class="tool-btn" @click="handleAddEmptyRow">+ 加一行</button>
            </div>
          </div>

          <div ref="listScrollRef" class="sync-list">
            <div v-if="rows.length === 0" class="empty-sync">
              <p>当前暂无歌词行，可切换到「LRC 源码」粘贴整段歌词，或直接添加新行</p>
              <div class="empty-sync-actions">
                <button type="button" class="primary-btn" @click="switchMode('source')">
                  去粘贴歌词文本
                </button>
                <button type="button" class="ghost-btn" @click="handleAddEmptyRow">
                  添加空白行
                </button>
              </div>
            </div>

            <div
              v-for="(row, index) in rows"
              :key="row.id"
              :ref="(el) => setRowRef(row.id, el)"
              class="sync-row"
              :class="{
                'is-selected': index === selectedIndex,
                'is-playing': index === playingRowIndex
              }"
              @click="selectedIndex = index"
            >
              <div class="row-index">
                <span v-if="index === playingRowIndex" class="playing-dot" title="当前播放位置" />
                <span>{{ String(index + 1).padStart(2, '0') }}</span>
              </div>

              <div class="row-time-cell" @click.stop="selectedIndex = index">
                <button
                  type="button"
                  class="icon-mini-btn"
                  :disabled="row.time === null"
                  title="跳转到此时间戳试听"
                  @click="handleJumpToRow(row.time)"
                >
                  ▶
                </button>
                <button
                  type="button"
                  class="icon-mini-btn"
                  title="提前 0.1 秒"
                  @click="nudgeRowTime(index, -0.1)"
                >
                  -
                </button>
                <input
                  :value="row.time !== null ? formatTimecode(row.time) : ''"
                  type="text"
                  class="time-input"
                  placeholder="--:--.--"
                  aria-label="时间戳"
                  @blur="handleTimestampCommit(index, $event)"
                  @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                />
                <button
                  type="button"
                  class="icon-mini-btn"
                  title="延后 0.1 秒"
                  @click="nudgeRowTime(index, 0.1)"
                >
                  +
                </button>
              </div>

              <div class="row-text-cell" :class="{ 'has-translation': showTranslation }">
                <input
                  v-model="row.text"
                  type="text"
                  class="lyric-input"
                  placeholder="输入歌词原文..."
                  @focus="selectedIndex = index"
                  @input="isDirty = true"
                />
                <input
                  v-if="showTranslation"
                  v-model="row.translation"
                  type="text"
                  class="lyric-input lyric-input--trans"
                  placeholder="译文（可选）"
                  @focus="selectedIndex = index"
                  @input="isDirty = true"
                />
              </div>

              <div class="row-actions" @click.stop="selectedIndex = index">
                <button
                  type="button"
                  class="icon-mini-btn icon-mini-btn--accent"
                  title="为本行打上当前时间戳"
                  @click="stampRow(index, false)"
                >
                  打点
                </button>
                <button
                  type="button"
                  class="icon-mini-btn"
                  title="清除本行时间戳"
                  :disabled="row.time === null"
                  @click="clearRowTime(index)"
                >
                  清时
                </button>
                <button
                  type="button"
                  class="icon-mini-btn"
                  title="在下方插入一行"
                  @click="handleInsertRowAfter(index)"
                >
                  +行
                </button>
                <button
                  type="button"
                  class="icon-mini-btn icon-mini-btn--danger"
                  title="删除本行"
                  @click="handleDeleteRow(index)"
                >
                  删
                </button>
              </div>
            </div>
          </div>
        </template>

        <!-- Source Mode -->
        <template v-else>
          <div class="source-wrap">
            <div class="source-bar">
              <span class="source-tip">
                可直接粘贴纯文本歌词或标准 LRC，切换至「打轴模式」后即可边播放边打时间戳
              </span>
              <button
                type="button"
                class="tool-btn"
                :disabled="!sourceText.trim()"
                @click="switchMode('sync')"
              >
                进入打轴模式 →
              </button>
            </div>
            <textarea
              v-model="sourceText"
              class="source-textarea"
              placeholder="在此粘贴歌词文本或 LRC 源码，例如：&#10;第一句歌词&#10;第二句歌词&#10;&#10;或带时间戳格式：&#10;[00:12.00]第一句歌词"
              :disabled="isSaving"
              @input="isDirty = true"
            />
          </div>
        </template>

        <p v-if="saveError" class="error-text">{{ saveError }}</p>

        <!-- Footer -->
        <footer class="dialog-footer">
          <span class="shortcut-hint">
            <template v-if="mode === 'sync'">
              已打点 {{ timedCount }} / {{ rows.length }} 行 · 快捷键：Enter 打点并下一行 / Space
              播放暂停 / ↑↓ 选行 / ←→ ±2s / Esc 退出输入框
            </template>
            <template v-else> 支持标准 LRC 时间标签（[mm:ss.xx]）与双语歌词 </template>
          </span>

          <div class="footer-actions">
            <button type="button" class="ghost-btn" :disabled="isSaving" @click="close">
              取消
            </button>
            <button type="button" class="primary-btn" :disabled="isSaving" @click="handleSave">
              {{ isSaving ? '保存中...' : '保存歌词' }}
            </button>
          </div>
        </footer>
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
  padding: 18px;
  background-color: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
}

.dialog-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  max-width: 1040px;
  height: min(720px, 90vh);
  padding: 18px 20px;
  border-radius: 14px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.48);
  user-select: none;
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.dialog-header h2 {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text);
  white-space: nowrap;
}

.tab-group {
  display: inline-flex;
  padding: 3px;
  border-radius: 8px;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  flex-shrink: 0;
}

.tab-btn {
  padding: 4px 12px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 500;
  cursor: default;
}

.tab-btn.is-active {
  background-color: var(--color-surface);
  color: var(--color-text);
}

.track-pill {
  padding: 2px 10px;
  border-radius: 999px;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  font-size: 12px;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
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
  flex-shrink: 0;
}

.dialog-close svg {
  width: 12px;
  height: 12px;
}

.dialog-close:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

/* Mini Player Bar */
.mini-player {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 14px;
  border-radius: 10px;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  flex-shrink: 0;
}

.mini-player-left {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.play-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  background-color: var(--color-accent);
  color: #ffffff;
  cursor: default;
}

.play-btn:hover {
  opacity: 0.9;
}

.play-btn svg {
  width: 15px;
  height: 15px;
}

.nudge-btn {
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  cursor: default;
}

.nudge-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.mini-progress-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.timecode-live,
.timecode-total {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.timecode-live {
  color: var(--color-accent);
  font-weight: 600;
  min-width: 62px;
}

.timecode-total {
  color: var(--color-text-muted);
  min-width: 62px;
  text-align: right;
}

.mini-progress-track {
  position: relative;
  flex: 1;
  height: 8px;
  border-radius: 999px;
  background-color: var(--color-hover);
  overflow: hidden;
  cursor: default;
}

.mini-progress-fill {
  height: 100%;
  border-radius: 999px;
  background-color: var(--color-accent);
}

.speed-group {
  display: inline-flex;
  gap: 3px;
  padding: 2px;
  border-radius: 7px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  flex-shrink: 0;
}

.speed-btn {
  height: 24px;
  padding: 0 7px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  cursor: default;
}

.speed-btn:hover {
  color: var(--color-text);
}

.speed-btn.is-active {
  background-color: var(--color-accent-soft);
  color: var(--color-accent);
  font-weight: 600;
}

/* Sync Toolbar */
.sync-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  flex-shrink: 0;
}

.toolbar-left,
.toolbar-right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.stamp-btn {
  height: 32px;
  padding: 0 14px;
  font-size: 12px;
}

.inline-select-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--color-text-muted);
}

.mini-select {
  height: 30px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 12px;
  outline: none;
  cursor: default;
}

.shift-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding-left: 6px;
  border-left: 1px solid var(--color-border);
}

.shift-label {
  font-size: 12px;
  color: var(--color-text-muted);
  margin-right: 2px;
}

.tool-btn {
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background-color: var(--color-bg);
  color: var(--color-text-muted);
  font-size: 12px;
  cursor: default;
}

.tool-btn:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.tool-btn.is-active {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
  color: var(--color-accent);
}

.tool-btn:disabled {
  opacity: 0.45;
}

/* Sync Rows List */
.sync-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-height: 0;
  padding: 8px;
  border-radius: 10px;
  background-color: var(--color-bg);
  border: 1px solid var(--color-border);
  overflow-y: auto;
  overflow-x: hidden;
}

.empty-sync {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  flex: 1;
  color: var(--color-text-muted);
  font-size: 13px;
}

.empty-sync-actions {
  display: flex;
  gap: 10px;
}

.sync-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid transparent;
  border-left: 3px solid transparent;
  flex-shrink: 0;
  transition:
    background-color 0.1s ease,
    border-color 0.1s ease;
}

.sync-row:hover {
  background-color: var(--color-hover);
}

.sync-row.is-playing {
  background-color: rgba(16, 185, 129, 0.08);
}

.sync-row.is-selected {
  background-color: var(--color-accent-soft);
  border-left-color: var(--color-accent);
}

.row-index {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 5px;
  width: 34px;
  font-size: 11px;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.playing-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background-color: var(--color-accent);
  flex-shrink: 0;
}

.row-time-cell {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.time-input {
  width: 74px;
  height: 28px;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background-color: var(--color-surface);
  color: var(--color-text);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12px;
  text-align: center;
  outline: none;
}

.time-input:focus {
  border-color: var(--color-accent);
}

.row-text-cell {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  flex: 1;
  min-width: 0;
}

.row-text-cell.has-translation {
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
}

.lyric-input {
  width: 100%;
  min-width: 0;
  height: 28px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background-color: var(--color-surface);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
}

.lyric-input--trans {
  color: var(--color-text-muted);
}

.lyric-input:focus {
  border-color: var(--color-accent);
  color: var(--color-text);
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.icon-mini-btn {
  height: 26px;
  min-width: 24px;
  padding: 0 6px;
  border: 1px solid var(--color-border);
  border-radius: 5px;
  background-color: var(--color-surface);
  color: var(--color-text-muted);
  font-size: 11px;
  cursor: default;
}

.icon-mini-btn:hover:not(:disabled) {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.icon-mini-btn--accent {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.icon-mini-btn--danger:hover:not(:disabled) {
  border-color: rgba(244, 63, 94, 0.5);
  color: #f43f5e;
}

.icon-mini-btn:disabled {
  opacity: 0.4;
}

/* Source Mode */
.source-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
  min-height: 0;
}

.source-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-shrink: 0;
}

.source-tip {
  font-size: 12px;
  color: var(--color-text-muted);
}

.source-textarea {
  flex: 1;
  min-height: 0;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 13px;
  line-height: 1.7;
  resize: none;
  outline: none;
  user-select: text;
}

.source-textarea:focus {
  border-color: var(--color-accent);
}

.error-text {
  font-size: 12px;
  color: #f43f5e;
  flex-shrink: 0;
}

.dialog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
}

.shortcut-hint {
  font-size: 12px;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.footer-actions {
  display: flex;
  gap: 10px;
  flex-shrink: 0;
}

.ghost-btn,
.primary-btn {
  height: 34px;
  padding: 0 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: default;
  white-space: nowrap;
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
  opacity: 0.55;
}
</style>
