export type ArchmageSpellSlot = 'Q' | 'W' | 'E' | 'R'

export type ArchmageSource = 'lcu' | 'communitydragon' | 'gtimg'

export interface ArchmageSpellData {
  slot: ArchmageSpellSlot
  name: string
  iconPath: string
  cooldowns: number[]
  maxRank: number
  maxAmmo?: number[]
  isCharged?: boolean
}

export interface ArchmageChampionSpells {
  championId: number
  championName: string
  patch: string | null
  source: ArchmageSource
  fetchedAt: number
  spells: ArchmageSpellData[]
}

export interface ArchmageSpellRecommendation {
  slot: ArchmageSpellSlot
  name: string
  iconPath: string
  rank: number
  rankMax: number
  cooldown: number
  maxRank: number
  castsPerCycle: number
  isCharged: boolean
  isToggleLike: boolean
  maxAmmo?: number
}

export interface ArchmagePairRecommendation {
  first: ArchmageSpellRecommendation
  second: ArchmageSpellRecommendation
  minHaste: number
  exactHaste: number
  totalRanks: number
  isBest: boolean
  hasLowCooldownCaveat: boolean
}

export interface ArchmagePlan {
  championId: number
  championName: string
  patch: string | null
  source: ArchmageSource
  fromCache: boolean
  fetchedAt: number
  refundPercent: number
  best: ArchmagePairRecommendation | null
  pairs: ArchmagePairRecommendation[]
}
