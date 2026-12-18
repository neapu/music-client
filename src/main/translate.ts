import { net } from 'electron'
import { LLM_PROVIDER_DEFAULTS } from '../shared/settings'
import { getSettings } from './db'

export interface TranslateTrackMeta {
  title?: string
  artist?: string
}

const SYSTEM_PROMPT = `你是一位专业的歌词翻译专家。
任务：将用户输入的外文歌词逐行翻译为自然、流畅、贴合歌曲意境的简体中文。
严格要求：
1. 输入是一个 JSON 字符串数组，包含按顺序排列的歌词行。
2. 你必须仅返回一个等长的 JSON 字符串数组（不要输出任何 Markdown 标记、解释或额外文本）。
3. 第 i 个元素必须是输入第 i 行的简体中文译文。
4. 如果某一行本身已经是简体中文、纯音乐符号、拟声词或空白，请保留空字符串 "" 或极简译文，但数组长度必须与输入完全一致。`

function buildAnthropicEndpoint(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '')
  if (clean.endsWith('/v1/messages')) return clean
  if (clean.endsWith('/v1')) return `${clean}/messages`
  return `${clean}/v1/messages`
}

function buildOpenAIEndpoint(baseUrl: string): string {
  const clean = baseUrl.replace(/\/+$/, '')
  if (clean.endsWith('/chat/completions')) return clean
  if (clean.endsWith('/v1')) return `${clean}/chat/completions`
  return `${clean}/v1/chat/completions`
}

function extractJsonArray(rawText: string, expectedLength: number): string[] {
  const trimmed = rawText.trim()
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed

  let parsed: unknown
  try {
    parsed = JSON.parse(candidate)
  } catch {
    const start = candidate.indexOf('[')
    const end = candidate.lastIndexOf(']')
    if (start !== -1 && end > start) {
      parsed = JSON.parse(candidate.slice(start, end + 1))
    } else {
      throw new Error('模型返回格式无法解析为 JSON 数组')
    }
  }

  if (!Array.isArray(parsed)) {
    throw new Error('模型返回的翻译结果不是数组')
  }

  if (parsed.length !== expectedLength) {
    throw new Error(`翻译行数不匹配（期望 ${expectedLength} 行，返回 ${parsed.length} 行）`)
  }

  return parsed.map((item) => (typeof item === 'string' ? item.trim() : ''))
}

function parseProviderError(text: string, status: number): string {
  try {
    const data = JSON.parse(text) as {
      error?: { message?: string } | string
      message?: string
    }
    if (typeof data.error === 'string' && data.error) return data.error
    if (typeof data.error === 'object' && data.error?.message) return data.error.message
    if (typeof data.message === 'string' && data.message) return data.message
  } catch {
    // ignore
  }
  return `大模型接口请求失败 (${status})`
}

export async function translateLyricsLines(
  lines: string[],
  meta?: TranslateTrackMeta
): Promise<string[]> {
  if (lines.length === 0) return []

  const settings = getSettings()
  const provider = settings.llmProvider
  const apiKey = settings.llmApiKey.trim()
  if (!apiKey) {
    throw new Error('请先在「设置 - AI 歌词翻译」中配置 API Key')
  }

  const baseUrl = settings.llmBaseUrl.trim() || LLM_PROVIDER_DEFAULTS[provider].baseUrl
  const model = settings.llmModel.trim() || LLM_PROVIDER_DEFAULTS[provider].model

  const contextHint =
    meta?.title || meta?.artist
      ? `歌曲信息：${meta.title ?? ''}${meta.artist ? ` - ${meta.artist}` : ''}\n`
      : ''
  const userPrompt = `${contextHint}请翻译以下 ${lines.length} 行歌词，仅返回等长 JSON 字符串数组：\n${JSON.stringify(lines)}`

  if (provider === 'anthropic') {
    const url = buildAnthropicEndpoint(baseUrl)
    const response = await net.fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        temperature: 0.3,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userPrompt }]
      })
    })

    const text = await response.text()
    if (!response.ok) {
      throw new Error(parseProviderError(text, response.status))
    }

    const data = JSON.parse(text) as {
      content?: Array<{ type?: string; text?: string }>
    }
    const contentText = data.content?.find((block) => block.type === 'text')?.text ?? ''
    if (!contentText) {
      throw new Error('Anthropic 接口未返回文本内容')
    }
    return extractJsonArray(contentText, lines.length)
  }

  const url = buildOpenAIEndpoint(baseUrl)
  const response = await net.fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt }
      ]
    })
  })

  const text = await response.text()
  if (!response.ok) {
    throw new Error(parseProviderError(text, response.status))
  }

  const data = JSON.parse(text) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const contentText = data.choices?.[0]?.message?.content ?? ''
  if (!contentText) {
    throw new Error('OpenAI 接口未返回文本内容')
  }
  return extractJsonArray(contentText, lines.length)
}
