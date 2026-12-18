import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import { getStreamUrl } from '../api/client'
import type { Track } from '../api/types'
import { useSettings } from './useSettings'
import { useToast } from './useToast'

type SinkCapableAudioElement = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>
}

export type PlayMode = 'list' | 'single' | 'shuffle'

const queue = ref<Track[]>([])
const currentIndex = ref(-1)
const isPlaying = ref(false)
const isLoading = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const volume = ref(72)
const isMuted = ref(false)
const playMode = ref<PlayMode>('list')
const stopAfterCurrent = ref(false)

const currentTrack = computed<Track | null>(() => {
  if (currentIndex.value < 0 || currentIndex.value >= queue.value.length) {
    return null
  }
  return queue.value[currentIndex.value]
})

let audioInstance: SinkCapableAudioElement | null = null
let outputWatcherInitialized = false
let loadToken = 0

async function applySinkIdToAudio(
  audio: SinkCapableAudioElement,
  deviceId: string
): Promise<boolean> {
  if (typeof audio.setSinkId !== 'function') {
    return false
  }

  const sinkId = !deviceId || deviceId === 'default' ? '' : deviceId
  try {
    await audio.setSinkId(sinkId)
    return true
  } catch (error) {
    if (sinkId !== '') {
      try {
        await audio.setSinkId('')
      } catch {
        // ignore fallback failure
      }
      const { showToast } = useToast()
      showToast('指定输出设备不可用，已切换回系统默认输出设备', 'info')
    } else if (error instanceof Error) {
      const { showToast } = useToast()
      showToast(`切换输出设备失败：${error.message}`, 'error')
    }
    return false
  }
}

function disposeAudio(audio: SinkCapableAudioElement | null): void {
  if (!audio) return
  try {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  } catch {
    // ignore cleanup errors
  }
}

function createAudioElement(): SinkCapableAudioElement {
  const audio: SinkCapableAudioElement = new Audio()
  audio.preload = 'auto'
  audio.volume = volume.value / 100
  audio.muted = isMuted.value

  audio.addEventListener('timeupdate', () => {
    if (audio !== audioInstance) return
    currentTime.value = audio.currentTime
  })

  audio.addEventListener('loadedmetadata', () => {
    if (audio !== audioInstance) return
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      duration.value = audio.duration
    }
  })

  audio.addEventListener('durationchange', () => {
    if (audio !== audioInstance) return
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      duration.value = audio.duration
    }
  })

  audio.addEventListener('playing', () => {
    if (audio !== audioInstance) return
    isPlaying.value = true
    isLoading.value = false
  })

  audio.addEventListener('pause', () => {
    if (audio !== audioInstance) return
    isPlaying.value = false
  })

  audio.addEventListener('waiting', () => {
    if (audio !== audioInstance) return
    isLoading.value = true
  })

  audio.addEventListener('canplay', () => {
    if (audio !== audioInstance) return
    isLoading.value = false
  })

  audio.addEventListener('ended', () => {
    if (audio !== audioInstance) return
    handleTrackEnded()
  })

  audio.addEventListener('error', () => {
    if (audio !== audioInstance || !currentTrack.value) return
    isPlaying.value = false
    isLoading.value = false
    const { showToast } = useToast()
    showToast(`播放「${currentTrack.value.title}」失败`, 'error')
  })

  return audio
}

function pickRandomIndex(length: number, excludeIndex: number): number {
  if (length <= 1) return 0
  let next = Math.floor(Math.random() * length)
  if (next === excludeIndex) {
    next = (next + 1) % length
  }
  return next
}

async function startPlayback(audio: SinkCapableAudioElement): Promise<void> {
  try {
    await audio.play()
  } catch (error) {
    if (audio !== audioInstance) return
    if (error instanceof DOMException && error.name === 'AbortError') {
      return
    }
    isPlaying.value = false
    isLoading.value = false
  }
}

