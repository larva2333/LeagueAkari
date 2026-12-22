import { toQq101ClassicPosition, toQq101Position } from '@shared/data-adapter/qq101/protocol'
import type { Qq101DataSource } from '@shared/data-sources/qq101'
import type { Qq101RiftQuery } from '@shared/http-api-axios-helper/qq101'
import type { Qq101ChampionDataPreferences } from '@shared/types/champion-data'

import type {
  Qq101ChampionDataOverview,
  Qq101MayhemBoard,
  Qq101OverviewQuery,
  Qq101RiftSectionKey,
  Qq101RiftSections
} from './types'

export class Qq101ChampionDataLoader {
  private _cachedLatestPatch: { patch: string; fetchedAt: number } | null = null

  constructor(private readonly _api: Qq101DataSource) {}

  private async _resolveLatestPatch(signal: AbortSignal): Promise<string | null> {
    if (
      this._cachedLatestPatch &&
      Date.now() - this._cachedLatestPatch.fetchedAt < 30 * 60 * 1000
    ) {
      return this._cachedLatestPatch.patch
    }
    const patches = await this.loadPatches(signal)
    const latest = patches[0]?.name ?? null
    if (latest) {
      this._cachedLatestPatch = { patch: latest, fetchedAt: Date.now() }
    }
    return latest
  }

  loadPatches(signal: AbortSignal) {
    return this._api.getPatches({ signal })
  }

  async resolveQuery(
    preferences: Qq101ChampionDataPreferences,
    signal: AbortSignal
  ): Promise<{ query: Qq101OverviewQuery; patches: string[] }> {
    if (preferences.mode !== 'ranked') {
      return { query: { ...preferences, mode: preferences.mode, patch: null }, patches: [] }
    }

    const patches = (await this.loadPatches(signal)).map((patch) => patch.name)

    const patch =
      preferences.patch !== null && patches.includes(preferences.patch)
        ? preferences.patch
        : patches[0]

    if (!patch) {
      throw new Error('QQ101 patch list is empty')
    }

    return { query: { ...preferences, mode: 'ranked', patch }, patches }
  }

  loadClassicLanes(signal: AbortSignal) {
    return this._api.getClassicLanes({ signal })
  }

