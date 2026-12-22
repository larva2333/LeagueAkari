<template>
  <SettingsSection
    v-if="items.length"
    :section-id="sectionId"
    :title="title"
    :class="{ 'col-span-full': fullWidth }"
  >
    <template #headerSuffix>
      <div class="flex items-center gap-2">
        <ImportItemSetButton :action="importItemSet" :disabled="isLoading || isDataStale" />
        <ExpandButton v-if="items.length > visibleCount" v-model:expanded="expanded" />
      </div>
    </template>

    <div
      v-if="fullWidth"
      class="grid grid-cols-2 gap-1.5 p-2 @[520px]:grid-cols-3 @[680px]:grid-cols-4"
    >
      <div
        v-for="(item, index) in items.slice(0, expanded ? Infinity : visibleCount)"
        :key="item.recommendationId"
        class="border-la-line/12 bg-la-card/45 flex min-w-0 items-center gap-1.5 rounded-md border border-solid px-2 py-1.5"
      >
        <RecommendationRank :rank="index + 1" class="w-4.5 shrink-0" />
        <ItemBuildDisplay :item-ids="item.itemIds" class="shrink-0" />
        <div class="ml-auto flex min-w-0 flex-col items-end text-right leading-tight tabular-nums">
          <span class="text-xs font-semibold" :style="{ color: getWinRateColor(item.winRate) }">
            {{ formatWinRate(item.winRate) }}
          </span>
          <span class="text-la-fg/55 truncate text-[10px]">
            {{ (item.pickRate * 100).toFixed(1) }}% ·
            {{ t('opgg.champion.times', { times: item.play.toLocaleString() }) }}
          </span>
        </div>
      </div>
    </div>

    <div v-else class="grid gap-x-3 p-3" :class="columns === 2 ? 'grid-cols-2' : 'grid-cols-1'">
      <RecommendationRow
        v-for="(item, index) in items.slice(0, expanded ? Infinity : visibleCount)"
        :key="item.recommendationId"
        :rank="index + 1"
      >
        <ItemBuildDisplay :item-ids="item.itemIds" />

        <template #metrics>
          <RecommendationStats :record="item" />
        </template>
      </RecommendationRow>
    </div>
  </SettingsSection>
</template>

<script setup lang="ts">
import ExpandButton from '@secondary-window/components/champion-statistics/ExpandButton.vue'
import ImportItemSetButton from '@secondary-window/components/champion-statistics/ImportItemSetButton.vue'
import ItemBuildDisplay from '@secondary-window/components/champion-statistics/ItemBuildDisplay.vue'
import RecommendationRank from '@secondary-window/components/champion-statistics/RecommendationRank.vue'
import RecommendationRow from '@secondary-window/components/champion-statistics/RecommendationRow.vue'
import { useWinRateTheme } from '@secondary-window/components/champion-statistics/theme'
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import type { OpggItemBuild, OpggRecommendation } from '@shared/types/champion-data/opgg'
import { useTranslation } from 'i18next-vue'
import { ref } from 'vue'

import RecommendationStats from '../RecommendationStats.vue'
import { useOpggPage } from '../../context'

defineProps<{
  sectionId: string
  title: string
  items: OpggRecommendation<OpggItemBuild>[]
  columns: 1 | 2 | 3 | 4
  fullWidth?: boolean
  visibleCount: number
}>()

const { t } = useTranslation()
const { getWinRateColor, formatWinRate } = useWinRateTheme()
const expanded = ref(false)
const { importItemSet, isLoading, isDataStale } = useOpggPage()
</script>
