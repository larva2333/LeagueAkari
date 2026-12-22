<template>
  <RecommendationRow :rank="rank" layout="skills">
    <div class="flex flex-nowrap items-center gap-1">
      <template v-for="(skill, index) in priority" :key="`${skill}-${index}`">
        <span v-if="index > 0" class="text-la-fg/45 shrink-0 text-xs font-bold" aria-hidden="true">
          ›
        </span>

        <NTooltip v-if="abilityInfo(skill)" :keep-alive-on-hover="false">
          <template #trigger>
            <span class="relative block size-7.5 shrink-0 overflow-visible">
              <LcuImage
                :src="abilityInfo(skill)!.iconPath"
                :alt="abilityInfo(skill)!.name"
                class="border-la-line/20 block size-7.5 rounded-sm border border-solid object-cover"
              />
              <span
                class="absolute -right-0.5 -bottom-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-xs bg-[#1c2530] px-0.5 text-[10px] leading-none font-bold shadow-xs"
                :class="skillBadgeColors[skill[0]] ?? 'text-white'"
              >
                {{ skill }}
              </span>
            </span>
          </template>
          {{ abilityInfo(skill)!.name }}
        </NTooltip>

        <span
          v-else
          class="box-border flex h-6 min-w-6 shrink-0 items-center justify-center rounded-sm px-1 text-xs font-bold"
          :class="skillColors[skill[0]] ?? 'bg-la-muted text-la-fg'"
        >
          {{ skill }}
        </span>
      </template>
    </div>

    <template #metrics><slot name="metrics" /></template>
  </RecommendationRow>
</template>

<script setup lang="ts">
import LcuImage from '@renderer-shared/components/LcuImage.vue'
import { NTooltip } from 'naive-ui'

import RecommendationRow from './RecommendationRow.vue'
import { useChampionAbilityIcons } from './use-champion-ability-icons'

const props = defineProps<{
  rank: number | null
  priority: string[]
  order?: string[]
  championId?: number
}>()

const { abilities } = useChampionAbilityIcons(() => props.championId)

const abilityInfo = (skill: string) => {
  const key = skill[0]?.toUpperCase()
  if (key === 'Q' || key === 'W' || key === 'E' || key === 'R') {
    return abilities.value[key] ?? null
  }
  return null
}

const skillBadgeColors: Record<string, string> = {
  Q: 'text-[#01a8fb]',
  W: 'text-[#00d7b0]',
  E: 'text-[#ff8200]',
  R: 'text-[#b69cff]'
}

const skillColors: Record<string, string> = {
  Q: 'bg-la-muted text-[#0178c4] dark:text-[#01a8fb]',
  W: 'bg-la-muted text-[#00a085] dark:text-[#00d7b0]',
  E: 'bg-la-muted text-[#cc6600] dark:text-[#ff8200]',
  R: 'bg-[#5f32e6] text-white'
}
</script>
