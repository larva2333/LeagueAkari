export type AutoMiscRankedTier =
  | 'IRON'
  | 'BRONZE'
  | 'SILVER'
  | 'GOLD'
  | 'PLATINUM'
  | 'EMERALD'
  | 'DIAMOND'
  | 'MASTER'
  | 'GRANDMASTER'
  | 'CHALLENGER'

export type AutoMiscRankedDivision = 'I' | 'II' | 'III' | 'IV'

export interface AutoMiscRankedStatus {
  queue: string
  tier: AutoMiscRankedTier
  division: AutoMiscRankedDivision
}

export interface LuckyPoroShardDefinition {
  id: 'teemo' | 'nidalee' | 'gragas' | 'amumu' | 'corki' | 'garen' | 'yorick' | 'missFortune'
  championId: number
  ocrPattern: string
  xRatio: number
  yRatio: number
  firstScreen: boolean
}

export const LUCKY_PORO_SHARDS: readonly LuckyPoroShardDefinition[] = [
  { id: 'teemo', championId: 17, ocrPattern: '提莫|圣诞开心鬼|开心鬼', xRatio: 0.505, yRatio: 0.374, firstScreen: true },
  { id: 'nidalee', championId: 76, ocrPattern: '奈德丽|德丽|雪装', xRatio: 0.762, yRatio: 0.374, firstScreen: true },
  { id: 'gragas', championId: 79, ocrPattern: '古拉加斯|古加斯|拉加斯|圣诞老人|酒桶', xRatio: 0.505, yRatio: 0.557, firstScreen: true },
  { id: 'amumu', championId: 32, ocrPattern: '阿木木|木木|主人不要|人不要', xRatio: 0.762, yRatio: 0.557, firstScreen: true },
  { id: 'corki', championId: 42, ocrPattern: '库奇|急速前进', xRatio: 0.505, yRatio: 0.74, firstScreen: false },
  { id: 'garen', championId: 86, ocrPattern: '盖伦|盂伦|黄金骑士|黄金掎', xRatio: 0.762, yRatio: 0.74, firstScreen: false },
  { id: 'yorick', championId: 83, ocrPattern: '约里克|地狱送葬|地獄送葬', xRatio: 0.505, yRatio: 0.923, firstScreen: false },
  { id: 'missFortune', championId: 21, ocrPattern: '厄运小姐|厄运|特工狂花|恃工狂花', xRatio: 0.762, yRatio: 0.923, firstScreen: false }
] as const

export type LuckyPoroShardId = (typeof LUCKY_PORO_SHARDS)[number]['id']

export const DEFAULT_LUCKY_PORO_SHARD_IDS: LuckyPoroShardId[] = LUCKY_PORO_SHARDS.filter(
  (shard) => shard.firstScreen
).map((shard) => shard.id)

export interface LuckyPoroSettings {
  enabledShardIds: LuckyPoroShardId[]
  redeemsPerShard: number
}

export interface LuckyPoroRunState {
  running: boolean
  statusText: string
}
