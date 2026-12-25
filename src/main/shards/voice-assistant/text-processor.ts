import type { VoiceAssistantReplacementRule } from '@shared/shards/voice-assistant'

const ALL_CHAT_COMMAND_RE = /[/／]\s*all(?![a-zA-Z])/gi
const LINE_SEPARATORS = ['\r\n', '\r', '\u2028', '\u2029', '\u0085', '\x0b', '\x0c']
const CJK_SPACE_RE = /(?<=[\u4e00-\u9fff。，！？、；：])\s+|\s+(?=[\u4e00-\u9fff])/g

const VIRTUAL_KEY_CODES: Record<string, number> = {
  ctrl: 0x11,
  control: 0x11,
  lctrl: 0xa2,
  rctrl: 0xa3,
  shift: 0x10,
  lshift: 0xa0,
  rshift: 0xa1,
  alt: 0x12,
  lalt: 0xa4,
  ralt: 0xa5,
  win: 0x5b,
  lwin: 0x5b,
  rwin: 0x5c,
  enter: 0x0d,
  return: 0x0d,
  esc: 0x1b,
  escape: 0x1b,
  space: 0x20,
  tab: 0x09,
  backspace: 0x08,
  caps: 0x14,
  capslock: 0x14,
  f1: 0x70,
  f2: 0x71,
  f3: 0x72,
  f4: 0x73,
  f5: 0x74,
  f6: 0x75,
  f7: 0x76,
  f8: 0x77,
  f9: 0x78,
  f10: 0x79,
  f11: 0x7a,
  f12: 0x7b
}

export function normalizeHotkey(expr: string, fallback = ''): string {
  const cleaned = expr
    .split(/[-+]/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)

  return cleaned.length > 0 ? cleaned.join('+') : fallback
}

export function parseHotkeyToVirtualKeys(expr: string): number[] {
  const parts = expr
    .replaceAll('-', '+')
    .split('+')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)

  const keys: number[] = []

  for (const part of parts) {
    if (part in VIRTUAL_KEY_CODES) {
      keys.push(VIRTUAL_KEY_CODES[part])
      continue
    }

    if (part.length === 1) {
      const code = part.toUpperCase().charCodeAt(0)
      if ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a)) {
        keys.push(code)
        continue
      }
    }

    throw new Error(`无法识别按键: ${part}`)
  }

  return keys
}

export function sanitizeReplacementRules(
  rules: VoiceAssistantReplacementRule[] | null | undefined
): VoiceAssistantReplacementRule[] {
  if (!Array.isArray(rules)) {
    return []
  }

  const normalized: VoiceAssistantReplacementRule[] = []

  for (const rule of rules) {
    if (!rule || typeof rule !== 'object') {
      continue
    }

    const source = String(rule.a ?? '').trim()
    const target = String(rule.b ?? '')

    if (source) {
      normalized.push({ a: source, b: target })
    }
  }

  return normalized
}

export function applyReplacements(
  text: string,
  rules: VoiceAssistantReplacementRule[] | null | undefined
): string {
  const pairs = sanitizeReplacementRules(rules)
  if (pairs.length === 0 || !text) {
    return text
  }

  // Same position prefers longest match (e.g. "回城啊" before "回城").
  const normalizedPairs = pairs
    .map((rule) => ({
      sourceLength: rule.a.length,
      needle: rule.a.toLowerCase(),
      target: rule.b
    }))
    .sort((left, right) => right.sourceLength - left.sourceLength)

  const output: string[] = []
  let index = 0

  while (index < text.length) {
    let matched: (typeof normalizedPairs)[number] | null = null

    for (const rule of normalizedPairs) {
      if (
        index + rule.sourceLength <= text.length &&
        text.slice(index, index + rule.sourceLength).toLowerCase() === rule.needle
      ) {
        matched = rule
        break
      }
    }

    if (matched) {
      output.push(matched.target)
      index += matched.sourceLength
    } else {
      output.push(text[index])
      index += 1
    }
  }

  return output.join('')
}

export function parseReplaceJson(raw: string): VoiceAssistantReplacementRule[] {
  const data = JSON.parse(raw) as unknown
  let items: unknown[] = []

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    items = Object.entries(data as Record<string, unknown>).map(([key, value]) => ({
      a: key,
      b: value
    }))
  } else if (Array.isArray(data)) {
    items = data
  } else {
    throw new Error('JSON 需为对象或数组')
  }

  const rules: VoiceAssistantReplacementRule[] = []

  for (const item of items) {
    let source = ''
    let target = ''

    if (Array.isArray(item) && item.length >= 2) {
      source = String(item[0] ?? '')
      target = String(item[1] ?? '')
    } else if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>
      source = String(record.a ?? record.from ?? record.src ?? '')
      target = String(record.b ?? record.to ?? record.dst ?? '')
    }

    if (source.trim()) {
      rules.push({ a: source.trim(), b: target })
    }
  }

  if (rules.length === 0) {
    throw new Error('没有可用的替换项')
  }

  return rules
}

function commonPrefixLength(left: string, right: string): number {
  const limit = Math.min(left.length, right.length)
  let index = 0

  while (index < limit && left[index] === right[index]) {
    index += 1
  }

  return index
}

function overlapLength(left: string, right: string): number {
  const maxLength = Math.min(left.length, right.length)

  for (let size = maxLength; size > 0; size -= 1) {
    if (left.endsWith(right.slice(0, size))) {
      return size
    }
  }

  return 0
}

function mergePiece(left: string, right: string): string {
  if (!left) {
    return right
  }

  if (!right || left.includes(right)) {
    return left
  }

  if (right.includes(left)) {
    return right
  }

  const prefix = commonPrefixLength(left, right)
  const shorter = Math.min(left.length, right.length)
  if (prefix >= 2 && prefix * 2 >= shorter) {
    return left.length >= right.length ? left : right
  }

  const overlap = overlapLength(left, right)
  if (overlap >= 2) {
    return left + right.slice(overlap)
  }

  return left + right
}

function foldImmediateRepeat(text: string): string {
  let current = text
  let changed = true

  while (changed && current.length > 0) {
    changed = false
    const maxSize = Math.floor(current.length / 2)

    for (let size = maxSize; size > 1; size -= 1) {
      if (current.slice(0, size) === current.slice(size, size * 2)) {
        current = current.slice(0, size) + current.slice(size * 2)
        changed = true
        break
      }
    }
  }

  return current
}

export function sanitizeChatMessage(text: string): string {
  let unified = text
  for (const sep of LINE_SEPARATORS) {
    unified = unified.replaceAll(sep, '\n')
  }

  const parts: string[] = []
  for (const rawLine of unified.split('\n')) {
    const collapsed = rawLine
      .replace(ALL_CHAT_COMMAND_RE, '')
      .split(/\s+/)
      .filter(Boolean)
      .join(' ')
    const cleaned = collapsed.replace(CJK_SPACE_RE, '')
    if (cleaned) {
      parts.push(cleaned)
    }
  }

  let message = ''
  for (const piece of parts) {
    message = mergePiece(message, piece)
  }

  message = message.replace(ALL_CHAT_COMMAND_RE, '').replace(CJK_SPACE_RE, '')
  return foldImmediateRepeat(message).trim()
}

export function formatChatPayload(text: string, sendAllChat: boolean): string {
  const sanitized = sanitizeChatMessage(text)
  if (!sanitized) {
    return ''
  }

  if (sanitized.startsWith('/')) {
    return sanitized
  }

  return sendAllChat ? `/all ${sanitized}` : sanitized
}
