export type ThemeId =
  | 'dark-emerald'
  | 'midnight-blue'
  | 'crimson-velvet'
  | 'amber-gold'
  | 'light-clean'
  | 'light-sky'
  | 'light-rose'
  | 'light-amber'

export type LlmProvider = 'anthropic' | 'openai'
export type CloseBehavior = 'ask' | 'tray' | 'exit'
export type ProxyMode = 'system' | 'direct'

export interface AppSettings {
  serverUrl: string
  proxyMode: ProxyMode
  theme: ThemeId
  backgroundImage: string
  backgroundBlur: number
  backgroundOpacity: number
  outputDeviceId: string
  cdDrivePath: string
  closeBehavior: CloseBehavior
  llmProvider: LlmProvider
  llmBaseUrl: string
  llmApiKey: string
  llmModel: string
}

export const LLM_PROVIDER_DEFAULTS: Record<LlmProvider, { baseUrl: string; model: string }> = {
  anthropic: {
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5'
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini'
  }
}

export const DEFAULT_SETTINGS: AppSettings = {
  serverUrl: 'http://localhost:6782',
  proxyMode: 'system',
  theme: 'dark-emerald',
  backgroundImage: '',
  backgroundBlur: 12,
  backgroundOpacity: 35,
  outputDeviceId: 'default',
  cdDrivePath: 'auto',
  closeBehavior: 'ask',
  llmProvider: 'anthropic',
  llmBaseUrl: LLM_PROVIDER_DEFAULTS.anthropic.baseUrl,
  llmApiKey: '',
  llmModel: LLM_PROVIDER_DEFAULTS.anthropic.model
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

export const VALID_LLM_PROVIDERS: ReadonlySet<LlmProvider> = new Set(['anthropic', 'openai'])
export const VALID_CLOSE_BEHAVIORS: ReadonlySet<CloseBehavior> = new Set(['ask', 'tray', 'exit'])
export const VALID_PROXY_MODES: ReadonlySet<ProxyMode> = new Set(['system', 'direct'])
