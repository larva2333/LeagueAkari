<template>
  <ChampionBench
    v-if="session?.benchEnabled"
    :current-champion-id="lcs.champSelect.currentChampion || null"
    :current-champion-rank="currentOption?.rank"
    :current-champion-grade="currentOption?.grade"
    :current-champion-source="currentOption?.rankSource"
    :current-champion-win-rate="currentOption?.winRate"
    :rank-mode="currentOption?.rankMode ?? mode"
    :champions="champions"
    :subset="personalChampions"
    :selecting="isSelecting"
    :selected-preview-id="selectedPreviewId"
    :overlay="overlay"
    @select="handleSelect"
    @preview="emit('preview', $event)"
  />
</template>

<script setup lang="ts">
import { useComponentName } from '@renderer-shared/composables/useComponentName'
import { useInstance } from '@renderer-shared/shards'
import { LeagueClientRenderer } from '@renderer-shared/shards/league-client'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { LoggerRenderer } from '@renderer-shared/shards/logger'
import { useTranslation } from 'i18next-vue'
import { useMessage } from 'naive-ui'
import { computed, ref } from 'vue'

import ChampionBench from './ChampionBench.vue'
import { parseGradeTier } from './grade-tier'
import type { MayhemChampionStats } from './mayhem/useQq101MayhemStats'
import type { BenchChampionOption, ChampionRankSource } from './types'
import { useChampionBenchRanks } from './useChampionBenchRanks'

const { t } = useTranslation()
const message = useMessage()
const componentName = useComponentName()

const lcs = useLeagueClientStore()
const lc = useInstance(LeagueClientRenderer)
const logger = useInstance(LoggerRenderer)
const { mayhemStats, overlay, selectedPreviewId } = defineProps<{
  mayhemStats: Record<number, MayhemChampionStats>
  overlay?: boolean
  selectedPreviewId?: number | null
}>()

const emit = defineEmits<{
  preview: [championId: number]
}>()

const isSelecting = ref(false)

const session = computed(() => lcs.champSelect.session)
const phase = computed(() => session.value?.timer.phase)
const subset = computed(() => lcs.lobbyTeamBuilder.champSelect.subsetChampionList)
const currentChampionId = computed(() => lcs.champSelect.currentChampion || null)
const trackedChampionIds = computed(() => [
  ...new Set([
    ...(currentChampionId.value ? [currentChampionId.value] : []),
    ...(session.value?.benchChampions ?? []).map(({ championId }) => championId),
    ...subset.value
  ])
])
const { ranks, mode } = useChampionBenchRanks(trackedChampionIds)

const rankSourcePriority: Record<ChampionRankSource, number> = {
  qq101: 0,
  opgg: 1,
  aramhex: 2
}

const pendingCardPick = computed(() => {
  const current = session.value
  if (!current?.allowSubsetChampionPicks || phase.value !== 'BAN_PICK') {
    return
  }

  return current.actions
    .flat()
    .find(
      (action) =>
        action.actorCellId === current.localPlayerCellId &&
        action.type === 'pick' &&
        !action.completed
    )
})

const canUseBench = computed(() => {
  if (!session.value?.benchEnabled) {
    return false
  }

  return (
    phase.value === 'FINALIZATION' ||
    (session.value.allowSubsetChampionPicks && phase.value === 'BAN_PICK')
  )
})

const availability = (championId: number): BenchChampionOption['availability'] => {
  if (!lcs.champSelect.currentPickableChampionIds.has(championId)) {
    return 'locked'
  }

  if (!canUseBench.value || (phase.value === 'BAN_PICK' && !subset.value.includes(championId))) {
    return 'waiting'
  }

  return 'available'
}

const toOption = (championId: number): BenchChampionOption => {
  const rank = ranks.value[championId]
  const stat = mayhemStats[championId]
  if (
    stat?.rank > 0 &&
    (stat.band !== null ||
      !rank ||
      rankSourcePriority[stat.source] <= rankSourcePriority[rank.source])
  ) {
    return {
      championId,
      availability: availability(championId),
      rank: stat.rank,
      rankMode: 'aram_mayhem',
      grade: stat.grade || undefined,
      rankSource: stat.source,
      winRate: stat.winRate
    }
  }

  return {
    championId,
    availability: availability(championId),
    ...(rank
      ? {
          rank: rank.rank,
          grade: rank.grade,
          rankSource: rank.source,
          winRate: rank.winRate ?? null,
          ...(mode.value ? { rankMode: mode.value } : {})
        }
      : {})
  }
}

const currentOption = computed(() =>
  currentChampionId.value ? toOption(currentChampionId.value) : undefined
)

const compareByPerformance = (a: BenchChampionOption, b: BenchChampionOption) => {
  const tierA = parseGradeTier(a.grade) ?? Number.MAX_SAFE_INTEGER
  const tierB = parseGradeTier(b.grade) ?? Number.MAX_SAFE_INTEGER
  if (tierA !== tierB) {
    return tierA - tierB
  }

  const winRateA = a.winRate ?? -1
  const winRateB = b.winRate ?? -1
  if (winRateA !== winRateB) {
    return winRateB - winRateA
  }

  const rankA = a.rank ?? Number.MAX_SAFE_INTEGER
  const rankB = b.rank ?? Number.MAX_SAFE_INTEGER
  if (rankA !== rankB) {
    return rankA - rankB
  }

  return a.championId - b.championId
}

const personalIds = computed(() => (pendingCardPick.value ? subset.value : []))
const personalChampions = computed(() =>
  personalIds.value.map(toOption).toSorted(compareByPerformance)
)

const champions = computed(() => {
  const bench = session.value?.benchChampions ?? []

  return bench
    .filter(({ championId }) => !personalIds.value.includes(championId))
    .map(({ championId }) => toOption(championId))
    .toSorted(compareByPerformance)
})

const handleSelect = async (championId: number, complete: boolean) => {
  if (isSelecting.value || availability(championId) !== 'available') {
    return
  }

  isSelecting.value = true

  try {
    if (pendingCardPick.value) {
      await lc.api.champSelect.pickOrBan(championId, complete, 'pick', pendingCardPick.value.id)
    } else {
      await lc.api.champSelect.benchSwap(championId)
    }
    emit('preview', championId)
  } catch (error: any) {
    logger.warn(componentName, 'Failed to swap or pick champion', error)
    message.warning(() => t('activity.championBench.swapFailed', { reason: error.message }))
  } finally {
    isSelecting.value = false
  }
}
</script>
