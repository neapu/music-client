<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useAudioDevices } from '../composables/useAudioDevices'
import { usePlayer } from '../composables/usePlayer'
import { useSettings } from '../composables/useSettings'
import { useToast } from '../composables/useToast'
import { THEME_PRESETS } from '../constants/themes'
import type { CdDriveInfo } from '../../../shared/cd'
import {
  LLM_PROVIDER_DEFAULTS,
  type CloseBehavior,
  type LlmProvider,
  type ProxyMode,
  type ThemeId
} from '../../../shared/settings'

const { settings, backgroundUrl, saveSettings, pickBackground, removeBackground } = useSettings()
const { outputDevices, isRefreshing, refreshDevices } = useAudioDevices()
const { applyOutputDevice } = usePlayer()
const { showToast } = useToast()

const serverUrlInput = ref(settings.value.serverUrl)
const saveFeedback = ref('')
const selectedProxyMode = ref<ProxyMode>(settings.value.proxyMode)
const blurValue = ref(settings.value.backgroundBlur)
const opacityValue = ref(settings.value.backgroundOpacity)
const selectedDrive = ref(settings.value.cdDrivePath)
const cdDrives = ref<CdDriveInfo[]>([])
const isRefreshingDrives = ref(false)
const selectedOutputDevice = ref(settings.value.outputDeviceId)
const selectedCloseBehavior = ref<CloseBehavior>(settings.value.closeBehavior)
const llmProviderInput = ref<LlmProvider>(settings.value.llmProvider)
const llmBaseUrlInput = ref(settings.value.llmBaseUrl)
const llmApiKeyInput = ref(settings.value.llmApiKey)
const llmModelInput = ref(settings.value.llmModel)
const showApiKey = ref(false)
const llmSaveFeedback = ref('')

const isSavedOutputMissing = computed(() => {
  const id = selectedOutputDevice.value
  if (!id || id === 'default') return false
  return !outputDevices.value.some((device) => device.deviceId === id)
})

const isSavedDriveMissing = computed(() => {
  const id = selectedDrive.value
  if (!id || id === 'auto') return false
  return !cdDrives.value.some((drive) => drive.path === id)
})

const formatDriveLabel = (drive: CdDriveInfo): string => {
  const hw = [drive.vendor, drive.model].filter(Boolean).join(' ')
  const status = drive.hasDisc ? '（已放入光盘）' : ''
  return hw ? `${drive.path} - ${hw}${status}` : `${drive.path}${status}`
}

const refreshCdDrives = async (): Promise<CdDriveInfo[]> => {
  if (isRefreshingDrives.value) return cdDrives.value
  isRefreshingDrives.value = true
  try {
    cdDrives.value = await window.api.cd.listDrives()
    return cdDrives.value
  } finally {
    isRefreshingDrives.value = false
  }
}

onMounted(() => {
  void refreshDevices()
  void refreshCdDrives()
})

watch(
  () => settings.value.cdDrivePath,
  (val) => {
    selectedDrive.value = val
  }
)

watch(
  () => settings.value.outputDeviceId,
  (val) => {
    selectedOutputDevice.value = val
  }
)

watch(
  () => settings.value.closeBehavior,
  (val) => {
    selectedCloseBehavior.value = val
  }
)

watch(
  () => settings.value.llmProvider,
  (val) => {
    llmProviderInput.value = val
  }
)

watch(
  () => settings.value.llmBaseUrl,
  (val) => {
    llmBaseUrlInput.value = val
  }
)

watch(
  () => settings.value.llmApiKey,
  (val) => {
    llmApiKeyInput.value = val
  }
)

watch(
  () => settings.value.llmModel,
  (val) => {
    llmModelInput.value = val
  }
)

watch(
  () => settings.value.serverUrl,
  (val) => {
    serverUrlInput.value = val
  }
)

