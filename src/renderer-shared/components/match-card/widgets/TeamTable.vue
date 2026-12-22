<template>
  <div class="@container overflow-hidden rounded border border-solid" :class="tone.borderClass">
    <!-- header with aligned numeric column titles -->
    <div
      class="box-border flex h-8 items-center justify-between gap-2 px-2.5 text-xs"
      :class="tone.headerClass"
    >
      <!-- team summary -->
      <div class="flex min-w-0 items-center gap-3">
        <div class="flex shrink-0 items-center gap-1">
          <div
            class="text-xs font-bold"
            :class="{
              'text-sky-700 dark:text-sky-300': team.winResult === 'win',
              'text-rose-700 dark:text-rose-300': team.winResult === 'loss',
              'text-la-fg/80': team.winResult === 'remake' || team.winResult === 'abort'
            }"
          >
            {{
              gameResultName(
                team.subteamPlacement,
                team.winResult,
                team.isSurrender,
                resources.runtime.locale
              )
            }}
          </div>
          <span class="text-la-fg/60 hidden @[780px]:inline">{{ teamName(teamIdentifier) }}</span>
        </div>

        <div class="text-la-fg/80 shrink-0 text-xs [font-variant-numeric:tabular-nums]">
          {{ team.totalKills }} / {{ team.totalDeaths }} / {{ team.totalAssists }}
        </div>

        <div class="text-la-fg/65 shrink-0 text-xs [font-variant-numeric:tabular-nums]">
          {{ (team.totalGoldEarned / 1000).toFixed(1) }}k
        </div>

        <!-- core objectives -->
        <div v-if="team.teamInfo" class="hidden items-center gap-2 @[680px]:flex">
          <div
            class="text-la-fg/60 flex items-center gap-0.5"
            :title="t('matchCard.teamTable.objectives.tower')"
          >
            <Tower class="size-3.5" />
            <span>{{ team.teamInfo.objectives.tower.kills }}</span>
          </div>
          <div
            class="text-la-fg/60 flex items-center gap-0.5"
            :title="t('matchCard.teamTable.objectives.inhibitor')"
          >
            <Inhibitor class="size-3.5" />
            <span>{{ team.teamInfo.objectives.inhibitor.kills }}</span>
          </div>
          <div
            class="text-la-fg/60 flex items-center gap-0.5"
            :title="t('matchCard.teamTable.objectives.dragon')"
          >
            <Dragon class="size-3.5" />
            <span>{{ team.teamInfo.objectives.dragon.kills }}</span>
          </div>
          <div
            class="text-la-fg/60 flex items-center gap-0.5"
            :title="t('matchCard.teamTable.objectives.baron')"
          >
            <Baron class="size-3.5" />
            <span>{{ team.teamInfo.objectives.baron.kills }}</span>
          </div>
        </div>
      </div>

      <!-- column headers (aligned with numeric columns below) -->
      <div class="text-la-fg/60 flex shrink-0 items-center gap-2 text-[11px] font-medium">
        <div class="w-20 text-center">KDA</div>
        <div class="w-12 text-right">金钱</div>
        <div class="w-14 text-right">英雄伤害</div>
        <div class="w-14 text-right">承受伤害</div>
        <div class="w-11 text-right">评分</div>
      </div>
    </div>

    <!-- players (uniform h-14 height so Overview and Details tabs align perfectly) -->
    <div
      v-for="participant in teamParticipants"
      :key="participant.puuid"
      :class="
        participant.puuid === puuid
          ? 'bg-sky-500/8 shadow-[inset_2px_0_0_0_var(--color-sky-500)] dark:bg-sky-400/10 dark:shadow-[inset_2px_0_0_0_var(--color-sky-400)]'
          : ''
      "
      class="border-t-la-line/5 box-border flex h-14 items-center justify-between gap-2 border-t border-r-0 border-b-0 border-l-0 border-solid px-2.5"
    >
      <!-- left cluster: avatar + name/achievements + spells + items + augments -->
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <!-- avatar + MVP/SVP below avatar -->
        <NPopover placement="right">
          <template #trigger>
            <div class="relative flex w-9 shrink-0 cursor-pointer flex-col items-center">
              <div class="relative size-9">
                <ChampionIcon :champion-id="participant.championId" class="size-full! rounded-xs" />

                <div
                  class="absolute right-0 bottom-0 rounded-tl-xs bg-black/75 px-0.5 text-[9px] leading-tight text-white/90"
                >
                  {{ participant.level }}
                </div>
              </div>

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
          </template>
          <RadarChart :puuid="participant.puuid" />
        </NPopover>

        <!-- name + WeGame-style achievement icons (no double kill) -->
        <div class="flex w-32 shrink-0 flex-col justify-center gap-0.5 @[900px]:w-36">
          <NTooltip>
            <template #trigger>
              <div
                class="flex cursor-pointer items-center gap-1 text-xs leading-tight"
                @click="navigateToSummonerByPuuid(participant.puuid)"
                @mousedown="handleMouseDown"
                @mouseup="handleMouseUp($event, participant.puuid)"
                :class="
                  matchBadges[participant.puuid] === 'mvp'
                    ? 'font-bold text-amber-500 dark:text-yellow-300'
                    : matchBadges[participant.puuid] === 'svp'
                      ? 'font-bold text-indigo-700 dark:text-sky-300'
                      : participant.puuid === puuid
                        ? 'text-la-fg font-bold'
                        : ''
                "
              >
                <NIcon
                  class="text-la-fg/80 shrink-0"
                  v-if="!participant.puuid || participant.puuid === EMPTY_PUUID"
                >
                  <Robot />
                </NIcon>

                <div class="min-w-0 flex-1 truncate">
                  <template v-if="hidePrivacy">
                    {{ resources.champions.name(participant.championId) }}
                  </template>
                  <template v-else>
                    {{ participant.gameName }}
                    <template v-if="participant.tagLine">#{{ participant.tagLine }}</template>
                  </template>
                </div>

                <NTooltip v-if="premadeBadgeMap[participant.puuid]" :keep-alive-on-hover="false">
                  <template #trigger>
                    <span
                      class="inline-flex size-3.5 shrink-0 items-center justify-center rounded-xs text-[10px] leading-none font-bold"
                      :style="{
                        backgroundColor: premadeBadgeMap[participant.puuid].backgroundColor,
                        color: premadeBadgeMap[participant.puuid].textColor
                      }"
                    >
                      {{ premadeBadgeMap[participant.puuid].label }}
                    </span>
                  </template>
                  <span class="text-xs">
                    {{
                      t(
                        premadeBadgeMap[participant.puuid].source === 'official'
                          ? 'matchCard.premade.tooltipOfficial'
                          : 'matchCard.premade.tooltipInferred',
                        {
                          team: premadeBadgeMap[participant.puuid].label,
                          size: premadeBadgeMap[participant.puuid].size
                        }
                      )
                    }}
                  </span>
                </NTooltip>
              </div>
            </template>
            <div class="flex items-center gap-1 text-xs" v-if="!hidePrivacy">
              <span class="font-bold">{{ participant.gameName }}</span>
              <span v-if="participant.tagLine" class="text-white/80"
                >#{{ participant.tagLine }}</span
              >
            </div>
            <div class="flex items-center gap-1 text-xs" v-else>
              <span class="font-bold">{{ resources.champions.name(participant.championId) }}</span>
            </div>
          </NTooltip>

          <AchievementIcons :badges="achievementBadges[participant.puuid] ?? []" />
        </div>

        <!-- spells -->
        <div
          v-if="participant.spells[0] || participant.spells[1]"
          class="flex shrink-0 flex-col gap-0.5"
        >
          <SummonerSpellDisplay
            v-for="spell in participant.spells"
            :key="spell"
            :spell-id="spell"
            :size="16"
          />
        </div>

        <!-- items (enlarged 24px) -->
        <div class="flex shrink-0 items-center gap-0.5">
          <ItemDisplay
            :item-id="item"
            :size="24"
            v-for="(item, index) in participant.items.slice(0, 7)"
            :is-trinket="index === participant.items.length - 1"
            :key="index"
          />

          <ItemDisplay v-if="hasRoleBoundItems" :item-id="participant.roleBoundItem" :size="24" />
        </div>

        <!-- augments (enlarged 24px on wide view, compact 20px on narrower view) -->
        <div v-if="augmentSlots" class="flex shrink-0 items-center gap-0.5">
          <AugmentDisplay
            v-for="(aug, index) in participant.augments.slice(0, augmentSlots)"
            :key="index"
            :augment-id="aug"
            :size="20"
            class="@[880px]:size-6!"
          />
        </div>
      </div>

      <!-- right cluster: plain numeric columns (no progress bars) -->
      <div class="flex shrink-0 items-center gap-2 text-sm [font-variant-numeric:tabular-nums]">
        <!-- KDA -->
        <div class="w-20 text-center">
          <span
            :class="
              participant.kills === teamMaxKills && teamMaxKills > 0
                ? 'font-bold text-rose-600 dark:text-rose-400'
                : 'text-la-fg/90'
            "
          >
            {{ participant.kills }}
          </span>
          <span class="text-la-fg/40 mx-0.5">/</span>
          <span class="text-la-fg/75">{{ participant.deaths }}</span>
          <span class="text-la-fg/40 mx-0.5">/</span>
          <span
            :class="
              participant.assists === teamMaxAssists && teamMaxAssists > 0
                ? 'font-bold text-rose-600 dark:text-rose-400'
                : 'text-la-fg/90'
            "
          >
            {{ participant.assists }}
          </span>
        </div>

        <!-- Gold -->
        <div
          class="w-12 text-right"
          :class="
            participant.goldEarned === teamMaxGold && teamMaxGold > 0
              ? 'font-bold text-rose-600 dark:text-rose-400'
              : 'text-la-fg/85'
          "
        >
          {{ formatCompactNumber(participant.goldEarned) }}
        </div>

        <!-- Damage Dealt to Champions -->
        <div
          class="w-14 text-right"
          :class="
            participant.totalDamageDealtToChampions === teamMaxDamageDealt && teamMaxDamageDealt > 0
              ? 'font-bold text-rose-600 dark:text-rose-400'
              : 'text-la-fg/85'
          "
          :title="participant.totalDamageDealtToChampions.toLocaleString()"
        >
          {{ formatCompactNumber(participant.totalDamageDealtToChampions) }}
        </div>

        <!-- Damage Taken -->
        <div
          class="w-14 text-right"
          :class="
            participant.totalDamageTaken === teamMaxDamageTaken && teamMaxDamageTaken > 0
              ? 'font-bold text-sky-600 dark:text-sky-400'
              : 'text-la-fg/85'
          "
          :title="participant.totalDamageTaken.toLocaleString()"
        >
          {{ formatCompactNumber(participant.totalDamageTaken) }}
        </div>

        <!-- Score (local heuristic matching MVP / SVP) -->
        <div
          class="w-11 text-right font-semibold"
          :class="
            matchBadges[participant.puuid] === 'mvp'
              ? 'font-bold text-amber-500 dark:text-yellow-300'
              : matchBadges[participant.puuid] === 'svp'
                ? 'font-bold text-indigo-700 dark:text-sky-300'
                : 'text-la-fg/85'
          "
        >
          {{ (matchScores[participant.puuid] ?? 0).toFixed(1) }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import AugmentDisplay from '@renderer-shared/components/widgets/AugmentDisplay.vue'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import ItemDisplay from '@renderer-shared/components/widgets/ItemDisplay.vue'
import SummonerSpellDisplay from '@renderer-shared/components/widgets/SummonerSpellDisplay.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { EMPTY_PUUID } from '@shared/constants/common'
import { Robot } from '@vicons/fa'
import { useTranslation } from 'i18next-vue'
import { NIcon, NPopover, NTooltip } from 'naive-ui'
import { computed } from 'vue'

import { useMatchCard } from '../context'
import Baron from '../icons/Baron.vue'
import Dragon from '../icons/Dragon.vue'
import Inhibitor from '../icons/Inhibitor.vue'
import Tower from '../icons/Tower.vue'
import { computeAchievementBadges, computeMatchBadges, computeMatchScores } from '../utils/badges'
import { useGameResultName, useTeamName } from '../utils/text'
import AchievementIcons from './AchievementIcons.vue'
import RadarChart from './RadarChart.vue'

const resources = useAkariResourceProvider()
const { t } = useTranslation()

const tone = computed(() => {
  const k = team.value.winResult
  const borderClass = {
    win: 'dark:border-sky-300/12 border-sky-600/15',
    loss: 'dark:border-rose-300/12 border-rose-700/15',
    remake: 'border-la-line/10',
    abort: 'border-la-line/10'
  }[k]

  const headerClass = {
    win: 'dark:bg-sky-300/10 bg-sky-600/10',
    loss: 'dark:bg-rose-300/10 bg-rose-700/10',
    remake: 'bg-la-tint/10',
    abort: 'bg-la-tint/10'
  }[k]

  return { borderClass, headerClass }
})

const { teamIdentifier, augmentSlots, hasRoleBoundItems } = defineProps<{
  teamIdentifier: string
  augmentSlots: 0 | 5 | 6
  hasRoleBoundItems: boolean
}>()

const { teams, participants, puuid, hidePrivacy, premadeBadgeMap, navigateToSummonerByPuuid } =
  useMatchCard()

const team = computed(() => {
  return teams.value.teamStatMap[teamIdentifier]
})

const teamParticipants = computed(() => {
  return participants.value.filter((p) => p.teamIdentifier === teamIdentifier)
})

const teamMaxKills = computed(() => Math.max(0, ...teamParticipants.value.map((p) => p.kills)))
const teamMaxAssists = computed(() => Math.max(0, ...teamParticipants.value.map((p) => p.assists)))
const teamMaxGold = computed(() => Math.max(0, ...teamParticipants.value.map((p) => p.goldEarned)))
const teamMaxDamageDealt = computed(() =>
  Math.max(0, ...teamParticipants.value.map((p) => p.totalDamageDealtToChampions))
)
const teamMaxDamageTaken = computed(() =>
  Math.max(0, ...teamParticipants.value.map((p) => p.totalDamageTaken))
)

const matchBadges = computed(() => {
  return computeMatchBadges(participants.value, teams.value.teamStatMap)
})

const matchScores = computed(() => {
  return computeMatchScores(participants.value, teams.value.teamStatMap)
})

const achievementBadges = computed(() => {
  return computeAchievementBadges(participants.value)
})

const formatCompactNumber = (value: number) => {
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}k`
  }
  return String(Math.round(value))
}

const handleMouseDown = (event: MouseEvent) => {
  if (event.button === 1) {
    event.preventDefault()
  }
}

const handleMouseUp = (event: MouseEvent, puuid: string) => {
  if (event.button === 1) {
    navigateToSummonerByPuuid(puuid, false)
  }
}

const teamName = useTeamName()
const gameResultName = useGameResultName()
</script>