async function loadAndPlayIndex(index: number, autoplay = true): Promise<void> {
  if (index < 0 || index >= queue.value.length) return
  const token = ++loadToken
  const track = queue.value[index]

  const previous = audioInstance
  audioInstance = null
  disposeAudio(previous)

  currentIndex.value = index
  currentTime.value = 0
  duration.value = track.duration > 0 ? track.duration : 0
  isPlaying.value = false
  isLoading.value = autoplay

  const audio = createAudioElement()
  audioInstance = audio

  const { settings } = useSettings()
  const deviceId = settings.value.outputDeviceId
  if (deviceId && deviceId !== 'default') {
    await applySinkIdToAudio(audio, deviceId)
    if (token !== loadToken || audio !== audioInstance) {
      disposeAudio(audio)
      return
    }
  }

  audio.src = getStreamUrl(track.hash)
  audio.load()

  if (autoplay) {
    await startPlayback(audio)
  } else {
    isPlaying.value = false
  }
}

function handleTrackEnded(): void {
  const audio = audioInstance
  if (!audio) return

  if (stopAfterCurrent.value) {
    stopAfterCurrent.value = false
    isPlaying.value = false
    audio.currentTime = 0
    currentTime.value = 0
    return
  }

  if (playMode.value === 'single') {
    audio.currentTime = 0
    currentTime.value = 0
    void startPlayback(audio)
    return
  }

  if (queue.value.length === 0) {
    isPlaying.value = false
    return
  }

  const nextIndex =
    playMode.value === 'shuffle'
      ? pickRandomIndex(queue.value.length, currentIndex.value)
      : (currentIndex.value + 1) % queue.value.length

  void loadAndPlayIndex(nextIndex, true)
}

function stopAndReset(): void {
  loadToken += 1
  const previous = audioInstance
  audioInstance = null
  disposeAudio(previous)
  queue.value = []
  currentIndex.value = -1
  isPlaying.value = false
  isLoading.value = false
  currentTime.value = 0
  duration.value = 0
}

export interface UsePlayerReturn {
  queue: Ref<Track[]>
  currentIndex: Ref<number>
  currentTrack: ComputedRef<Track | null>
  isPlaying: Ref<boolean>
  isLoading: Ref<boolean>
  currentTime: Ref<number>
  duration: Ref<number>
  volume: Ref<number>
  isMuted: Ref<boolean>
  playMode: Ref<PlayMode>
  stopAfterCurrent: Ref<boolean>
  playFromList: (tracks: Track[], startHash: string) => void
  playAtIndex: (index: number) => void
  togglePlay: () => void
  playNext: () => void
  playPrev: () => void
  seek: (seconds: number) => void
  setVolume: (nextVolume: number) => void
  toggleMute: () => void
  cyclePlayMode: () => void
  toggleStopAfterCurrent: () => void
  removeFromQueueAt: (index: number) => void
  clearQueue: () => void
  syncUpdatedTrack: (updated: Track) => void
  removeTracksFromQueue: (hashes: Iterable<string>) => void
  applyOutputDevice: (deviceId: string) => Promise<boolean>
}

