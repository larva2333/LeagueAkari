import type {
  ArchmageChampionSpells,
  ArchmagePairRecommendation,
  ArchmagePlan,
  ArchmageSpellData,
  ArchmageSpellRecommendation
} from './types'

export const ARCHMAGE_REFUND_RATIO = 0.3

const FLOAT_EPSILON = 1e-9
const LOW_COOLDOWN_CAVEAT_SECONDS = 1.5

interface RankOption {
  rank: number
  rankMax: number
  cooldown: number
  maxAmmo: number
}

function normalizeCooldowns(spell: ArchmageSpellData): RankOption[] {
  const rankLimit = Math.max(1, Math.min(spell.maxRank, spell.cooldowns.length))
  const grouped = new Map<string, RankOption>()

  for (let index = 0; index < rankLimit; index++) {
    const cooldown = spell.cooldowns[index]
    if (!Number.isFinite(cooldown) || cooldown <= 0) {
      continue
    }

    const ammo = spell.isCharged ? Math.max(1, Math.floor(spell.maxAmmo?.[index] ?? 1)) : 1
    const rank = index + 1
    const key = `${cooldown}:${ammo}`
    const existing = grouped.get(key)

    if (existing) {
      existing.rankMax = Math.max(existing.rankMax, rank)
    } else {
      grouped.set(key, { rank, rankMax: rank, cooldown, maxAmmo: ammo })
    }
  }

  return [...grouped.values()]
}

function computeCycleHaste(
  cooldownA: number,
  castsA: number,
  cooldownB: number,
  castsB: number,
  refundRatio: number
) {
  const effectiveA = cooldownA * castsA
  const effectiveB = cooldownB * castsB
  const rawA = 100 * (effectiveA / (refundRatio * effectiveB) - 1)
  const rawB = 100 * (effectiveB / (refundRatio * effectiveA) - 1)

  return Math.max(0, rawA, rawB)
}

export function calculatePairMinHaste(
  cooldownA: number,
  cooldownB: number,
  options: {
    castsA?: number
    castsB?: number
    refundRatio?: number
  } = {}
) {
  const exactHaste = computeCycleHaste(
    cooldownA,
    options.castsA ?? 1,
    cooldownB,
    options.castsB ?? 1,
    options.refundRatio ?? ARCHMAGE_REFUND_RATIO
  )

  return {
    exactHaste,
    minHaste: Math.max(0, Math.ceil(exactHaste - FLOAT_EPSILON))
  }
}

function toRecommendation(
  spell: ArchmageSpellData,
  option: RankOption,
  castsPerCycle: number
): ArchmageSpellRecommendation {
  return {
    slot: spell.slot,
    name: spell.name,
    iconPath: spell.iconPath,
    rank: option.rank,
    rankMax: option.rankMax,
    cooldown: option.cooldown,
    maxRank: spell.maxRank,
    castsPerCycle,
    isCharged: Boolean(spell.isCharged),
    isToggleLike: option.cooldown < LOW_COOLDOWN_CAVEAT_SECONDS,
    ...(spell.isCharged ? { maxAmmo: option.maxAmmo } : {})
  }
}

function solveSinglePair(
  firstSpell: ArchmageSpellData,
  secondSpell: ArchmageSpellData,
  refundRatio: number
): ArchmagePairRecommendation | null {
  const firstOptions = normalizeCooldowns(firstSpell)
  const secondOptions = normalizeCooldowns(secondSpell)

  if (!firstOptions.length || !secondOptions.length) {
    return null
  }

  let best: ArchmagePairRecommendation | null = null

  const consider = (
    firstOption: RankOption,
    castsA: number,
    secondOption: RankOption,
    castsB: number
  ) => {
    const exactHaste = computeCycleHaste(
      firstOption.cooldown,
      castsA,
      secondOption.cooldown,
      castsB,
      refundRatio
    )
    const minHaste = Math.max(0, Math.ceil(exactHaste - FLOAT_EPSILON))
    const totalRanks = firstOption.rank + secondOption.rank
    const totalCasts = castsA + castsB

    if (best) {
      if (minHaste > best.minHaste) return
      if (minHaste === best.minHaste) {
        if (exactHaste > best.exactHaste + FLOAT_EPSILON) return
        if (Math.abs(exactHaste - best.exactHaste) <= FLOAT_EPSILON) {
          const bestRanks = best.totalRanks
          const bestCasts = best.first.castsPerCycle + best.second.castsPerCycle
          if (totalRanks > bestRanks) return
          if (totalRanks === bestRanks && totalCasts >= bestCasts) return
        }
      }
    }

    const first = toRecommendation(firstSpell, firstOption, castsA)
    const second = toRecommendation(secondSpell, secondOption, castsB)

    best = {
      first,
      second,
      minHaste,
      exactHaste,
      totalRanks,
      isBest: false,
      hasLowCooldownCaveat: first.isToggleLike || second.isToggleLike
    }
  }

  for (const firstOption of firstOptions) {
    for (const secondOption of secondOptions) {
      for (let castsA = 1; castsA <= firstOption.maxAmmo; castsA++) {
        for (let castsB = 1; castsB <= secondOption.maxAmmo; castsB++) {
          consider(firstOption, castsA, secondOption, castsB)
        }
      }
    }
  }

  return best
}

export function solveArchmagePairs(
  spells: readonly ArchmageSpellData[],
  refundRatio = ARCHMAGE_REFUND_RATIO
): ArchmagePairRecommendation[] {
  const ordered = [...spells].sort((a, b) => 'QWER'.indexOf(a.slot) - 'QWER'.indexOf(b.slot))
  const pairs: ArchmagePairRecommendation[] = []

  for (let i = 0; i < ordered.length; i++) {
    for (let j = i + 1; j < ordered.length; j++) {
      const solved = solveSinglePair(ordered[i], ordered[j], refundRatio)
      if (solved) {
        pairs.push(solved)
      }
    }
  }

  pairs.sort((a, b) => {
    if (a.hasLowCooldownCaveat !== b.hasLowCooldownCaveat) {
      return Number(a.hasLowCooldownCaveat) - Number(b.hasLowCooldownCaveat)
    }

    if (a.minHaste !== b.minHaste) {
      return a.minHaste - b.minHaste
    }

    if (Math.abs(a.exactHaste - b.exactHaste) > FLOAT_EPSILON) {
      return a.exactHaste - b.exactHaste
    }

    return a.totalRanks - b.totalRanks
  })

  if (pairs.length > 0) {
    const firstValid = pairs.find((pair) => !pair.hasLowCooldownCaveat) ?? pairs[0]
    firstValid.isBest = true
  }

  return pairs
}

export function buildArchmagePlan(
  data: ArchmageChampionSpells,
  fromCache: boolean,
  refundRatio = ARCHMAGE_REFUND_RATIO
): ArchmagePlan {
  const pairs = solveArchmagePairs(data.spells, refundRatio)
  const best = pairs.find((pair) => pair.isBest) ?? null

  return {
    championId: data.championId,
    championName: data.championName,
    patch: data.patch,
    source: data.source,
    fromCache,
    fetchedAt: data.fetchedAt,
    refundPercent: Math.round(refundRatio * 100),
    best,
    pairs
  }
}

export function formatCooldown(seconds: number) {
  return Number.isInteger(seconds) ? `${seconds}s` : `${Number(seconds.toFixed(2))}s`
}
