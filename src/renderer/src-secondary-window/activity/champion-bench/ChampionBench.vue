<template>
  <component :is="overlay ? 'div' : SettingsSection" :class="overlay ? 'w-full' : ''">
    <div :class="overlay ? 'px-2 py-1.5' : 'mx-auto box-border max-w-125 px-3 py-2'">
      <div class="bench-strip" :class="{ 'bench-strip-overlay': overlay }">
        <NSpin :show="selecting" :delay="200" :size="16" :aria-busy="selecting">
          <div
            class="bench-current-card"
            :class="{
              'bench-current-card-overlay': overlay,
              'border-la-link!':
                currentChampionId &&
                (selectedPreviewId === currentChampionId || selectedPreviewId == null)
            }"
            :style="currentTierCardStyle"
          >
            <BenchTooltip :text="currentChampionTooltip">
              <button
                type="button"
                class="relative m-0 shrink-0 cursor-pointer appearance-none border-0 bg-transparent p-0 disabled:cursor-default"
                :class="overlay ? 'size-12' : 'size-9'"
                :disabled="!currentChampionId"
                :aria-label="currentChampionTooltip ?? t('activity.championBench.current')"
                @click="currentChampionId && emit('preview', currentChampionId)"
              >
                <ChampionIcon
                  :champion-id="currentChampionId ?? -1"
                  class="box-border size-full rounded-sm border border-solid"
                  :class="currentChampionId ? 'border-la-link' : 'border-la-line/20'"
                  :style="
                    currentChampionId && currentTierNumber != null
                      ? { borderColor: currentTierColors.color }
                      : undefined
                  "
                  role="img"
                />
                <span
                  v-if="currentChampionRank"
                  class="bg-la-text/90 text-la-card pointer-events-none absolute right-0 bottom-0 rounded-xs px-0.5 text-[9px] leading-3 font-bold tabular-nums"
                  :style="
                    currentTierNumber != null
                      ? {
                          backgroundColor: currentTierColors.color,
                          color: currentTierColors.badgeTextColor
                        }
                      : undefined
                  "
                  aria-hidden="true"
                >
                  #{{ currentChampionRank }}
                </span>
              </button>
            </BenchTooltip>

            <div class="flex h-4 items-center justify-center tabular-nums">
              <span
                v-if="currentChampionGrade"
                class="rounded-xs px-1 py-px text-[10px] leading-none font-bold"
                :style="currentTierBadgeStyle"
              >
                {{ currentChampionGrade }}
              </span>
              <span v-else class="text-la-fg/45 text-[10px]">--</span>
            </div>

            <div
              class="flex h-4 items-center justify-center font-bold tabular-nums"
              :class="overlay ? 'text-xs' : 'text-[11px]'"
              :style="{
                color:
                  currentChampionWinRate != null
                    ? getWinRateColor(currentChampionWinRate)
                    : undefined
              }"
            >
              {{ currentWinRateText }}
            </div>

            <button
              type="button"
              class="bench-current-tag"
              :disabled="!currentChampionId"
              @click="currentChampionId && emit('preview', currentChampionId)"
            >
              {{ t('activity.championBench.currentBadge') }}
            </button>
          </div>
        </NSpin>

        <div class="bench-divider" aria-hidden="true" />

        <div
          class="flex min-w-0 flex-1"
          :class="
            overlay
              ? 'flex-row items-start gap-2 overflow-x-auto pb-0.5'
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
import {
  useTierTheme,
  useWinRateTheme
} from '@secondary-window/components/champion-statistics/theme'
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
const { getWinRateColor } = useWinRateTheme()
const { getTierColors } = useTierTheme()

const currentTierNumber = computed(() => parseGradeTier(currentChampionGrade))
const currentTierColors = computed(() => getTierColors(currentTierNumber.value))

const currentTierCardStyle = computed(() => {
  if (!currentChampionId || currentTierNumber.value == null) {
    return undefined
  }

  return {
    backgroundColor: `color-mix(in srgb, ${currentTierColors.value.color} 15%, var(--la-card-surface-90))`
  }
})

const currentTierBadgeStyle = computed(() => {
  if (currentTierNumber.value == null) {
    return undefined
  }

  return {
    backgroundColor: currentTierColors.value.color,
    color: currentTierColors.value.badgeTextColor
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
  @apply border-la-line/20 bg-la-card/85 box-border flex w-12 shrink-0 flex-col items-center gap-0.5 rounded border border-solid px-0.5 py-1 transition-colors;
}

.bench-current-card-overlay {
  @apply w-15 gap-0.5 py-1;
}

.bench-current-tag {
  @apply border-la-link/30 bg-la-link/12 text-la-link m-0 flex h-4 w-full cursor-pointer appearance-none items-center justify-center rounded-xs border border-solid p-0 text-[9px] leading-none font-semibold disabled:cursor-default disabled:opacity-45;
}

.bench-divider {
  place-self: stretch center;
  width: 1px;
  background: rgb(var(--la-card-border-rgb) / 20%);
}
</style>
