<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAudioDevices } from '../composables/useAudioDevices'
import { usePlayer } from '../composables/usePlayer'
import { useSettings } from '../composables/useSettings'
import { useToast } from '../composables/useToast'
import { THEME_PRESETS } from '../constants/themes'
import type { ThemeId } from '../../../shared/settings'

const { settings, backgroundUrl, saveSettings, pickBackground, removeBackground } = useSettings()
const { outputDevices, isRefreshing, refreshDevices } = useAudioDevices()
const { applyOutputDevice } = usePlayer()
const { showToast } = useToast()

const serverUrlInput = ref(settings.value.serverUrl)
const saveFeedback = ref('')
const blurValue = ref(settings.value.backgroundBlur)
const opacityValue = ref(settings.value.backgroundOpacity)
const selectedDrive = ref('auto')
const selectedOutputDevice = ref(settings.value.outputDeviceId)

const isSavedOutputMissing = computed(() => {
  const id = selectedOutputDevice.value
  if (!id || id === 'default') return false
  return !outputDevices.value.some((device) => device.deviceId === id)
})

onMounted(() => {
  void refreshDevices()
})

watch(
  () => settings.value.outputDeviceId,
  (val) => {
    selectedOutputDevice.value = val
  }
)

watch(
  () => settings.value.serverUrl,
  (val) => {
    serverUrlInput.value = val
  }
)

watch(
  () => settings.value.backgroundBlur,
  (val) => {
    blurValue.value = val
  }
)

watch(
  () => settings.value.backgroundOpacity,
  (val) => {
    opacityValue.value = val
  }
)

const hasBackground = computed(() => Boolean(settings.value.backgroundImage))
const darkThemes = computed(() => THEME_PRESETS.filter((preset) => preset.mode === 'dark'))
const lightThemes = computed(() => THEME_PRESETS.filter((preset) => preset.mode === 'light'))

const handleSaveServerUrl = async (): Promise<void> => {
  await saveSettings({ serverUrl: serverUrlInput.value.trim() })
  saveFeedback.value = '已保存'
  setTimeout(() => {
    saveFeedback.value = ''
  }, 2000)
}

const handleSelectTheme = async (themeId: ThemeId): Promise<void> => {
  await saveSettings({ theme: themeId })
}

const handleBlurInput = (event: Event): void => {
  const value = Number((event.target as HTMLInputElement).value)
  blurValue.value = value
  settings.value.backgroundBlur = value
}

const handleBlurCommit = async (): Promise<void> => {
  await saveSettings({ backgroundBlur: blurValue.value })
}

const handleOpacityInput = (event: Event): void => {
  const value = Number((event.target as HTMLInputElement).value)
  opacityValue.value = value
  settings.value.backgroundOpacity = value
}

const handleOpacityCommit = async (): Promise<void> => {
  await saveSettings({ backgroundOpacity: opacityValue.value })
}

const handleOutputDeviceChange = async (): Promise<void> => {
  const deviceId = selectedOutputDevice.value
  await saveSettings({ outputDeviceId: deviceId })
  const applied = await applyOutputDevice(deviceId)
  if (applied) {
    const label =
      outputDevices.value.find((d) => d.deviceId === deviceId)?.label ?? '系统默认输出设备'
    showToast(`音频输出已切换至：${label}`, 'success')
  }
}

const handleRefreshOutputDevices = async (): Promise<void> => {
  const list = await refreshDevices()
  showToast(`已刷新音频输出设备（共 ${list.length} 项）`, 'info')
}
</script>

