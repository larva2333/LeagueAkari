import { describe, expect, it, vi } from 'vitest'

import {
  computeAttachedOverlayBounds,
  isClientMostlyOffscreen,
  isValidClientRect
} from './client-attach-controller'

vi.mock('@main/native', () => ({
  NATIVE_SUPPORT: {
    getLeagueClientWindowPlacement: { available: true },
    adjustLeagueClientWindowSize: { available: true }
  },
  getLeagueClientWindowPlacement: vi.fn(),
  getPidsByName: vi.fn(),
  isProcessForeground: vi.fn()
}))

describe('secondary window client attach bounds', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1032 }

  it('rejects minimized or missing client rectangles', () => {
    expect(isValidClientRect(null)).toBe(false)
    expect(isValidClientRect({ x: 0, y: 0, width: 134, height: 37 })).toBe(false)
    expect(isValidClientRect({ x: 100, y: 100, width: 1280, height: 720 }, true)).toBe(false)
    expect(isValidClientRect({ x: 100, y: 100, width: 1280, height: 720 }, false)).toBe(true)
  })

  it('detects when the client window has drifted mostly offscreen', () => {
    expect(isClientMostlyOffscreen({ x: -8, y: 987, width: 1280, height: 720 }, workArea)).toBe(
      true
    )
    expect(isClientMostlyOffscreen({ x: 320, y: 156, width: 1280, height: 720 }, workArea)).toBe(
      false
    )
  })

  it('aligns expanded overlay directly below the client bench row', () => {
    const clientRect = { x: 320, y: 156, width: 1280, height: 720 }
    const bounds = computeAttachedOverlayBounds(clientRect, workArea, {
      mode: 'expanded',
      preferredHeight: 192
    })

    expect(bounds).toEqual({
      x: 602,
      y: 275,
      width: 717,
      height: 192
    })
  })

  it('clamps expanded overlay height so it stays above the bottom action bar', () => {
    const clientRect = { x: 320, y: 156, width: 1280, height: 720 }
    const bounds = computeAttachedOverlayBounds(clientRect, workArea, {
      mode: 'expanded',
      preferredHeight: 700
    })

    expect(bounds).toEqual({
      x: 602,
      y: 275,
      width: 717,
      height: 545
    })
  })

  it('uses compact height and width when collapsed below the bench row', () => {
    const clientRect = { x: 320, y: 156, width: 1280, height: 720 }
    const bounds = computeAttachedOverlayBounds(clientRect, workArea, {
      mode: 'collapsed',
      preferredHeight: 520
    })

    expect(bounds).toEqual({
      x: 680,
      y: 275,
      width: 560,
      height: 36
    })
  })

  it('positions a tiny minimized icon next to the top-right corner of the client', () => {
    const clientRect = { x: 320, y: 200, width: 1280, height: 720 }
    const bounds = computeAttachedOverlayBounds(clientRect, workArea, {
      mode: 'minimized',
      preferredHeight: 520
    })

    expect(bounds).toEqual({
      x: 1606,
      y: 208,
      width: 44,
      height: 44
    })
  })
})