watch(
  () => settings.value.proxyMode,
  (val) => {
    selectedProxyMode.value = val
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

const handleProxyModeChange = async (): Promise<void> => {
  await saveSettings({ proxyMode: selectedProxyMode.value })
  showToast(
    selectedProxyMode.value === 'system' ? '已切换为使用系统代理' : '已切换为不使用代理',
    'success'
  )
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

const handleCdDriveChange = async (): Promise<void> => {
  await saveSettings({ cdDrivePath: selectedDrive.value })
  showToast('已保存光驱设置', 'success')
}

const handleRefreshCdDrives = async (): Promise<void> => {
  const list = await refreshCdDrives()
  showToast(list.length > 0 ? `检测到 ${list.length} 个光驱设备` : '未检测到光驱设备', 'info')
}

const handleCloseBehaviorChange = async (): Promise<void> => {
  await saveSettings({ closeBehavior: selectedCloseBehavior.value })
  showToast('已更新关闭窗口行为', 'success')
}

const handleLlmProviderChange = (): void => {
  const nextProvider = llmProviderInput.value
  const otherProvider: LlmProvider = nextProvider === 'anthropic' ? 'openai' : 'anthropic'
  const currentBase = llmBaseUrlInput.value.trim()
  const currentModel = llmModelInput.value.trim()

  if (!currentBase || currentBase === LLM_PROVIDER_DEFAULTS[otherProvider].baseUrl) {
    llmBaseUrlInput.value = LLM_PROVIDER_DEFAULTS[nextProvider].baseUrl
  }
  if (!currentModel || currentModel === LLM_PROVIDER_DEFAULTS[otherProvider].model) {
    llmModelInput.value = LLM_PROVIDER_DEFAULTS[nextProvider].model
  }
}

const handleSaveLlmSettings = async (): Promise<void> => {
  const provider = llmProviderInput.value
  await saveSettings({
    llmProvider: provider,
    llmBaseUrl: llmBaseUrlInput.value.trim() || LLM_PROVIDER_DEFAULTS[provider].baseUrl,
    llmApiKey: llmApiKeyInput.value.trim(),
    llmModel: llmModelInput.value.trim() || LLM_PROVIDER_DEFAULTS[provider].model
  })
  llmSaveFeedback.value = '已保存'
  setTimeout(() => {
    llmSaveFeedback.value = ''
  }, 2000)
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

    <!-- 网络代理 -->
    <div class="settings-card">
      <div class="card-title">网络代理</div>
      <p class="card-desc">
        控制应用网络请求（如 MusicBrainz、在线歌词、AI 翻译等）是否通过系统代理
      </p>
      <div class="select-row">
        <select
          v-model="selectedProxyMode"
          class="select-input"
          aria-label="网络代理"
          @change="handleProxyModeChange"
        >
          <option value="system">使用系统代理</option>
          <option value="direct">不使用代理</option>
        </select>
      </div>
    </div>

    <!-- 光驱 -->
    <div class="settings-card">
      <div class="card-title">光驱</div>
      <p class="card-desc">选择用于读取音频 CD 的光驱设备</p>
      <div class="select-row">
        <select
          v-model="selectedDrive"
          class="select-input"
          aria-label="光驱"
          @change="handleCdDriveChange"
        >
          <option value="auto">自动检测（默认光驱）</option>
          <option v-if="isSavedDriveMissing" :value="selectedDrive" disabled>
            {{ selectedDrive }}（当前未连接）
          </option>
          <option v-for="drive in cdDrives" :key="drive.path" :value="drive.path">
            {{ formatDriveLabel(drive) }}
          </option>
        </select>
        <button
          type="button"
          class="ghost-btn"
          :disabled="isRefreshingDrives"
          @click="handleRefreshCdDrives"
        >
          {{ isRefreshingDrives ? '刷新中...' : '刷新设备' }}
        </button>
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

    <!-- 关闭窗口行为 -->
    <div class="settings-card">
      <div class="card-title">关闭窗口</div>
      <p class="card-desc">设置点击窗口关闭按钮时的默认行为</p>
      <div class="select-row">
        <select
          v-model="selectedCloseBehavior"
          class="select-input"
          aria-label="关闭窗口行为"
          @change="handleCloseBehaviorChange"
        >
          <option value="ask">每次关闭时询问</option>
          <option value="tray">缩小到系统托盘</option>
          <option value="exit">直接退出应用</option>
        </select>
      </div>
    </div>

    <!-- AI 歌词翻译 -->
    <div class="settings-card">
      <div class="card-title">AI 歌词翻译</div>
      <p class="card-desc">配置大模型接口用于将外文歌词翻译为中文，兼容 Anthropic 与 OpenAI 格式</p>
      <form class="llm-form" @submit.prevent="handleSaveLlmSettings">
        <div class="llm-row">
          <label class="llm-field">
            <span class="llm-label">API 格式</span>
            <select
              v-model="llmProviderInput"
              class="select-input"
              aria-label="API 格式"
              @change="handleLlmProviderChange"
            >
              <option value="anthropic">Anthropic API</option>
              <option value="openai">OpenAI API</option>
            </select>
          </label>

          <label class="llm-field">
            <span class="llm-label">模型名称</span>
            <input
              v-model="llmModelInput"
              type="text"
              class="text-input"
              :placeholder="LLM_PROVIDER_DEFAULTS[llmProviderInput].model"
              aria-label="模型名称"
            />
          </label>
        </div>

        <label class="llm-field">
          <span class="llm-label">API Base URL</span>
          <input
            v-model="llmBaseUrlInput"
            type="url"
            class="text-input"
            :placeholder="LLM_PROVIDER_DEFAULTS[llmProviderInput].baseUrl"
            aria-label="API Base URL"
          />
        </label>

        <label class="llm-field">
          <span class="llm-label">API Key</span>
          <div class="key-input-row">
            <input
              v-model="llmApiKeyInput"
              :type="showApiKey ? 'text' : 'password'"
              class="text-input"
              placeholder="输入 API Key（保存在本地 SQLite 数据库）"
              autocomplete="off"
              aria-label="API Key"
            />
            <button type="button" class="ghost-btn" @click="showApiKey = !showApiKey">
              {{ showApiKey ? '隐藏' : '显示' }}
            </button>
          </div>
        </label>

        <div class="llm-actions">
          <button type="submit" class="primary-btn">保存配置</button>
          <span v-if="llmSaveFeedback" class="save-tip">{{ llmSaveFeedback }}</span>
        </div>
      </form>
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
  width: 100%;
  min-width: 0;
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
  font-size: 13px;
  outline: none;
  flex-shrink: 0;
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
  width: 100%;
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
  flex-shrink: 0;
  transition: border-color 0.15s ease;
}

.server-form > .text-input,
.key-input-row > .text-input,
.select-row > .select-input {
  flex: 1;
  width: auto;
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

.llm-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.llm-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.llm-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.llm-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-muted);
}

.key-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.llm-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 2px;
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
