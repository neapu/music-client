export type ThemeId =
  | 'dark-emerald'
  | 'midnight-blue'
  | 'crimson-velvet'
  | 'amber-gold'
  | 'light-clean'
  | 'light-sky'
  | 'light-rose'
  | 'light-amber'

export interface AppSettings {
  serverUrl: string
  theme: ThemeId
  backgroundImage: string
  backgroundBlur: number
  backgroundOpacity: number
  outputDeviceId: string
}

export const DEFAULT_SETTINGS: AppSettings = {
  serverUrl: 'http://localhost:6782',
  theme: 'dark-emerald',
  backgroundImage: '',
  backgroundBlur: 12,
  backgroundOpacity: 35,
  outputDeviceId: 'default'
}

export const VALID_THEMES: ReadonlySet<ThemeId> = new Set([
  'dark-emerald',
  'midnight-blue',
  'crimson-velvet',
  'amber-gold',
  'light-clean',
  'light-sky',
  'light-rose',
  'light-amber'
])
