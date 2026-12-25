<template>
  <div class="champion-header" :class="compact ? 'champion-header-compact' : ''">
    <div
      class="relative flex min-w-0 flex-1 items-center"
      :class="compact ? 'gap-2 self-center' : 'gap-3 self-start'"
    >
      <template v-if="showInlineSkinPicker">
        <span class="text-la-fg/70 shrink-0 text-xs font-medium whitespace-nowrap">
          {{ t('activity.skinSelection.currentSkin') }}
        </span>
        <SkinPickerPanel compact class="min-w-0 flex-1" />
      </template>

      <template v-else>
        <ChampionIcon
          round
          class="shrink-0 ring-2"
          :class="compact ? 'size-11' : 'size-14'"
          :champion-id="championId"
          :style="{ '--tw-ring-color': getTierColors(tier).color }"
        />
        <div class="min-w-0 shrink-0">
          <div class="flex min-w-0 items-center gap-1">
            <span
              class="min-w-0 font-bold"
              :class="compact ? 'truncate text-sm leading-5' : 'text-xl leading-7 wrap-break-word'"
              >{{ resources.champions.name(championId) }}</span
            >
            <TierBadge
              v-if="tier != null"
              :class="compact ? '' : 'relative top-0.5'"
              :tier="tier"
            />
          </div>
          <div
            v-if="position"
            class="text-la-fg/80 flex items-center gap-1"
            :class="compact ? 'mt-0.5 text-[11px]' : 'mt-1 text-[13px]'"
          >
            <PositionIcon :position="position.value" class="shrink-0 text-sm" aria-hidden="true" />
            <span>{{ position.label }}</span>
          </div>
        </div>
      </template>
    </div>
    <div
      v-if="$slots.default"
      class="champion-header-stats"
      :class="compact ? 'champion-header-stats-compact' : ''"
    >
      <slot />
    </div>
  </div>
</template>
<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import SkinPickerPanel from '@secondary-window/activity/skin-picker/SkinPickerPanel.vue'
import { useTranslation } from 'i18next-vue'
import { computed, inject } from 'vue'
import TierBadge from '../champion-statistics/TierBadge.vue'
import { useTierTheme } from '../champion-statistics/theme'
import { INLINE_SKIN_PICKER_KEY } from './inline-skin-picker'

const props = defineProps<{
  championId: number
  tier: number | null
  position: { value: string; label: string } | null
  compact?: boolean
}>()
const { t } = useTranslation()
const resources = useAkariResourceProvider()
const { getTierColors } = useTierTheme()
const inlineSkin = inject(INLINE_SKIN_PICKER_KEY, null)
const showInlineSkinPicker = computed(
  () =>
    inlineSkin != null &&
    inlineSkin.championId.value != null &&
    inlineSkin.championId.value > 0 &&
    inlineSkin.championId.value === props.championId
)
</script>
<style scoped>
@reference '@renderer-shared/assets/css/tailwind.css';
.champion-header {
  @apply border-la-line/8 relative col-span-full box-border flex min-h-28 min-w-0 justify-between gap-4 overflow-hidden border-b px-3 py-3;
}
.champion-header-compact {
  @apply min-h-0 items-center gap-2 px-2 py-1.5;
}
.champion-header-stats {
  @apply relative flex w-54 shrink-0 flex-wrap-reverse justify-end gap-x-3 gap-y-1 self-end;
}
.champion-header-stats-compact {
  @apply w-auto flex-nowrap items-center gap-x-2.5 self-center;
}
</style>
