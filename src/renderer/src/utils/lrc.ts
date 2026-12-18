export interface LyricLine {
  time: number | null
  texts: string[]
}

export interface ParsedLyrics {
  hasTimestamps: boolean
  lines: LyricLine[]
}

const TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
const META_TAG_REGEX = /^\[(ti|ar|al|by|offset|re|ve):.*\]$/i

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
