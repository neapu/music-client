import { ref, type Ref } from 'vue'

export interface AudioOutputDevice {
  deviceId: string
  label: string
}

const outputDevices = ref<AudioOutputDevice[]>([{ deviceId: 'default', label: '系统默认输出设备' }])
const isRefreshing = ref(false)
const errorMessage = ref('')
let listenerRegistered = false
let permissionAttempted = false

async function enumerateOutputDevices(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return []
  }
  const all = await navigator.mediaDevices.enumerateDevices()
  return all.filter((device) => device.kind === 'audiooutput')
}

async function ensureDeviceLabels(devices: MediaDeviceInfo[]): Promise<MediaDeviceInfo[]> {
  const hasLabels = devices.some((d) => Boolean(d.label.trim()))
  if (hasLabels || permissionAttempted || !navigator.mediaDevices?.getUserMedia) {
    return devices
  }

  permissionAttempted = true
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    for (const track of stream.getTracks()) {
      track.stop()
    }
    return await enumerateOutputDevices()
  } catch {
    return devices
  }
}

function normalizeDevices(rawDevices: MediaDeviceInfo[]): AudioOutputDevice[] {
  const defaultEntry = rawDevices.find((d) => d.deviceId === 'default')
  const defaultLabel = defaultEntry?.label?.trim()
    ? `系统默认 (${defaultEntry.label.trim().replace(/^Default\s*-\s*/i, '')})`
    : '系统默认输出设备'

  const result: AudioOutputDevice[] = [{ deviceId: 'default', label: defaultLabel }]
  const seen = new Set<string>(['default', 'communications'])

  let unnamedIndex = 1
  for (const device of rawDevices) {
    if (!device.deviceId || seen.has(device.deviceId)) continue
    seen.add(device.deviceId)
    const label = device.label.trim() || `音频输出设备 ${unnamedIndex++}`
    result.push({
      deviceId: device.deviceId,
      label
    })
  }

  return result
}

async function refreshDevices(): Promise<AudioOutputDevice[]> {
  if (isRefreshing.value) return outputDevices.value
  isRefreshing.value = true
  errorMessage.value = ''

  try {
    let raw = await enumerateOutputDevices()
    raw = await ensureDeviceLabels(raw)
    outputDevices.value = normalizeDevices(raw)
    return outputDevices.value
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '获取输出设备失败'
    return outputDevices.value
  } finally {
    isRefreshing.value = false
  }
}

function ensureDeviceChangeListener(): void {
  if (listenerRegistered || !navigator.mediaDevices?.addEventListener) return
  listenerRegistered = true
  navigator.mediaDevices.addEventListener('devicechange', () => {
    void refreshDevices()
  })
}

export interface UseAudioDevicesReturn {
  outputDevices: Ref<AudioOutputDevice[]>
  isRefreshing: Ref<boolean>
  errorMessage: Ref<string>
  refreshDevices: () => Promise<AudioOutputDevice[]>
}

export function useAudioDevices(): UseAudioDevicesReturn {
  ensureDeviceChangeListener()

  return {
    outputDevices,
    isRefreshing,
    errorMessage,
    refreshDevices
  }
}
