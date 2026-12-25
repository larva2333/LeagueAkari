<template>
  <div
    class="bench-card"
    :class="{
      'bench-card-overlay': overlay,
      'bench-card-best': best
    }"
  >
    <BenchTooltip :text="tooltip">
      <button
        type="button"
        class="group focus-visible:outline-la-link relative box-border flex shrink-0 cursor-pointer appearance-none overflow-hidden rounded-none border border-solid bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-1 enabled:hover:brightness-110 disabled:cursor-not-allowed"
        :class="[
          overlay ? 'aspect-square size-[50px]' : 'aspect-square size-12',
          selected
            ? 'border-la-link'
            : champion.availability === 'available'
              ? 'border-[#5f5e66] group-hover:border-[#c8aa6e]'
              : 'border-[#3d3d46] brightness-45',
          champion.availability === 'available' && tierNumber != null && tierNumber >= 4
            ? 'opacity-85 saturate-75'
            : ''
        ]"
        :aria-label="tooltip"
        :disabled="champion.availability !== 'available'"
        @click="emit('choose', true)"
        @contextmenu.prevent="emit('preview')"
      >
        <ChampionIcon :champion-id="champion.championId" class="size-full" />
        <span v-if="best" class="best-star" aria-hidden="true">★</span>
        <span
          v-if="champion.grade"
          class="absolute right-0 bottom-0 cursor-pointer px-1 py-px text-[10px] leading-tight font-bold text-white tabular-nums"
          :style="tierBadgeStyle"
          :title="t('activity.championBench.previewBuild')"
          @click.stop="emit('preview')"
        >
          {{ champion.grade }}
        </span>
      </button>
    </BenchTooltip>
  </div>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { useTierTheme } from '@secondary-window/components/champion-statistics/theme'
import { useTranslation } from 'i18next-vue'
import { computed } from 'vue'

import BenchTooltip from './BenchTooltip.vue'
import { parseGradeTier } from './grade-tier'
import type { BenchChampionOption } from './types'

const { champion, best, selected, overlay } = defineProps<{
  champion: BenchChampionOption
  best?: boolean
  selected?: boolean
  overlay?: boolean
}>()

const emit = defineEmits<{
  choose: [complete: boolean]
  preview: []
}>()

const resources = useAkariResourceProvider()
const { t } = useTranslation()
const { getTierColors } = useTierTheme()

const tierNumber = computed(() => parseGradeTier(champion.grade))
const tierColors = computed(() => getTierColors(tierNumber.value))

const tierBadgeStyle = computed(() => {
  if (tierNumber.value == null) {
    return {
      backgroundColor: '#0a1018cc',
      color: '#ffffff',
      textShadow: '0 1px 2px rgba(0, 0, 0, 0.45)'
    }
  }

  return {
    backgroundColor: tierColors.value.color,
    color: '#ffffff',
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.45)'
  }
})

const winRateText = computed(() =>
  champion.winRate != null ? `${(champion.winRate * 100).toFixed(1)}%` : '--'
)

const label = computed(() => {
  const name = resources.champions.name(champion.championId)
  if (champion.availability === 'available') {
    return best ? `${name} · ${t('activity.championBench.mayhemRecommended')}` : name
  }

  return t(`activity.championBench.${champion.availability}`, { name })
})

const tooltip = computed(() => {
  if (!champion.rank || !champion.rankMode) {
    return label.value
  }

  const source = champion.rankSource ?? 'qq101'
  const sourceName = t(`activity.championBench.mayhemSource.${source}`)
  const sourceLabel = champion.grade ? `${sourceName} ${champion.grade}` : sourceName
  const rank = t('lanMobile.miniRank', {
    source: sourceLabel,
    rank: champion.rank,
    mode: t(`opgg.filters.modes.${champion.rankMode}`)
  })

  const base = t('lanMobile.miniRankTooltip', {
    champion: label.value,
    rank
  })

  if (champion.winRate == null) {
    return base
  }

  return `${base} · ${t('activity.championBench.mayhemWinRate', { rate: winRateText.value })}`
})
</script>

<style scoped>
@reference '@renderer-shared/assets/css/tailwind.css';

.bench-card {
  @apply box-border flex w-fit shrink-0 flex-col items-center transition-colors;
}

.bench-card-overlay {
  @apply p-0;
}

.best-star {
  color: #30210c;
  background: #ffda76;
  pointer-events: none;
  position: absolute;
  top: 0;
  right: 0;
  font-size: 9px;
  line-height: 11px;
  padding-inline: 2px;
  border-bottom-left-radius: 2px;
}
</style>
