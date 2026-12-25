<template>
  <component :is="overlay ? 'div' : SettingsSection" :class="overlay ? 'w-full' : ''">
    <div :class="overlay ? 'px-2 py-1.5' : 'mx-auto box-border max-w-125 px-3 py-2'">
      <div class="bench-strip" :class="{ 'bench-strip-overlay': overlay }">
        <NSpin :show="selecting" :delay="200" :size="16" :aria-busy="selecting">
          <div
            class="bench-current-card"
            :class="{
              'bench-current-card-overlay': overlay
            }"
          >
            <BenchTooltip :text="currentChampionTooltip">
              <button
                type="button"
                class="relative m-0 box-border flex shrink-0 cursor-pointer appearance-none overflow-hidden rounded-none border border-solid bg-transparent p-0 disabled:cursor-default"
                :class="[
                  overlay ? 'aspect-square size-[50px]' : 'aspect-square size-12',
                  currentChampionId &&
                  (selectedPreviewId === currentChampionId || selectedPreviewId == null)
                    ? 'border-la-link'
                    : currentChampionId
                      ? 'border-[#5f5e66] hover:border-[#c8aa6e]'
                      : 'border-[#3d3d46]',
                  currentChampionId && currentTierNumber != null && currentTierNumber >= 4
                    ? 'opacity-85 saturate-75'
                    : ''
                ]"
                :disabled="!currentChampionId"
                :aria-label="currentChampionTooltip ?? t('activity.championBench.current')"
                @click="currentChampionId && emit('preview', currentChampionId)"
              >
                <ChampionIcon :champion-id="currentChampionId ?? -1" class="size-full" role="img" />
                <span
                  v-if="currentChampionGrade"
                  class="pointer-events-none absolute right-0 bottom-0 px-1 py-px text-[10px] leading-tight font-bold text-white tabular-nums"
                  :style="currentTierBadgeStyle"
                >
                  {{ currentChampionGrade }}
                </span>
              </button>
            </BenchTooltip>
          </div>
        </NSpin>

        <div class="bench-divider" aria-hidden="true" />

        <div
          class="flex min-w-0 flex-1"
          :class="
            overlay
              ? 'flex-row flex-wrap items-start gap-2'
              : subset.length && champions.length
                ? 'flex-col gap-y-2'
                : 'flex-col gap-y-0'
          "
        >
          <BenchChampionPool
            personal
            :champions="subset"
            :scroll="overlay"
            :selected-preview-id="selectedPreviewId"
            @select="(id, complete) => emit('select', id, complete)"
            @preview="(id) => emit('preview', id)"
          />
          <BenchChampionPool
            :champions="champions"
            :scroll="overlay"
            :fill-row="!overlay && (champions.length > 0 || subset.length === 0)"
            :selected-preview-id="selectedPreviewId"
            @select="(id, complete) => emit('select', id, complete)"
            @preview="(id) => emit('preview', id)"
          />
        </div>
      </div>
    </div>
  </component>
</template>

<script setup lang="ts">
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { useTierTheme } from '@secondary-window/components/champion-statistics/theme'
import type { OpggChampionDataMode } from '@shared/types/opgg'
import { useTranslation } from 'i18next-vue'
import { NSpin } from 'naive-ui'
import { computed } from 'vue'

import BenchChampionPool from './BenchChampionPool.vue'
import BenchTooltip from './BenchTooltip.vue'
import { parseGradeTier } from './grade-tier'
import type { BenchChampionOption, ChampionRankSource } from './types'

const {
  currentChampionId,
  currentChampionRank,
  currentChampionGrade,
  currentChampionSource,
  currentChampionWinRate,
  rankMode,
  overlay,
  selectedPreviewId
} = defineProps<{
  currentChampionId: number | null
  currentChampionRank?: number
  currentChampionGrade?: string
  currentChampionSource?: ChampionRankSource
  currentChampionWinRate?: number | null
  rankMode?: OpggChampionDataMode | null
  champions: readonly BenchChampionOption[]
  subset: readonly BenchChampionOption[]
  selecting?: boolean
  overlay?: boolean
  selectedPreviewId?: number | null
}>()

const emit = defineEmits<{
  select: [championId: number, complete: boolean]
  preview: [championId: number]
}>()

const { t } = useTranslation()
const resources = useAkariResourceProvider()
const { getTierColors } = useTierTheme()

const currentTierNumber = computed(() => parseGradeTier(currentChampionGrade))
const currentTierColors = computed(() => getTierColors(currentTierNumber.value))

const currentTierBadgeStyle = computed(() => {
  if (currentTierNumber.value == null) {
    return {
      backgroundColor: '#0a1018cc',
      color: '#ffffff',
      textShadow: '0 1px 2px rgba(0, 0, 0, 0.45)'
    }
  }

  return {
    backgroundColor: currentTierColors.value.color,
    color: '#ffffff',
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.45)'
  }
})

const currentWinRateText = computed(() =>
  currentChampionWinRate != null ? `${(currentChampionWinRate * 100).toFixed(1)}%` : '--'
)

const currentChampionName = computed(() =>
  currentChampionId ? resources.champions.name(currentChampionId) : undefined
)

const currentRankLabel = computed(() => {
  if (!currentChampionRank || !rankMode) {
    return undefined
  }

  const source = currentChampionSource
    ? t(`activity.championBench.mayhemSource.${currentChampionSource}`)
    : t('activity.championBench.mayhemSource.qq101')
  const sourceLabel = currentChampionGrade ? `${source} ${currentChampionGrade}` : source

  return t('lanMobile.miniRank', {
    source: sourceLabel,
    rank: currentChampionRank,
    mode: t(`opgg.filters.modes.${rankMode}`)
  })
})

const currentChampionTooltip = computed(() => {
  if (!currentChampionName.value) {
    return undefined
  }

  if (!currentRankLabel.value) {
    return currentChampionName.value
  }

  const base = t('lanMobile.miniRankTooltip', {
    champion: currentChampionName.value,
    rank: currentRankLabel.value
  })

  if (currentChampionWinRate == null) {
    return base
  }

  return `${base} · ${t('activity.championBench.mayhemWinRate', { rate: currentWinRateText.value })}`
})
</script>

<style scoped>
@reference '@renderer-shared/assets/css/tailwind.css';

.bench-strip {
  display: grid;
  grid-template-columns: auto 1rem minmax(0, 1fr);
  align-items: start;
}

.bench-strip-overlay {
  align-items: center;
}

.bench-current-card {
  @apply box-border flex w-fit shrink-0 flex-col items-center transition-colors;
}

.bench-current-card-overlay {
  @apply p-0;
}

.bench-divider {
  place-self: stretch center;
  width: 1px;
  background: rgb(var(--la-card-border-rgb) / 20%);
}
</style>
