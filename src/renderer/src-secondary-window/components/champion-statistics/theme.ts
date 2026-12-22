import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import type { AppColorTheme } from '@shared/types/app-theme'
import { computed } from 'vue'

interface TierColors {
  color: string
  badgeTextColor: string
}

const TIER_PALETTES: Record<AppColorTheme, Record<number | 'unknown', TierColors>> = {
  light: {
    // Saturation and brightness step down strictly from T0 (gold) to T5/T6 (muted gray).
    0: { color: '#d97706', badgeTextColor: '#ffffff' },
    1: { color: '#dc2626', badgeTextColor: '#ffffff' },
    2: { color: '#0284c7', badgeTextColor: '#ffffff' },
    3: { color: '#476e85', badgeTextColor: '#ffffff' },
    4: { color: '#6b7280', badgeTextColor: '#ffffff' },
    5: { color: '#9ca3af', badgeTextColor: '#ffffff' },
    6: { color: '#b0b7c3', badgeTextColor: '#ffffff' },
    unknown: { color: '#94a3b8', badgeTextColor: '#ffffff' }
  },
  dark: {
    0: { color: '#ffcc33', badgeTextColor: '#241900' },
    1: { color: '#ff7043', badgeTextColor: '#1f0a04' },
    2: { color: '#38bdf8', badgeTextColor: '#082032' },
    3: { color: '#6488a3', badgeTextColor: '#f1f5f9' },
    4: { color: '#5a6470', badgeTextColor: '#d1d5db' },
    5: { color: '#3f4650', badgeTextColor: '#9ca3af' },
    6: { color: '#343a42', badgeTextColor: '#8c96a3' },
    unknown: { color: '#4b5563', badgeTextColor: '#9ca3af' }
  }
}

const TIER_CARD_STRENGTH: Record<number, { bgMix: number; borderMix: number; glowMix?: number }> = {
  0: { bgMix: 34, borderMix: 95, glowMix: 45 },
  1: { bgMix: 26, borderMix: 85, glowMix: 30 },
  2: { bgMix: 18, borderMix: 65 },
  3: { bgMix: 12, borderMix: 42 },
  4: { bgMix: 6, borderMix: 24 },
  5: { bgMix: 3, borderMix: 14 },
  6: { bgMix: 2, borderMix: 10 }
}

export function getTierCardStyle(
  tier: number | null | undefined,
  color: string
): Record<string, string> | undefined {
  if (tier == null) {
    return undefined
  }

  const strength = TIER_CARD_STRENGTH[tier] ?? TIER_CARD_STRENGTH[5]
  return {
    backgroundColor: `color-mix(in srgb, ${color} ${strength.bgMix}%, var(--la-card-surface-90))`,
    borderColor: `color-mix(in srgb, ${color} ${strength.borderMix}%, transparent)`,
    ...(strength.glowMix
      ? { boxShadow: `0 0 8px color-mix(in srgb, ${color} ${strength.glowMix}%, transparent)` }
      : {})
  }
}

export function useTierTheme() {
  const appCommon = useAppCommonStore()
  const palette = computed(() => TIER_PALETTES[appCommon.colorTheme])

  const getTierColors = (tier: number | null | undefined): TierColors => {
    const colors = palette.value
    return tier == null ? colors.unknown : (colors[tier] ?? colors.unknown)
  }

  return { getTierColors }
}

interface WinRateColors {
  positive: string
  negative: string
  unknown: string
}

const WIN_RATE_PALETTES: Record<AppColorTheme, WinRateColors> = {
  light: { positive: '#378e55', negative: '#b2474b', unknown: '#64748b' },
  dark: { positive: '#64be86', negative: '#db7e82', unknown: '#c9c9c9' }
}

export function useWinRateTheme() {
  const appCommon = useAppCommonStore()
  const palette = computed(() => WIN_RATE_PALETTES[appCommon.colorTheme])

  // Win rates use the API's 0-1 scale, before percentage formatting.
  const getWinRateColor = (winRate: number | null | undefined) => {
    const colors = palette.value
    if (winRate == null) {
      return colors.unknown
    }

    return winRate >= 0.5 ? colors.positive : colors.negative
  }

  const formatWinRate = (value: number | null | undefined) =>
    value == null ? '-' : `${(value * 100).toFixed(2)}%`

  return { getWinRateColor, formatWinRate }
}