export function usePlayer(): UsePlayerReturn {
  if (!outputWatcherInitialized) {
    outputWatcherInitialized = true
    const { settings } = useSettings()
    watch(
      () => settings.value.outputDeviceId,
      (deviceId) => {
        if (audioInstance) {
          void applySinkIdToAudio(audioInstance, deviceId)
        }
      }
    )
  }

  async function applyOutputDevice(deviceId: string): Promise<boolean> {
    if (!audioInstance) {
      return true
    }
    return applySinkIdToAudio(audioInstance, deviceId)
  }

  function playFromList(tracks: Track[], startHash: string): void {
    if (tracks.length === 0) return
    const targetIndex = tracks.findIndex((t) => t.hash === startHash)
    if (targetIndex === -1) return

    if (currentTrack.value?.hash === startHash && audioInstance) {
      queue.value = [...tracks]
      currentIndex.value = targetIndex
      if (isPlaying.value) {
        audioInstance.currentTime = 0
        currentTime.value = 0
      } else {
        void startPlayback(audioInstance)
      }
      return
    }

    queue.value = [...tracks]
    void loadAndPlayIndex(targetIndex, true)
  }

  function playAtIndex(index: number): void {
    if (index < 0 || index >= queue.value.length) return
    void loadAndPlayIndex(index, true)
  }

  function togglePlay(): void {
    if (!currentTrack.value || !audioInstance) {
      if (queue.value.length > 0) {
        void loadAndPlayIndex(0, true)
      }
      return
    }
    if (isPlaying.value) {
      audioInstance.pause()
    } else {
      void startPlayback(audioInstance)
    }
  }

  function playNext(): void {
    if (queue.value.length === 0) return
    const nextIndex =
      playMode.value === 'shuffle'
        ? pickRandomIndex(queue.value.length, currentIndex.value)
        : (currentIndex.value + 1) % queue.value.length
    void loadAndPlayIndex(nextIndex, true)
  }

  function playPrev(): void {
    if (queue.value.length === 0) return
    if (audioInstance && audioInstance.currentTime > 3 && queue.value.length > 0) {
      audioInstance.currentTime = 0
      currentTime.value = 0
      return
    }
    const prevIndex =
      playMode.value === 'shuffle'
        ? pickRandomIndex(queue.value.length, currentIndex.value)
        : (currentIndex.value - 1 + queue.value.length) % queue.value.length
    void loadAndPlayIndex(prevIndex, true)
  }

  function seek(seconds: number): void {
    if (!currentTrack.value || !audioInstance) return
    const max = duration.value > 0 ? duration.value : 0
    const clamped = Math.max(0, Math.min(seconds, max))
    audioInstance.currentTime = clamped
    currentTime.value = clamped
  }

  function setVolume(nextVolume: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVolume)))
    volume.value = clamped
    if (audioInstance) {
      audioInstance.volume = clamped / 100
    }
    if (clamped > 0 && isMuted.value) {
      isMuted.value = false
      if (audioInstance) {
        audioInstance.muted = false
      }
    }
  }

  function toggleMute(): void {
    isMuted.value = !isMuted.value
    if (audioInstance) {
      audioInstance.muted = isMuted.value
    }
  }

  function cyclePlayMode(): void {
    const order: PlayMode[] = ['list', 'single', 'shuffle']
    const nextIndex = (order.indexOf(playMode.value) + 1) % order.length
    playMode.value = order[nextIndex]
  }

  function toggleStopAfterCurrent(): void {
    stopAfterCurrent.value = !stopAfterCurrent.value
  }

  function removeFromQueueAt(index: number): void {
    if (index < 0 || index >= queue.value.length) return
    const wasPlaying = isPlaying.value
    const nextQueue = [...queue.value]
    nextQueue.splice(index, 1)

    if (nextQueue.length === 0) {
      stopAndReset()
      return
    }

    queue.value = nextQueue
    if (index < currentIndex.value) {
      currentIndex.value -= 1
    } else if (index === currentIndex.value) {
      const nextIndex = Math.min(index, nextQueue.length - 1)
      void loadAndPlayIndex(nextIndex, wasPlaying)
    }
  }

  function clearQueue(): void {
    stopAndReset()
  }

  function syncUpdatedTrack(updated: Track): void {
    if (queue.value.length === 0) return
    queue.value = queue.value.map((item) => (item.hash === updated.hash ? updated : item))
  }

  function removeTracksFromQueue(hashes: Iterable<string>): void {
    const hashSet = new Set(hashes)
    if (hashSet.size === 0 || queue.value.length === 0) return

    const currentHash = currentTrack.value?.hash
    const wasPlaying = isPlaying.value
    const nextQueue = queue.value.filter((item) => !hashSet.has(item.hash))

    if (nextQueue.length === 0) {
      stopAndReset()
      return
    }

    queue.value = nextQueue
    if (currentHash && hashSet.has(currentHash)) {
      const nextIndex = Math.min(currentIndex.value, nextQueue.length - 1)
      void loadAndPlayIndex(Math.max(0, nextIndex), wasPlaying)
    } else if (currentHash) {
      currentIndex.value = nextQueue.findIndex((item) => item.hash === currentHash)
    }
  }

  return {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    isMuted,
    playMode,
    stopAfterCurrent,
    playFromList,
    playAtIndex,
    togglePlay,
    playNext,
    playPrev,
    seek,
    setVolume,
    toggleMute,
    cyclePlayMode,
    toggleStopAfterCurrent,
    removeFromQueueAt,
    clearQueue,
    syncUpdatedTrack,
    removeTracksFromQueue,
    applyOutputDevice
  }
}
