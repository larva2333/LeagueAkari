<template>
  <div class="relative flex items-stretch gap-3">
    <!-- 左侧：各队横向柱状对比图（行高/头高与基础面板 TeamTable 严格一致） -->
    <div class="flex min-w-0 flex-1 flex-col gap-2">
      <div
        v-for="team in sortedTeams"
        :key="team.teamIdentifier"
        class="overflow-hidden rounded border border-solid"
        :class="getTeamBorderClass(team.winResult)"
      >
        <!-- 队伍指标标题栏（h-8，与 TeamTable 一致） -->
        <div
          class="box-border flex h-8 items-center justify-between px-2.5 text-xs"
          :class="getTeamHeaderClass(team.winResult)"
        >
          <span class="text-la-fg/85 font-medium">{{ selectedMetric.label }}</span>
          <span class="text-la-fg/55 [font-variant-numeric:tabular-nums]">
            {{ teamName(team.teamIdentifier) }} ·
            {{ formatMetricValue(getTeamTotal(team.teamIdentifier), selectedMetric.format) }}
          </span>
        </div>

        <!-- 玩家横向柱状条（h-14，与 TeamTable 严格一致） -->
        <div
          v-for="participant in getTeamParticipants(team.teamIdentifier)"
          :key="participant.puuid"
          class="border-t-la-line/5 box-border flex h-14 items-center gap-2 border-t border-r-0 border-b-0 border-l-0 border-solid px-2.5"
          :class="
            participant.puuid === puuid
              ? 'bg-sky-500/8 shadow-[inset_2px_0_0_0_var(--color-sky-500)] dark:bg-sky-400/10 dark:shadow-[inset_2px_0_0_0_var(--color-sky-400)]'
              : ''
          "
        >
          <!-- 头像 + MVP/SVP -->
          <div class="flex w-9 shrink-0 flex-col items-center">
            <ChampionIcon :champion-id="participant.championId" class="size-9! rounded-xs" />
            <span
              v-if="matchBadges[participant.puuid]"
              class="mt-0.5 box-border inline-flex h-3.5 items-center justify-center rounded-xs border border-solid px-1 font-[Arial,Helvetica,sans-serif] text-[10px] leading-none font-black tracking-wide"
              :class="
                matchBadges[participant.puuid] === 'mvp'
                  ? 'border-transparent bg-yellow-300 text-zinc-950 shadow-[0_0_6px_rgba(253,224,71,0.5)]'
                  : 'border-black/15 bg-white text-zinc-950 shadow-xs'
              "
            >
              {{ matchBadges[participant.puuid].toUpperCase() }}
            </span>
          </div>

          <!-- 玩家名 + 成就图标 -->
          <div class="flex w-36 shrink-0 flex-col justify-center gap-0.5">
            <div
              class="cursor-pointer truncate text-xs leading-tight"
              :class="
                matchBadges[participant.puuid] === 'mvp'
                  ? 'font-bold text-amber-500 dark:text-yellow-300'
                  : matchBadges[participant.puuid] === 'svp'
                    ? 'font-bold text-indigo-700 dark:text-sky-300'
                    : participant.puuid === puuid
                      ? 'text-la-fg font-bold'
                      : 'text-la-fg/85'
              "
              @click="navigateToSummonerByPuuid(participant.puuid)"
            >
              <template v-if="hidePrivacy">
                {{ resources.champions.name(participant.championId) }}
              </template>
              <template v-else>
                {{ participant.gameName
                }}<template v-if="participant.tagLine">#{{ participant.tagLine }}</template>
              </template>
            </div>
            <AchievementIcons :badges="achievementBadges[participant.puuid] ?? []" />
          </div>

          <!-- 柱状条 + 数值 -->
          <div class="flex min-w-0 flex-1 items-center">
            <div
              class="h-5 min-w-1 rounded-r-xs transition-all duration-200"
              :class="getBarClass(team.winResult)"
              :style="{ width: getBarWidth(participant) }"
            ></div>
            <span
              class="text-la-fg/95 ml-2.5 shrink-0 text-sm font-semibold [font-variant-numeric:tabular-nums]"
              :title="getMetricValue(participant).toLocaleString()"
            >
              {{ formatMetricValue(getMetricValue(participant), selectedMetric.format) }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 右侧：分组指标选择器（绝对定位填充左侧高度，内部滚动，绝不撑高表格） -->
    <div class="relative w-50 shrink-0">
      <div
        class="bg-la-card border-la-line/10 absolute inset-0 overflow-y-auto rounded border border-solid p-2.5"
      >
        <div class="flex flex-col gap-3">
          <div v-for="group in visibleGroups" :key="group.title" class="flex flex-col gap-0.5">
            <div class="text-la-fg/50 px-1 pb-0.5 text-xs font-medium">
              {{ group.title }}
            </div>

            <button
              v-for="item in group.items"
              :key="item.key"
              type="button"
              class="flex w-full cursor-pointer items-center gap-2 rounded-xs border-0 bg-transparent px-1 py-1.5 text-left text-sm transition-colors"
              :class="
                selectedMetricKey === item.key
                  ? 'font-semibold text-amber-600 dark:text-amber-300'
                  : 'text-la-fg/80 hover:bg-la-tint/8 hover:text-la-fg'
              "
              @click="selectedMetricKey = item.key"
            >
              <span
                class="inline-block size-2 shrink-0 rotate-45 border border-solid transition-colors"
                :class="
                  selectedMetricKey === item.key
                    ? 'border-amber-500 bg-amber-400 dark:border-amber-300 dark:bg-amber-300'
                    : 'border-la-fg/40 bg-transparent'
                "
              ></span>
              <span class="truncate">{{ item.label }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import type { MatchParticipant } from '@shared/data-adapter/match-history/participants'
import { computed, ref } from 'vue'

import { useMatchCard } from '../context'
import { computeAchievementBadges, computeMatchBadges } from '../utils/badges'
import { useTeamName } from '../utils/text'
import AchievementIcons from '../widgets/AchievementIcons.vue'

type MetricFormat = 'compact' | 'integer' | 'seconds'

interface MetricItem {
  key: string
  label: string
  format: MetricFormat
  getValue: (p: MatchParticipant) => number
  available?: (participants: MatchParticipant[]) => boolean
}

interface MetricGroup {
  title: string
  items: MetricItem[]
}

const METRIC_GROUPS: MetricGroup[] = [
  {
    title: '对英雄造成伤害',
    items: [
      {
        key: 'totalDamageDealtToChampions',
        label: '对英雄的总伤害',
        format: 'compact',
        getValue: (p) => p.totalDamageDealtToChampions
      },
      {
        key: 'physicalDamageDealtToChampions',
        label: '对英雄的物理伤害',
        format: 'compact',
        getValue: (p) => p.physicalDamageDealtToChampions
      },
      {
        key: 'magicDamageDealtToChampions',
        label: '对英雄的魔法伤害',
        format: 'compact',
        getValue: (p) => p.magicDamageDealtToChampions
      },
      {
        key: 'trueDamageDealtToChampions',
        label: '对英雄的真实伤害',
        format: 'compact',
        getValue: (p) => p.trueDamageDealtToChampions
      }
    ]
  },
  {
    title: '承受伤害和治疗',
    items: [
      {
        key: 'totalDamageTaken',
        label: '承受伤害',
        format: 'compact',
        getValue: (p) => p.totalDamageTaken
      },
      {
        key: 'physicalDamageTaken',
        label: '承受物理伤害',
        format: 'compact',
        getValue: (p) => p.physicalDamageTaken
      },
      {
        key: 'magicDamageTaken',
        label: '承受魔法伤害',
        format: 'compact',
        getValue: (p) => p.magicDamageTaken
      },
      {
        key: 'trueDamageTaken',
        label: '承受真实伤害',
        format: 'compact',
        getValue: (p) => p.trueDamageTaken
      },
      {
        key: 'totalHeal',
        label: '治疗总量',
        format: 'compact',
        getValue: (p) => p.totalHeal
      },
      {
        key: 'effectiveHealAndShielding',
        label: '有效治疗和护盾',
        format: 'compact',
        getValue: (p) => p.effectiveHealAndShielding ?? 0,
        available: (list) => list.some((p) => (p.effectiveHealAndShielding ?? 0) > 0)
      }
    ]
  },
  {
    title: '收入与发育',
    items: [
      {
        key: 'goldEarned',
        label: '获得金钱',
        format: 'compact',
        getValue: (p) => p.goldEarned
      },
      {
        key: 'goldSpent',
        label: '花费金钱',
        format: 'compact',
        getValue: (p) => p.goldSpent
      },
      {
        key: 'cs',
        label: '补兵总数',
        format: 'integer',
        getValue: (p) => p.cs
      }
    ]
  },
  {
    title: '战斗与推进',
    items: [
      {
        key: 'kills',
        label: '击杀数',
        format: 'integer',
        getValue: (p) => p.kills
      },
      {
        key: 'assists',
        label: '助攻数',
        format: 'integer',
        getValue: (p) => p.assists
      },
      {
        key: 'totalDamageToTowers',
        label: '对防御塔伤害',
        format: 'compact',
        getValue: (p) => p.totalDamageToTowers
      },
      {
        key: 'timeCCingOthers',
        label: '控制时长',
        format: 'seconds',
        getValue: (p) => p.timeCCingOthers
      }
    ]
  },
  {
    title: '视野',
    items: [
      {
        key: 'visionScore',
        label: '视野得分',
        format: 'integer',
        getValue: (p) => p.visionScore
      },
      {
        key: 'wardsPlaced',
        label: '放置守卫',
        format: 'integer',
        getValue: (p) => p.wardsPlaced
      },
      {
        key: 'wardsKilled',
        label: '摧毁守卫',
        format: 'integer',
        getValue: (p) => p.wardsKilled
      },
      {
        key: 'visionWardsBoughtInGame',
        label: '购买控制守卫',
        format: 'integer',
        getValue: (p) => p.visionWardsBoughtInGame
      }
    ]
  }
]

const resources = useAkariResourceProvider()
const teamName = useTeamName()

const { basicInfo, teams, participants, puuid, hidePrivacy, navigateToSummonerByPuuid } =
  useMatchCard()

const selectedMetricKey = ref('totalDamageDealtToChampions')

const visibleGroups = computed(() => {
  return METRIC_GROUPS.map((group) => ({
    title: group.title,
    items: group.items.filter((item) => !item.available || item.available(participants.value))
  })).filter((group) => group.items.length > 0)
})

const allVisibleItems = computed(() => visibleGroups.value.flatMap((g) => g.items))

const selectedMetric = computed(() => {
  return (
    allVisibleItems.value.find((item) => item.key === selectedMetricKey.value) ??
    allVisibleItems.value[0]
  )
})

const sortedTeams = computed(() => {
  if (basicInfo.value.isCherrySubteam) {
    return teams.value.teamStatsArr.toSorted((a, b) => a.subteamPlacement - b.subteamPlacement)
  }

  return teams.value.teamStatsArr.toSorted((a, b) =>
    a.teamIdentifier.localeCompare(b.teamIdentifier)
  )
})

const matchBadges = computed(() => computeMatchBadges(participants.value, teams.value.teamStatMap))
const achievementBadges = computed(() => computeAchievementBadges(participants.value))

const getTeamParticipants = (teamIdentifier: string) => {
  return participants.value.filter((p) => p.teamIdentifier === teamIdentifier)
}

const getMetricValue = (participant: MatchParticipant) => {
  return selectedMetric.value.getValue(participant)
}

const maxValue = computed(() => {
  return Math.max(1, ...participants.value.map((p) => getMetricValue(p)))
})

const getTeamTotal = (teamIdentifier: string) => {
  return getTeamParticipants(teamIdentifier).reduce((sum, p) => sum + getMetricValue(p), 0)
}

const getBarWidth = (participant: MatchParticipant) => {
  const val = getMetricValue(participant)
  if (val <= 0) return '0%'
  const ratio = Math.min(1, val / maxValue.value)
  return `${Math.max(1, ratio * 78)}%`
}

const formatMetricValue = (value: number, format: MetricFormat) => {
  if (format === 'seconds') {
    return `${Math.round(value)}s`
  }
  if (format === 'integer') {
    return Math.round(value).toLocaleString()
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}k`
  }
  return String(Math.round(value))
}

const getTeamBorderClass = (winResult: string) => {
  if (winResult === 'win') {
    return 'border-emerald-600/15 dark:border-emerald-400/15'
  }
  if (winResult === 'loss') {
    return 'border-rose-700/15 dark:border-rose-400/15'
  }
  return 'border-la-line/10'
}

const getTeamHeaderClass = (winResult: string) => {
  if (winResult === 'win') {
    return 'bg-emerald-600/10 dark:bg-emerald-400/10'
  }
  if (winResult === 'loss') {
    return 'bg-rose-700/10 dark:bg-rose-400/10'
  }
  return 'bg-la-tint/10'
}

const getBarClass = (winResult: string) => {
  if (winResult === 'win') {
    return 'bg-emerald-500 dark:bg-emerald-400'
  }
  if (winResult === 'loss') {
    return 'bg-rose-500 dark:bg-rose-400'
  }
  return 'bg-la-accent'
}
</script>