<template>
  <section class="settings-page">
    <header class="settings-header">
      <h1>设置</h1>
      <p>配置服务器连接、界面主题与个性化背景</p>
    </header>

    <!-- 服务器 URL -->
    <div class="settings-card">
      <div class="card-title">服务器 URL</div>
      <p class="card-desc">用于连接远程音乐服务端点（例如 http://localhost:3000）</p>
      <form class="server-form" @submit.prevent="handleSaveServerUrl">
        <input
          v-model="serverUrlInput"
          type="url"
          class="text-input"
          placeholder="https://music.example.com"
          aria-label="服务器 URL"
        />
        <button type="submit" class="primary-btn">保存</button>
        <span v-if="saveFeedback" class="save-tip">{{ saveFeedback }}</span>
      </form>
    </div>

    <!-- 光驱 -->
    <div class="settings-card">
      <div class="card-title">光驱</div>
      <p class="card-desc">选择用于读取音频 CD 的光驱设备</p>
      <div class="select-row">
        <select v-model="selectedDrive" class="select-input" aria-label="光驱">
          <option value="auto">自动检测（默认光驱）</option>
          <option value="drive-d">D: - HL-DT-ST DVDRAM GH24NSD5</option>
          <option value="drive-e">E: - PIONEER BD-RW BDR-212</option>
        </select>
        <button type="button" class="ghost-btn">刷新设备</button>
      </div>
    </div>

    <!-- 输出设备 -->
    <div class="settings-card">
      <div class="card-title">输出设备</div>
      <p class="card-desc">选择音频播放使用的输出设备，切换后实时生效</p>
      <div class="select-row">
        <select
          v-model="selectedOutputDevice"
          class="select-input"
          aria-label="输出设备"
          @change="handleOutputDeviceChange"
        >
          <option v-if="isSavedOutputMissing" :value="selectedOutputDevice" disabled>
            已保存设备（当前未连接）
          </option>
          <option v-for="device in outputDevices" :key="device.deviceId" :value="device.deviceId">
            {{ device.label }}
          </option>
        </select>
        <button
          type="button"
          class="ghost-btn"
          :disabled="isRefreshing"
          @click="handleRefreshOutputDevices"
        >
          {{ isRefreshing ? '刷新中...' : '刷新设备' }}
        </button>
      </div>
    </div>

    <!-- 颜色主题 -->
    <div class="settings-card">
      <div class="card-title">颜色主题</div>
      <p class="card-desc">选择预设主题配色，切换后立即生效并自动保存</p>
      <div class="theme-group">
        <span class="theme-group-label">深色主题</span>
        <div class="theme-grid">
          <button
            v-for="preset in darkThemes"
            :key="preset.id"
            type="button"
            class="theme-option"
            :class="{ 'is-active': settings.theme === preset.id }"
            @click="handleSelectTheme(preset.id)"
          >
            <span class="theme-swatch" :style="{ backgroundColor: preset.bg }">
              <span class="swatch-surface" :style="{ backgroundColor: preset.surface }" />
              <span class="swatch-accent" :style="{ backgroundColor: preset.accent }" />
            </span>
            <span class="theme-name">{{ preset.name }}</span>
          </button>
        </div>
      </div>

      <div class="theme-group">
        <span class="theme-group-label">浅色主题</span>
        <div class="theme-grid">
          <button
            v-for="preset in lightThemes"
            :key="preset.id"
            type="button"
            class="theme-option"
            :class="{ 'is-active': settings.theme === preset.id }"
            @click="handleSelectTheme(preset.id)"
          >
            <span class="theme-swatch" :style="{ backgroundColor: preset.bg }">
              <span class="swatch-surface" :style="{ backgroundColor: preset.surface }" />
              <span class="swatch-accent" :style="{ backgroundColor: preset.accent }" />
            </span>
            <span class="theme-name">{{ preset.name }}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 背景图 -->
    <div class="settings-card">
      <div class="card-title">背景图</div>
      <p class="card-desc">自定义窗口背景图片，图片将保存在本地数据目录的 background 文件夹中</p>

      <div class="bg-actions">
        <button type="button" class="primary-btn" @click="pickBackground">选择背景图</button>
        <button v-if="hasBackground" type="button" class="ghost-btn" @click="removeBackground">
          清除背景图
        </button>
      </div>

      <div v-if="hasBackground" class="bg-details">
        <div class="bg-preview" :style="{ backgroundImage: `url('${backgroundUrl}')` }" />

        <div class="bg-sliders">
          <div class="slider-field">
            <div class="slider-label-row">
              <span>模糊度</span>
              <span class="slider-value">{{ blurValue }} px</span>
            </div>
            <input
              type="range"
              class="settings-range"
              min="0"
              max="40"
              step="1"
              :value="blurValue"
              aria-label="背景图模糊度"
              @input="handleBlurInput"
              @change="handleBlurCommit"
            />
          </div>

          <div class="slider-field">
            <div class="slider-label-row">
              <span>不透明度</span>
              <span class="slider-value">{{ opacityValue }}%</span>
            </div>
            <input
              type="range"
              class="settings-range"
              min="0"
              max="100"
              step="1"
              :value="opacityValue"
              aria-label="背景图不透明度"
              @input="handleOpacityInput"
              @change="handleOpacityCommit"
            />
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.settings-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
  padding: 28px 32px 40px;
}

.settings-header h1 {
  font-size: 22px;
  font-weight: 600;
  color: var(--color-text);
}

.settings-header p {
  margin-top: 4px;
  font-size: 13px;
  color: var(--color-text-muted);
}

.settings-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px 20px;
  border-radius: 12px;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  backdrop-filter: blur(12px);
}

.card-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text);
}

.card-desc {
  font-size: 13px;
  color: var(--color-text-muted);
}

.server-form {
  display: flex;
  align-items: center;
  gap: 10px;
}

.text-input {
  flex: 1;
  min-width: 0;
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

.text-input:focus {
  border-color: var(--color-accent);
}

.select-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.select-input {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
  cursor: pointer;
  transition: border-color 0.15s ease;
}

.select-input:focus {
  border-color: var(--color-accent);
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
  cursor: pointer;
  transition: opacity 0.15s ease;
  flex-shrink: 0;
}

.primary-btn:hover {
  opacity: 0.9;
}

.ghost-btn {
  height: 36px;
  padding: 0 14px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.ghost-btn:hover {
  background-color: var(--color-hover);
  color: var(--color-text);
}

.save-tip {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-accent);
}

/* Themes */
.theme-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.theme-group-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-muted);
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(110px, 1fr));
  gap: 10px;
}

.theme-option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 10px;
  border-radius: 10px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.theme-option:hover {
  border-color: var(--color-text-muted);
}

.theme-option.is-active {
  border-color: var(--color-accent);
  background-color: var(--color-accent-soft);
}

.theme-swatch {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  width: 100%;
  height: 44px;
  padding: 6px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  overflow: hidden;
}

.swatch-surface {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 34%;
  border-right: 1px solid rgba(128, 128, 128, 0.2);
}

.swatch-accent {
  width: 14px;
  height: 14px;
  border-radius: 50%;
}

.theme-name {
  font-size: 12px;
  font-weight: 500;
}

/* Background image */
.bg-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.bg-details {
  display: flex;
  gap: 18px;
  align-items: center;
  padding-top: 6px;
}

.bg-preview {
  width: 140px;
  height: 84px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background-size: cover;
  background-position: center;
  flex-shrink: 0;
}

.bg-sliders {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
  min-width: 0;
}

.slider-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.slider-label-row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--color-text);
}

.slider-value {
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.settings-range {
  width: 100%;
  accent-color: var(--color-accent);
  cursor: pointer;
}
</style>
