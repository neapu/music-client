import { computed, ref, type ComputedRef, type Ref } from 'vue'
import { DEFAULT_SETTINGS, type AppSettings } from '../../../shared/settings'

const settings = ref<AppSettings>({ ...DEFAULT_SETTINGS })
const isLoaded = ref(false)

export interface UseSettingsReturn {
  settings: Ref<AppSettings>
  isLoaded: Ref<boolean>
  backgroundUrl: ComputedRef<string>
  initSettings: () => Promise<void>
  saveSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>
  pickBackground: () => Promise<AppSettings | null>
  removeBackground: () => Promise<AppSettings>
}

function applyThemeToDocument(next: AppSettings): void {
  const root = document.documentElement
  root.dataset.theme = next.theme
  if (next.backgroundImage) {
    root.dataset.hasBg = 'true'
  } else {
    delete root.dataset.hasBg
  }
}

export function useSettings(): UseSettingsReturn {
  const backgroundUrl = computed(() => {
    if (!settings.value.backgroundImage) return ''
    return `app-bg://local/${encodeURIComponent(settings.value.backgroundImage)}`
  })

  async function initSettings(): Promise<void> {
    if (isLoaded.value) return
    const loaded = await window.api.settings.get()
    settings.value = loaded
    applyThemeToDocument(loaded)
    isLoaded.value = true
  }

  async function saveSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
    const updated = await window.api.settings.update(partial)
    settings.value = updated
    applyThemeToDocument(updated)
    return updated
  }

  async function pickBackground(): Promise<AppSettings | null> {
    const updated = await window.api.settings.selectBackground()
    if (updated) {
      settings.value = updated
      applyThemeToDocument(updated)
    }
    return updated
  }

  async function removeBackground(): Promise<AppSettings> {
    const updated = await window.api.settings.clearBackground()
    settings.value = updated
    applyThemeToDocument(updated)
    return updated
  }

  return {
    settings,
    isLoaded,
    backgroundUrl,
    initSettings,
    saveSettings,
    pickBackground,
    removeBackground
  }
}