  async loadMayhemDetails(championId: number, signal: AbortSignal) {
    const details = await this._api.getMayhemDetails(championId, { signal })
    if (!details) {
      return details
    }
    try {
      const patch = await this._resolveLatestPatch(signal)
      if (patch) {
        const [
          augmentsResult,
          shoesCoreResult,
          equipResult,
          shoesListResult,
          summonerSkillsResult,
          fateWeaponsResult
        ] = await Promise.allSettled([
          this._api.getHexStationHeroAugments(patch, championId, { signal }),
          this._api.getHexStationHeroShoesCore(patch, championId, { signal }),
          this._api.getHexStationHeroEquipPerf(patch, championId, 0, 1, { signal }),
          this._api.getHexStationHeroEquipPerf(patch, championId, 1, 0, { signal }),
          this._api.getHexStationHeroSummonerSkills(patch, championId, { signal }),
          this._api.getHexStationHeroFateWeapons(patch, championId, { signal })
        ])

        for (const result of [
          augmentsResult,
          shoesCoreResult,
          equipResult,
          shoesListResult,
          summonerSkillsResult,
          fateWeaponsResult
        ]) {
          if (
            result.status === 'rejected' &&
            (result.reason as { name?: string })?.name === 'AbortError'
          ) {
            throw result.reason
          }
        }

        const hasHexStationData =
          (augmentsResult.status === 'fulfilled' && augmentsResult.value.length > 0) ||
          shoesCoreResult.status === 'fulfilled' ||
          equipResult.status === 'fulfilled' ||
          summonerSkillsResult.status === 'fulfilled' ||
          fateWeaponsResult.status === 'fulfilled'

        if (!hasHexStationData) {
          return details
        }

        const summarizeSkillOrders = (orders: typeof details.skillOrders) => {
          const valid = orders.filter((row) => row.abilityCodes.length >= 2)
          if (!valid.length) return []
          const topPick = [...valid].sort((a, b) => b.pickRate - a.pickRate)[0]
          const topWin = [...valid].sort((a, b) => b.winRate - a.winRate)[0]
          const picked =
            topPick.abilityCodes.join('-') === topWin.abilityCodes.join('-')
              ? [topPick]
              : [topPick, topWin]
          return picked.map((row, index) => ({
            ...row,
            rank: index + 1,
            plans: row.plans.slice(0, 1)
          }))
        }

        const shoeIds =
          shoesListResult.status === 'fulfilled'
            ? shoesListResult.value.map((entry) => entry.itemIds[0]).filter((id) => id > 0)
            : []
        const shoeIdSet = new Set(shoeIds)

        return {
          ...details,
          // Drop legacy starting items, full six-item builds, and partner relations.
          starting: [],
          builds: [],
          partners: [],
          augments:
            augmentsResult.status === 'fulfilled' && augmentsResult.value.length
              ? augmentsResult.value
              : details.augments,
          augmentsByQuality:
            augmentsResult.status === 'fulfilled' && augmentsResult.value.length
              ? augmentsResult.value.filter((row) => row.quality !== null)
              : details.augmentsByQuality,
          boots: shoesCoreResult.status === 'fulfilled' ? shoesCoreResult.value.boots : [],
          core: shoesCoreResult.status === 'fulfilled' ? shoesCoreResult.value.core : [],
          items:
            equipResult.status === 'fulfilled'
              ? equipResult.value
                  .filter(
                    (entry) =>
                      !shoeIdSet.has(entry.itemIds[0]) &&
                      entry.sample >= 300 &&
                      entry.pickRate >= 0.015
                  )
                  .map(({ sample: _sample, ...entry }, index) => ({
                    ...entry,
                    rank: index + 1
                  }))
              : [],
          shoeIds,
          fateWeapons:
            fateWeaponsResult.status === 'fulfilled' ? fateWeaponsResult.value : [],
          summonerSpells:
            summonerSkillsResult.status === 'fulfilled' ? summonerSkillsResult.value : [],
          skillOrders: summarizeSkillOrders(details.skillOrders)
        }
      }
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') {
        throw error
      }
      // Fall back to legacy Mayhem details when hex_station is unavailable.
    }
    return details
  }

  async loadMayhemSummary(championId: number, signal: AbortSignal) {
    const data = await this._loadMayhemChampions(signal)
    return { ...data, champions: data.champions.filter((row) => row.championId === championId) }
  }

  private async _loadMayhemChampions(signal: AbortSignal) {
    try {
      const patch = await this._resolveLatestPatch(signal)
      if (patch) {
        const data = await this._api.getHexStationHeroRank(patch, { signal })
        if (data.champions.length) {
          return data
        }
      }
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') {
        throw error
      }
      // Fall back to legacy Mayhem ranking endpoint.
    }

    return this._loadDatedChampions(
      (date) => this._api.getMayhemChampions(date, { signal }),
      signal
    )
  }

  private async _loadMayhemAugments(signal: AbortSignal) {
    try {
      const patch = await this._resolveLatestPatch(signal)
      if (patch) {
        const data = await this._api.getHexStationAugmentRank(patch, { signal })
        if (data.augments.length) {
          return data
        }
      }
    } catch (error) {
      if ((error as { name?: string })?.name === 'AbortError') {
        throw error
      }
      // Fall back to legacy Mayhem augments endpoint.
    }

    return this._api.getMayhemAugments({ signal })
  }

  loadRiftSection<K extends Qq101RiftSectionKey>(
    key: K,
    query: Qq101RiftQuery,
    championId: number,
    signal: AbortSignal
  ): Promise<Qq101RiftSections[K]> {
    const options = { signal }
    const requests: { [P in Qq101RiftSectionKey]: () => Promise<Qq101RiftSections[P]> } = {
      positions: () => this._api.getPositions(query, championId, options),
      matchups: () => this._api.getMatchups(query, championId, options),
      synergies: () => this._api.getSynergies(query, championId, options),
      summonerSpells: () => this._api.getSummonerSpells(query, championId, options),
      skillOrder: () => this._api.getSkillOrder(query, championId, options),
      build: () => this._api.getBuild(query, championId, options),
      runes: () => this._api.getRunes(query, championId, options),
      trend: () => this._api.getTrend(query, championId, options),
      tierStats: () => this._api.getTierStats(query, championId, options),
      durations: () => this._api.getDurations(query, championId, options),
      jungle: () => this._api.getJungleRoutes(query, championId, options)
    }

    return requests[key]()
  }

  async loadOverview(
    query: Qq101OverviewQuery,
    signal: AbortSignal,
    selection: Qq101MayhemBoard = { board: 'champions' }
  ): Promise<Qq101ChampionDataOverview> {
    if (query.mode === 'ranked') {
      const data = await this._api.getTierList(this._riftQuery(query, query.patch), { signal })

      return { mode: 'ranked', data }
    }

    if (query.mode === 'aram') {
      const data = await this._loadDatedChampions(
        (date) => this._api.getAramChampions(date, { signal }),
        signal
      )
      return { mode: 'aram', data }
    }

    if (query.mode === 'classic') {
      const data = await this._api.getClassicTierList(toQq101ClassicPosition(query.position), {
        signal
      })

      return { mode: 'classic', data }
    }

    if (selection.board === 'augments') {
      const data = await this._loadMayhemAugments(signal)

      return { mode: 'aram_mayhem', board: 'augments', data }
    }

    if (selection.board === 'synergies') {
      const data = await this._api.getMayhemPairSynergies(selection.query, { signal })

      return { mode: 'aram_mayhem', board: 'synergies', data }
    }

    const data = await this._loadMayhemChampions(signal)

    return { mode: 'aram_mayhem', board: 'champions', data }
  }

  private _dateBefore(days: number) {
    // QQ101 daily snapshots use China's calendar day, independent of OS timezone.
    return new Date(Date.now() + 8 * 60 * 60 * 1000 - days * 86400000)
      .toISOString()
      .slice(0, 10)
      .replaceAll('-', '')
  }

  private async _loadDatedChampions<T extends { champions: unknown[] }>(
    load: (date: string) => Promise<T>,
    signal: AbortSignal
  ) {
    const data = await load(this._dateBefore(1))
    signal.throwIfAborted()

    return data
  }

  private _riftQuery(preferences: Qq101ChampionDataPreferences, patch: string): Qq101RiftQuery {
    return {
      patch,
      tier: preferences.tier,
      position: toQq101Position(preferences.position)
    }
  }
}
