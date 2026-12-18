import { Converter } from 'opencc-js'

export interface LyricLine {
  time: number | null
  texts: string[]
}

export interface ParsedLyrics {
  hasTimestamps: boolean
  lines: LyricLine[]
}

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
const META_TAG_REGEX = /^\[(ti|ar|al|by|offset|re|ve|x-translated):.*\]$/i
const TRANSLATED_TAG = '[x-translated:zh]'
const PLAIN_TRANS_PREFIX = '↳ '

let t2sConverter: ((text: string) => string) | null = null

function getT2SConverter(): (text: string) => string {
  if (!t2sConverter) {
    t2sConverter = Converter({ from: 't', to: 'cn' })
  }
  return t2sConverter
}

function parseTimestamp(minStr: string, secStr: string, fracStr?: string): number {
  const mins = Number(minStr)
  const secs = Number(secStr)
  let ms = 0
  if (fracStr) {
    if (fracStr.length === 1) ms = Number(fracStr) * 100
    else if (fracStr.length === 2) ms = Number(fracStr) * 10
    else ms = Number(fracStr.slice(0, 3))
  }
  return mins * 60 + secs + ms / 1000
}

export function formatLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, seconds)
  const mins = Math.floor(safe / 60)
  const secs = Math.floor(safe % 60)
  const centis = Math.floor((safe - Math.floor(safe)) * 100)
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}]`
}

export function parseLrc(raw: string): ParsedLyrics {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const rawLines = normalized.split('\n')

  const timedEntries: Array<{ time: number; text: string }> = []
  const plainLines: LyricLine[] = []

  for (const line of rawLines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (META_TAG_REGEX.test(trimmed)) continue

    const timestamps: number[] = []
    TIMESTAMP_REGEX.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = TIMESTAMP_REGEX.exec(trimmed)) !== null) {
      timestamps.push(parseTimestamp(match[1], match[2], match[3]))
    }

    if (timestamps.length > 0) {
      const content = trimmed.replace(TIMESTAMP_REGEX, '').trim()
      if (!content) continue
      for (const time of timestamps) {
        timedEntries.push({ time, text: content })
      }
    } else if (trimmed.startsWith(PLAIN_TRANS_PREFIX) && plainLines.length > 0) {
      const transText = trimmed.slice(PLAIN_TRANS_PREFIX.length).trim()
      if (transText) {
        plainLines[plainLines.length - 1].texts.push(transText)
      }
    } else {
      plainLines.push({ time: null, texts: [trimmed] })
    }
  }

  if (timedEntries.length === 0) {
    return {
      hasTimestamps: false,
      lines: plainLines
    }
  }

  timedEntries.sort((a, b) => a.time - b.time)

  const merged: LyricLine[] = []
  for (const entry of timedEntries) {
    const last = merged[merged.length - 1]
    if (last && last.time !== null && Math.abs(last.time - entry.time) < 0.05) {
      if (!last.texts.includes(entry.text)) {
        last.texts.push(entry.text)
      }
    } else {
      merged.push({ time: entry.time, texts: [entry.text] })
    }
  }

  return {
    hasTimestamps: true,
    lines: merged
  }
}

export function findActiveLineIndex(lines: LyricLine[], currentTime: number): number {
  if (lines.length === 0) return -1
  let active = -1
  for (let i = 0; i < lines.length; i += 1) {
    const time = lines[i].time
    if (time === null) continue
    if (currentTime + 0.15 >= time) {
      active = i
    } else {
      break
    }
  }
  return active
}

export function isAlreadyTranslated(raw: string, parsed: ParsedLyrics): boolean {
  if (/^\[x-translated:/im.test(raw)) {
    return true
  }
  return parsed.lines.some((line) => line.texts.length >= 2)
}

export function convertLyricsToSimplified(raw: string): string {
  const convert = getT2SConverter()
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')

  return lines
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed || META_TAG_REGEX.test(trimmed)) return line
      const prefixMatch = /^((?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+)(.*)$/.exec(line)
      if (prefixMatch) {
        return `${prefixMatch[1]}${convert(prefixMatch[2])}`
      }
      return convert(line)
    })
    .join('\n')
}

export function buildBilingualLrc(parsed: ParsedLyrics, translations: string[]): string {
  const out: string[] = [TRANSLATED_TAG]

  if (parsed.hasTimestamps) {
    for (let i = 0; i < parsed.lines.length; i += 1) {
      const line = parsed.lines[i]
      const orig = line.texts[0] ?? ''
      const trans = (translations[i] ?? '').trim()
      const ts = formatLrcTimestamp(line.time ?? 0)
      out.push(`${ts}${orig}`)
      if (trans && trans !== orig) {
        out.push(`${ts}${trans}`)
      }
    }
  } else {
    for (let i = 0; i < parsed.lines.length; i += 1) {
      const orig = parsed.lines[i].texts[0] ?? ''
      const trans = (translations[i] ?? '').trim()
      out.push(orig)
      if (trans && trans !== orig) {
        out.push(`${PLAIN_TRANS_PREFIX}${trans}`)
      }
    }
  }

  return out.join('\n')
}
