import type { ThemeId } from '../../../shared/settings'

export interface ThemePreset {
  id: ThemeId
  name: string
  mode: 'dark' | 'light'
  bg: string
  surface: string
  accent: string
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'dark-emerald',
    name: '深邃翡翠',
    mode: 'dark',
    bg: '#121216',
    surface: '#18181d',
    accent: '#1db954'
  },
  {
    id: 'midnight-blue',
    name: '午夜深蓝',
    mode: 'dark',
    bg: '#0f172a',
    surface: '#162033',
    accent: '#38bdf8'
  },
  {
    id: 'crimson-velvet',
    name: '暗夜绯红',
    mode: 'dark',
    bg: '#181114',
    surface: '#21171b',
    accent: '#f43f5e'
  },
  {
    id: 'amber-gold',
    name: '黑金琥珀',
    mode: 'dark',
    bg: '#141210',
    surface: '#1d1a16',
    accent: '#f59e0b'
  },
  {
    id: 'light-clean',
    name: '晨曦翡翠',
    mode: 'light',
    bg: '#f4f5f7',
    surface: '#ffffff',
    accent: '#10b981'
  },
  {
    id: 'light-sky',
    name: '晴空湛蓝',
    mode: 'light',
    bg: '#f0f5fa',
    surface: '#ffffff',
    accent: '#0284c7'
  },
  {
    id: 'light-rose',
    name: '樱花粉黛',
    mode: 'light',
    bg: '#fbf4f6',
    surface: '#ffffff',
    accent: '#e11d48'
  },
  {
    id: 'light-amber',
    name: '暖阳琥珀',
    mode: 'light',
    bg: '#faf6f0',
    surface: '#ffffff',
    accent: '#d97706'
  }
]
