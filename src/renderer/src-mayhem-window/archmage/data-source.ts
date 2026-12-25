import type { ChampDetails, ChampSpell } from '@shared/types/league-client/game-data'

import { buildArchmagePlan } from './solver'
import type {
  ArchmageChampionSpells,
  ArchmagePlan,
  ArchmageSource,
  ArchmageSpellData,
  ArchmageSpellSlot
} from './types'

const CDRAGON_BASE = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global'
const GTIMG_HERO_BASE = 'https://game.gtimg.cn/images/lol/act/img/js/hero'
const CACHE_KEY_PREFIX = 'la:archmage:spells:v1'
const CACHE_TTL_MS = 6 * 60 * 60 * 1000
const SLOTS = new Set<ArchmageSpellSlot>(['Q', 'W', 'E', 'R'])

interface CacheEntry {
  expiresAt: number
  data: ArchmageChampionSpells
}

interface GtimgSpell {
  spellKey?: string
  name?: string
  abilityIconPath?: string
  cooldownburn?: string
  cooldown?: string
}

interface GtimgHeroResponse {
  hero?: { heroId?: string | number; name?: string }
  version?: string
  spells?: GtimgSpell[]
}

const memoryCache = new Map<string, CacheEntry>()
const gtimgCache = new Map<
  number,
  { expiresAt: number; ranks: Partial<Record<ArchmageSpellSlot, number>>; hero: GtimgHeroResponse }
>()
const pendingRequests = new Map<string, Promise<ArchmageChampionSpells>>()

function toSlot(value?: string): ArchmageSpellSlot | null {
  const upper = value?.toUpperCase() as ArchmageSpellSlot | undefined
  return upper && SLOTS.has(upper) ? upper : null
}

function defaultMaxRank(slot: ArchmageSpellSlot) {
  return slot === 'R' ? 3 : 5
}

function cacheKey(championId: number, locale: string) {
  return `${CACHE_KEY_PREFIX}:${locale}:${championId}`
}

function cdragonLocale(locale: string) {
  return locale.toLowerCase().startsWith('zh') ? 'zh_cn' : 'default'
}

function toCdragonIconUrl(iconPath: string) {
  if (!iconPath) return ''
  if (/^https?:\/\//i.test(iconPath)) return iconPath

  const normalized = iconPath.replace(/^\/lol-game-data\/assets\//i, '').toLowerCase()
  return `${CDRAGON_BASE}/default/${normalized}`
}

function readPersistentCache(key: string): CacheEntry | null {
  const inMemory = memoryCache.get(key)
  if (inMemory) return inMemory

  if (typeof localStorage === 'undefined') return null

  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null

    const parsed = JSON.parse(raw) as CacheEntry
    if (
      !parsed ||
      typeof parsed.expiresAt !== 'number' ||
      !parsed.data ||
      !Array.isArray(parsed.data.spells)
    ) {
      return null
    }

    memoryCache.set(key, parsed)
    return parsed
  } catch {
    return null
  }
}

function writeCache(key: string, data: ArchmageChampionSpells) {
  const entry: CacheEntry = {
    expiresAt: Date.now() + CACHE_TTL_MS,
    data
  }

  memoryCache.set(key, entry)

  if (typeof localStorage === 'undefined') return

  try {
    localStorage.setItem(key, JSON.stringify(entry))
  } catch {
    // Ignore storage quota errors; memory cache remains active.
  }
}

export function clearArchmageCache() {
  memoryCache.clear()
  gtimgCache.clear()

  if (typeof localStorage === 'undefined') return

  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(`${CACHE_KEY_PREFIX}:`)) {
        keys.push(key)
      }
    }

    for (const key of keys) {
      localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage access errors.
  }
}

function parseCooldownBurn(burn?: string): number[] {
  if (!burn) return []

  return burn
    .split('/')
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value) && value >= 0)
}

function inferMaxRank(
  slot: ArchmageSpellSlot,
  spell: ChampSpell,
  gtimgRanks?: Partial<Record<ArchmageSpellSlot, number>>
) {
  const fromGtimg = gtimgRanks?.[slot]
  if (fromGtimg && fromGtimg >= 1 && fromGtimg <= 6) {
    return fromGtimg
  }

  if (spell.maxLevel >= 1 && spell.maxLevel <= 6) {
    return spell.maxLevel
  }

  return defaultMaxRank(slot)
}

function normalizeLcuSpell(
  spell: ChampSpell,
  source: Exclude<ArchmageSource, 'gtimg'>,
  gtimgRanks?: Partial<Record<ArchmageSpellSlot, number>>
): ArchmageSpellData | null {
  const slot = toSlot(spell.spellKey)
  if (!slot) return null

  const maxRank = inferMaxRank(slot, spell, gtimgRanks)
  const rawAmmo = spell.ammo?.maxAmmo?.slice(0, maxRank) ?? []
  const rawRecharge = spell.ammo?.ammoRechargeTime?.slice(0, maxRank) ?? []
  const isCharged =
    rawAmmo.some((count) => Number.isFinite(count) && count > 1) &&
    rawRecharge.some((seconds) => Number.isFinite(seconds) && seconds > 0)

  const cooldowns = (isCharged ? rawRecharge : (spell.cooldownCoefficients ?? [])).slice(0, maxRank)
  const iconPath =
    source === 'communitydragon' ? toCdragonIconUrl(spell.abilityIconPath) : spell.abilityIconPath

  return {
    slot,
    name: spell.name,
    iconPath,
    cooldowns,
    maxRank,
    ...(isCharged ? { isCharged: true, maxAmmo: rawAmmo } : {})
  }
}

