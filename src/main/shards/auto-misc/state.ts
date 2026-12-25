import {
  AutoMiscRankedStatus,
  DEFAULT_LUCKY_PORO_SHARD_IDS,
  type LuckyPoroRunState,
  type LuckyPoroSettings
} from '@shared/shards/auto-misc'
import { makeAutoObservable } from 'mobx'

export class AutoMiscSettings {
  autoReplyEnabled = false
  autoReplyEnableOnAway = false
  autoReplyText = ''

  lockOfflineStatus = false

  autoSetStatusMessageEnabled = false
  statusMessage = ''

  autoSetRankedStatusEnabled = false
  rankedStatus: AutoMiscRankedStatus = {
    queue: 'RANKED_SOLO_5x5',
    tier: 'CHALLENGER',
    division: 'I'
  }

  luckyPoroSettings: LuckyPoroSettings = {
    enabledShardIds: [...DEFAULT_LUCKY_PORO_SHARD_IDS],
    redeemsPerShard: 2
  }

  constructor() {
    makeAutoObservable(this)
  }
}

export class AutoMiscState {
  luckyPoroState: LuckyPoroRunState = {
    running: false,
    statusText: ''
  }

  setLuckyPoroState(next: LuckyPoroRunState) {
    this.luckyPoroState = next
  }

  constructor() {
    makeAutoObservable(this)
  }
}
