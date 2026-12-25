import {
  DEFAULT_LUCKY_PORO_SHARD_IDS,
  type AutoMiscRankedStatus,
  type LuckyPoroRunState,
  type LuckyPoroSettings
} from '@shared/shards/auto-misc'
import { defineStore } from 'pinia'
import { ref, shallowReactive } from 'vue'

export const useAutoMiscStore = defineStore('shard:auto-misc-renderer', () => {
  const settings = shallowReactive({
    autoReplyEnabled: false,
    autoReplyEnableOnAway: false,
    autoReplyText: '',
    lockOfflineStatus: false,
    autoSetStatusMessageEnabled: false,
    statusMessage: '',
    autoSetRankedStatusEnabled: false,
    rankedStatus: {
      queue: 'RANKED_SOLO_5x5',
      tier: 'CHALLENGER',
      division: 'I'
    } as AutoMiscRankedStatus,
    luckyPoroSettings: {
      enabledShardIds: [...DEFAULT_LUCKY_PORO_SHARD_IDS],
      redeemsPerShard: 2
    } as LuckyPoroSettings
  })

  const luckyPoroState = ref<LuckyPoroRunState>({
    running: false,
    statusText: ''
  })

  return {
    settings,
    luckyPoroState
  }
})
