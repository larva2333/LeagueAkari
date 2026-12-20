<template>
  <div
    class="bench-card"
    :class="{
      'bench-card-overlay': overlay,
      'bench-card-best': best,
      'bench-card-active': selected
    }"
    :style="tierCardStyle"
  >
    <BenchTooltip :text="tooltip">
      <button
        type="button"
        class="group focus-visible:outline-la-link relative flex shrink-0 cursor-pointer appearance-none rounded-sm border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-1 enabled:hover:brightness-110 disabled:cursor-not-allowed"
        :class="overlay ? 'size-12' : 'size-9'"
        :aria-label="tooltip"
        :disabled="champion.availability !== 'available'"
        @click="emit('choose', true)"
        @contextmenu.prevent="emit('preview')"
      >
        <ChampionIcon
          :champion-id="champion.championId"
          class="box-border size-full rounded-sm border border-solid"
          :class="
            champion.availability === 'available'
              ? 'border-la-line/36 group-hover:border-la-link'
              : 'border-la-line/20 brightness-75 grayscale'
          "
          :style="
            champion.availability === 'available' && tierNumber != null
              ? { borderColor: tierColors.color }
              : undefined
          "
        />
        <span v-if="best" class="best-star" aria-hidden="true">★</span>
        <span
          v-if="champion.rank"
          class="rank bg-la-text/90 text-la-card pointer-events-none absolute bottom-0 left-0 rounded-xs px-0.5 text-[9px] leading-3 font-bold tabular-nums"
          :style="
            !best && tierNumber != null
              ? { backgroundColor: tierColors.color, color: tierColors.badgeTextColor }
              : undefined
          "
          aria-hidden="true"
        >
          #{{ champion.rank }}
        </span>
        <span
          v-if="champion.availability === 'locked'"
          class="bg-la-muted text-la-text pointer-events-none absolute -right-px -bottom-px flex size-3.5 items-center justify-center rounded-sm"
          aria-hidden="true"
        >
          <NIcon :size="10"><LockClosed /></NIcon>
        </span>
      </button>
    </BenchTooltip>

    <div
      class="flex w-full cursor-pointer flex-col items-center gap-0 leading-none"
      role="button"
      tabindex="0"
      :title="t('activity.championBench.previewBuild')"
      @click="emit('preview')"
      @keydown.enter.prevent="emit('preview')"
      @keydown.space.prevent="emit('preview')"
    >
      <div class="flex h-4 w-full items-center justify-center gap-0.5 tabular-nums">
        <span
          v-if="champion.grade"
          class="rounded-xs px-1 py-px text-[10px] leading-none font-bold"
          :style="tierBadgeStyle"
        >
          {{ champion.grade }}
        </span>
        <span v-else-if="champion.rank" class="text-la-fg/65 text-[10px] font-semibold">
          #{{ champion.rank }}
        </span>
        <span v-else class="text-la-fg/40 text-[10px]">--</span>
      </div>

      <div
        class="flex h-4 w-full items-center justify-center font-bold tabular-nums"
        :class="overlay ? 'text-xs' : 'text-[11px]'"
        :style="{ color: champion.winRate != null ? getWinRateColor(champion.winRate) : undefined }"
      >
        {{ winRateText }}
      </div>
    </div>

    <button
      type="button"
      class="bench-switch-btn"
      :disabled="champion.availability !== 'available'"
      :title="tooltip"
      @click="emit('choose', true)"
    >
      {{
        champion.availability === 'available'
          ? t('activity.championBench.quickSwitch')
          : champion.availability === 'locked'
            ? '—'
            : '…'
      }}
    </button>
  </div>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import {
  useTierTheme,
  useWinRateTheme
} from '@secondary-window/components/champion-statistics/theme'
import { LockClosed } from '@vicons/ionicons5'
import { useTranslation } from 'i18next-vue'
import { NIcon } from 'naive-ui'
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
const { getWinRateColor } = useWinRateTheme()
const { getTierColors } = useTierTheme()

const tierNumber = computed(() => parseGradeTier(champion.grade))
const tierColors = computed(() => getTierColors(tierNumber.value))

const tierCardStyle = computed(() => {
  if (tierNumber.value == null) {
    return undefined
  }

  return {
    backgroundColor: `color-mix(in srgb, ${tierColors.value.color} 15%, var(--la-card-surface-90))`,
    ...(best || selected
      ? {}
      : { borderColor: `color-mix(in srgb, ${tierColors.value.color} 55%, transparent)` })
  }
})

const tierBadgeStyle = computed(() => {
  if (tierNumber.value == null) {
    return undefined
  }

  return {
    backgroundColor: tierColors.value.color,
    color: tierColors.value.badgeTextColor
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
  @apply border-la-line/14 bg-la-card/75 box-border flex w-12 shrink-0 flex-col items-center gap-0.5 rounded border border-solid px-0.5 py-1 transition-colors;
}

.bench-card-overlay {
  @apply w-15 gap-0.5 py-1;
}

.bench-card-best {
  border-color: #f5c75b;
  box-shadow: 0 0 8px #ffba2740;
}

.bench-card-active {
  border-color: var(--la-color-link);
}

.best-star,
.bench-card-best .rank {
  color: #30210c;
  background: #ffda76;
}

.best-star {
  pointer-events: none;
  position: absolute;
  top: -1px;
  right: -1px;
  font-size: 10px;
  line-height: 12px;
  padding-inline: 1px;
  border-bottom-left-radius: 4px;
}

.bench-switch-btn {
  @apply border-la-line/18 bg-la-tint/6 text-la-fg/85 hover:bg-la-link/15 hover:text-la-link hover:border-la-link/40 m-0 flex h-4 w-full cursor-pointer appearance-none items-center justify-center rounded-xs border border-solid p-0 text-[9px] leading-none font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40;
}
</style>
