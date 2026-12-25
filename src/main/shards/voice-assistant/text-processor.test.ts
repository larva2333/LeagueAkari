import { describe, expect, it } from 'vitest'

import {
  applyReplacements,
  formatChatPayload,
  parseHotkeyToVirtualKeys,
  parseReplaceJson,
  sanitizeChatMessage
} from './text-processor'

describe('voice-assistant text processor', () => {
  it('applies longest replacement match first', () => {
    const result = applyReplacements('我要回城了，回城啊', [
      { a: '回城', b: 'B' },
      { a: '回城啊', b: 'home' }
    ])

    expect(result).toBe('我要B了，home')
  })

  it('matches replacement rules case-insensitively', () => {
    const result = applyReplacements('m M gg GG', [
      { a: 'M', b: 'Ⓜ' },
      { a: 'gg', b: 'good game' }
    ])

    expect(result).toBe('Ⓜ Ⓜ good game good game')
  })

  it('parses replacement JSON object, object array, and tuple array formats', () => {
    expect(parseReplaceJson('{"投降":"/ff","重开":"/remake"}')).toEqual([
      { a: '投降', b: '/ff' },
      { a: '重开', b: '/remake' }
    ])

    expect(parseReplaceJson('[{"from":"静音","to":"/mute all"}]')).toEqual([
      { a: '静音', b: '/mute all' }
    ])

    expect(parseReplaceJson('[["。", " "]]')).toEqual([{ a: '。', b: ' ' }])
  })

  it('throws on invalid or empty replacement JSON', () => {
    expect(() => parseReplaceJson('[]')).toThrow('没有可用的替换项')
    expect(() => parseReplaceJson('"hello"')).toThrow('JSON 需为对象或数组')
  })

  it('deduplicates, removes stray /all, and collapses CJK spaces', () => {
    expect(sanitizeChatMessage('/all 我 来 抓 下路\n我来抓下路啊')).toBe('我来抓下路啊')
    expect(sanitizeChatMessage('打大龙打大龙')).toBe('打大龙')
    expect(formatChatPayload('集合推中', true)).toBe('/all 集合推中')
    expect(formatChatPayload('集合推中', false)).toBe('集合推中')
    expect(formatChatPayload('/ff', true)).toBe('/ff')
    expect(formatChatPayload('/remake', true)).toBe('/remake')
    expect(formatChatPayload('/mute all', true)).toBe('/mute all')
  })

  it('parses supported hotkey expressions into virtual key codes', () => {
    expect(parseHotkeyToVirtualKeys('ralt')).toEqual([0xa5])
    expect(parseHotkeyToVirtualKeys('shift+enter')).toEqual([0x10, 0x0d])
    expect(parseHotkeyToVirtualKeys('ctrl+v')).toEqual([0x11, 0x56])
  })
})
