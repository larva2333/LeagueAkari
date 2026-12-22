import { useInstance } from '@renderer-shared/shards'
import { LeagueClientRenderer } from '@renderer-shared/shards/league-client'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { ref, toValue, watch, type MaybeRefOrGetter } from 'vue'

export interface ChampionAbilityInfo {
  name: string
  iconPath: string
}

export type ChampionAbilityMap = Partial<Record<'Q' | 'W' | 'E' | 'R', ChampionAbilityInfo>>

const abilityCache = new Map<number, ChampionAbilityMap>()
const pendingRequests = new Map<number, Promise<ChampionAbilityMap | null>>()

export function useChampionAbilityIcons(championId: MaybeRefOrGetter<number | undefined>) {
  const leagueClient = useInstance(LeagueClientRenderer)
  const lcs = useLeagueClientStore()
  const abilities = ref<ChampionAbilityMap>({})

  const load = async (id: number) => {
    const cached = abilityCache.get(id)
    if (cached) {
      abilities.value = cached
      return
    }

    if (!lcs.isConnected) {
      abilities.value = {}
      return
    }

    let request = pendingRequests.get(id)
    if (!request) {
      request = leagueClient.api.gameData
        .getChampDetails(id)
        .then(({ data }) => {
          const map: ChampionAbilityMap = {}
          for (const spell of data.spells ?? []) {
            const key = spell.spellKey?.toUpperCase()
            if (key === 'Q' || key === 'W' || key === 'E' || key === 'R') {
              map[key] = {
                name: spell.name,
                iconPath: spell.abilityIconPath
              }
            }
          }
          abilityCache.set(id, map)
          return map
        })
        .catch(() => null)
        .finally(() => {
          pendingRequests.delete(id)
        })
      pendingRequests.set(id, request)
    }

    const result = await request
    if (result && toValue(championId) === id) {
      abilities.value = result
    }
  }

  watch(
    [() => toValue(championId), () => lcs.isConnected],
    ([id, connected]) => {
      if (!id || id <= 0 || !connected) {
        abilities.value = abilityCache.get(id ?? -1) ?? {}
        return
      }

      void load(id)
    },
    { immediate: true }
  )

  return { abilities }
}