function normalizeLcuDetails(
  championId: number,
  details: ChampDetails,
  source: Exclude<ArchmageSource, 'gtimg'>,
  patch: string | null,
  gtimgRanks?: Partial<Record<ArchmageSpellSlot, number>>
): ArchmageChampionSpells {
  const spells = (details.spells ?? [])
    .map((spell) => normalizeLcuSpell(spell, source, gtimgRanks))
    .filter((spell): spell is ArchmageSpellData => spell !== null)

  return {
    championId,
    championName: details.name,
    patch,
    source,
    fetchedAt: Date.now(),
    spells
  }
}

async function fetchGtimgHero(championId: number, signal?: AbortSignal) {
  const response = await fetch(`${GTIMG_HERO_BASE}/${championId}.js`, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(3000)])
      : AbortSignal.timeout(3000),
    credentials: 'omit'
  })

  if (!response.ok) {
    throw new Error(`GTIMG HTTP ${response.status}`)
  }

  return (await response.json()) as GtimgHeroResponse
}

function extractGtimgRanks(hero: GtimgHeroResponse) {
  const ranks: Partial<Record<ArchmageSpellSlot, number>> = {}

  for (const spell of hero.spells ?? []) {
    const slot = toSlot(spell.spellKey)
    if (!slot) continue

    const values = parseCooldownBurn(spell.cooldownburn ?? spell.cooldown)
    if (values.length >= 1 && values.length <= 6) {
      ranks[slot] = values.length
    }
  }

  return ranks
}

function normalizeGtimgDetails(
  championId: number,
  hero: GtimgHeroResponse
): ArchmageChampionSpells {
  const spells: ArchmageSpellData[] = []

  for (const spell of hero.spells ?? []) {
    const slot = toSlot(spell.spellKey)
    if (!slot) continue

    const cooldowns = parseCooldownBurn(spell.cooldownburn ?? spell.cooldown)
    if (!cooldowns.length) continue

    spells.push({
      slot,
      name: spell.name ?? slot,
      iconPath: spell.abilityIconPath ?? '',
      cooldowns,
      maxRank: cooldowns.length
    })
  }

  return {
    championId,
    championName: hero.hero?.name ?? String(championId),
    patch: hero.version ?? null,
    source: 'gtimg',
    fetchedAt: Date.now(),
    spells
  }
}

async function fetchGtimgMetaSafe(championId: number, signal?: AbortSignal) {
  const cached = gtimgCache.get(championId)
  if (cached && cached.expiresAt > Date.now()) {
    return cached
  }

  try {
    const hero = await fetchGtimgHero(championId, signal)
    const entry = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      ranks: extractGtimgRanks(hero),
      hero
    }
    gtimgCache.set(championId, entry)
    return entry
  } catch {
    return null
  }
}

async function fetchCdragonChampion(
  championId: number,
  locale: string,
  signal?: AbortSignal
): Promise<ChampDetails> {
  const lang = cdragonLocale(locale)
  const url = `${CDRAGON_BASE}/${lang}/v1/champions/${championId}.json`
  const response = await fetch(url, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(6000)])
      : AbortSignal.timeout(6000),
    credentials: 'omit'
  })

  if (!response.ok) {
    throw new Error(`CommunityDragon HTTP ${response.status}`)
  }

  return (await response.json()) as ChampDetails
}

export interface LoadArchmagePlanOptions {
  championId: number
  locale: string
  force?: boolean
  signal?: AbortSignal
  getLcuChampDetails?: (championId: number, signal?: AbortSignal) => Promise<ChampDetails>
}

export async function loadArchmagePlan(options: LoadArchmagePlanOptions): Promise<ArchmagePlan> {
  const { championId, locale, force = false, signal, getLcuChampDetails } = options
  const key = cacheKey(championId, locale)
  const cached = readPersistentCache(key)

  if (!force && cached && cached.expiresAt > Date.now()) {
    return buildArchmagePlan(cached.data, true)
  }

  let request = pendingRequests.get(key)

  if (!request || force) {
    const task = (async () => {
      const gtimgMetaPromise = fetchGtimgMetaSafe(championId, signal)

      if (getLcuChampDetails) {
        try {
          const [details, gtimgMeta] = await Promise.all([
            getLcuChampDetails(championId, signal),
            gtimgMetaPromise
          ])
          const normalized = normalizeLcuDetails(
            championId,
            details,
            'lcu',
            gtimgMeta?.hero.version ?? null,
            gtimgMeta?.ranks
          )
          if (normalized.spells.length > 0) {
            writeCache(key, normalized)
            return normalized
          }
        } catch {
          signal?.throwIfAborted()
        }
      }

      try {
        const [details, gtimgMeta] = await Promise.all([
          fetchCdragonChampion(championId, locale, signal),
          gtimgMetaPromise
        ])
        const normalized = normalizeLcuDetails(
          championId,
          details,
          'communitydragon',
          gtimgMeta?.hero.version ?? null,
          gtimgMeta?.ranks
        )
        if (normalized.spells.length > 0) {
          writeCache(key, normalized)
          return normalized
        }
      } catch {
        signal?.throwIfAborted()
      }

      const gtimgMeta = await gtimgMetaPromise
      if (gtimgMeta) {
        const normalized = normalizeGtimgDetails(championId, gtimgMeta.hero)
        if (normalized.spells.length > 0) {
          writeCache(key, normalized)
          return normalized
        }
      }

      if (cached) {
        return cached.data
      }

      throw new Error('Unable to load champion spell cooldowns')
    })().finally(() => {
      if (pendingRequests.get(key) === task) {
        pendingRequests.delete(key)
      }
    })

    request = task
    pendingRequests.set(key, task)
  }

  const data = await request
  const usedStaleCache = cached !== null && data === cached.data

  return buildArchmagePlan(data, usedStaleCache)
}
