import type { MatchCardPremadeInfo } from '@renderer-shared/components/match-card/types'
import { useComponentName } from '@renderer-shared/composables/useComponentName'
import { useInstance } from '@renderer-shared/shards'
import { LeagueClientRenderer } from '@renderer-shared/shards/league-client'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { LoggerRenderer } from '@renderer-shared/shards/logger'
import { useOngoingGameStore } from '@renderer-shared/shards/ongoing-game/store'
import { SavedPlayerRenderer } from '@renderer-shared/shards/saved-player'
import { SgpRenderer } from '@renderer-shared/shards/sgp'
import { EMPTY_PUUID } from '@shared/constants/common'
import { toIdentities } from '@shared/data-adapter/match-history/identities'
import type { LcuOrSgpGameSummary } from '@shared/data-adapter/wrapper'
import { type TeamMatchRecord, inferPremadeTeamsFromMatches } from '@shared/utils/team-up-calc'
import { useTranslation } from 'i18next-vue'
import { useMessage } from 'naive-ui'
import PQueue from 'p-queue'
import { type Ref, ref, watch } from 'vue'

const INFER_CONCURRENCY = 3
const INFER_MATCH_HISTORY_COUNT = 20

export function useMatchHistoryPremadeRecords(options: {
  games: Ref<LcuOrSgpGameSummary[]>
  isCrossRegion: Ref<boolean>
  sgpServerId: Ref<string>
}) {
  const { games, isCrossRegion, sgpServerId } = options

  const componentName = useComponentName()
  const lc = useInstance(LeagueClientRenderer)
  const sgp = useInstance(SgpRenderer)
  const savedPlayer = useInstance(SavedPlayerRenderer)
  const logger = useInstance(LoggerRenderer)
  const lcs = useLeagueClientStore()
  const ogs = useOngoingGameStore()
  const message = useMessage()
  const { t } = useTranslation()

  const premadeMap = ref<Record<number, MatchCardPremadeInfo>>({})
  const premadeLoading = ref<Record<number, boolean>>({})

  const resolveScope = (source: 'lcu' | 'sgp') => {
    const auth = lcs.auth
    if (!isCrossRegion.value && auth?.region && auth.rsoPlatformId) {
      return {
        region: auth.region,
        rsoPlatformId: auth.rsoPlatformId
      }
    }

    const platform = sgpServerId.value || auth?.rsoPlatformId || source.toUpperCase()
    return {
      region: isCrossRegion.value ? sgpServerId.value || 'CROSS' : auth?.region || platform,
      rsoPlatformId: platform
    }
  }

  const loadPersistedRecords = async (gameList: LcuOrSgpGameSummary[]) => {
    if (!gameList.length) {
      return
    }

    const firstSource = gameList[0].source
    const scope = resolveScope(firstSource)
    const gameIds = gameList.map((game) => game.gameId).filter((id) => id > 0)

    if (!gameIds.length) {
      return
    }

    try {
      const records = await savedPlayer.queryGamePremadeRecords({
        gameIds,
        region: scope.region,
        rsoPlatformId: scope.rsoPlatformId
      })

      if (!records.length) {
        return
      }

      const nextMap = { ...premadeMap.value }
      for (const record of records) {
        nextMap[record.gameId] = {
          source: record.source,
          groups: record.groups
        }
      }

      premadeMap.value = nextMap
    } catch (error) {
      logger.warn(componentName, 'Failed to load persisted premade records', error)
    }
  }

  const fetchPlayerMatches = async (
    targetPuuid: string,
    summary: LcuOrSgpGameSummary
  ): Promise<TeamMatchRecord[]> => {
    let summaries: LcuOrSgpGameSummary[] = []

    if (summary.source === 'sgp') {
      const { data } = await sgp.api.matchHistoryQuery.getMatchHistorySummaryByPlayerPuuid(
        targetPuuid,
        {
          startIndex: 0,
          count: INFER_MATCH_HISTORY_COUNT,
          __sgpServerId: sgpServerId.value
        }
      )

      summaries = (data.games || [])
        .filter((game) => game.json)
        .map((game) => ({ source: 'sgp', gameId: game.json.gameId, data: game }))
    } else {
      const { data } = await lc.api.matchHistory.getMatchHistory(
        targetPuuid,
        0,
        INFER_MATCH_HISTORY_COUNT - 1
      )

      const rawGames = (data.games?.games || []).filter(
        (game) => !!game && typeof game.gameId === 'number'
      )

      summaries = rawGames.map((game) => ({ source: 'lcu', gameId: game.gameId, data: game }))
    }

    const records: TeamMatchRecord[] = []
    for (const item of summaries) {
      const groupedByTeamId = toIdentities(item).reduce(
        (acc, identity) => {
          if (!identity.puuid || identity.puuid === EMPTY_PUUID) {
            return acc
          }

          if (!acc[identity.teamId]) {
            acc[identity.teamId] = []
          }

          acc[identity.teamId].push(identity.puuid)
          return acc
        },
        {} as Record<number, string[]>
      )

      for (const [teamId, players] of Object.entries(groupedByTeamId)) {
        if (players.length > 1) {
          records.push({
            id: String(item.gameId),
            teamId: Number(teamId),
            players
          })
        }
      }
    }

    return records
  }

  const inferPremadeForGame = async (summary: LcuOrSgpGameSummary) => {
    const gameId = summary.gameId
    if (premadeLoading.value[gameId]) {
      return
    }

    const identities = toIdentities(summary).filter(
      (identity) => identity.puuid && identity.puuid !== EMPTY_PUUID
    )
    const playerPuuids = Array.from(new Set(identities.map((identity) => identity.puuid)))

    if (playerPuuids.length < 2) {
      return
    }

    const teamByPuuid = new Map<string, number>()
    for (const identity of identities) {
      teamByPuuid.set(identity.puuid, identity.teamId)
    }

    premadeLoading.value = {
      ...premadeLoading.value,
      [gameId]: true
    }

    try {
      const queue = new PQueue({ concurrency: INFER_CONCURRENCY })
      const results = await Promise.allSettled(
        playerPuuids.map((playerPuuid) =>
          queue.add(() => fetchPlayerMatches(playerPuuid, summary))
        )
      )

      const allMatches: TeamMatchRecord[] = []
      let succeededCount = 0

      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) {
          succeededCount += 1
          allMatches.push(...result.value)
        }
      }

      if (succeededCount < 2) {
        message.warning(t('matchCard.premade.inferFailed'))
        return
      }

      const threshold = Math.max(2, ogs.settings.premadeTeamInferMatchCountThreshold || 5)
      const inferredGroups = inferPremadeTeamsFromMatches(allMatches, playerPuuids, threshold)
        .filter((group) => {
          if (group.length < 2) {
            return false
          }

          const firstTeam = teamByPuuid.get(group[0])
          return firstTeam !== undefined && group.every((puuid) => teamByPuuid.get(puuid) === firstTeam)
        })

      const existing = premadeMap.value[gameId]
      if (existing?.source === 'official') {
        message.info(t('matchCard.premade.officialExists'))
        return
      }

      premadeMap.value = {
        ...premadeMap.value,
        [gameId]: {
          source: 'inferred',
          groups: inferredGroups
        }
      }

      if (inferredGroups.length > 0) {
        const scope = resolveScope(summary.source)
        void savedPlayer
          .saveGamePremadeRecord({
            gameId,
            region: scope.region,
            rsoPlatformId: scope.rsoPlatformId,
            source: 'inferred',
            groups: inferredGroups
          })
          .catch((error) => {
            logger.warn(componentName, 'Failed to persist inferred premade record', error)
          })

        message.success(
          t('matchCard.premade.inferSuccess', {
            count: inferredGroups.length
          })
        )
      } else {
        message.info(t('matchCard.premade.inferEmpty'))
      }
    } catch (error) {
      logger.warn(componentName, 'Failed to infer premade teams for game', gameId, error)
      message.warning(t('matchCard.premade.inferFailed'))
    } finally {
      premadeLoading.value = {
        ...premadeLoading.value,
        [gameId]: false
      }
    }
  }

  watch(
    () => games.value.map((game) => `${game.source}:${game.gameId}`).join(','),
    () => {
      void loadPersistedRecords(games.value)
    },
    { immediate: true }
  )

  return {
    premadeMap,
    premadeLoading,
    inferPremadeForGame
  }
}
