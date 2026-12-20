<template>
  <Transition name="pool" @before-leave="disableLeavingPool">
    <div
      v-if="champions.length || fillRow"
      class="bench-slots"
      :class="{ 'bench-slots-scroll': scroll }"
      role="group"
      :aria-label="t(personal ? 'activity.championBench.subset' : 'activity.championBench.bench')"
    >
      <BenchTooltip v-if="personal" :text="t('activity.championBench.subset')">
        <span
          :class="
            scroll
              ? 'text-la-link flex shrink-0 items-center self-center pr-0.5'
              : 'bench-hand-mark'
          "
          aria-hidden="true"
        >
          <NIcon :size="14"><AlbumsOutline /></NIcon>
        </span>
      </BenchTooltip>

      <BenchChampionButton
        v-for="champion in champions"
        :key="champion.championId"
        :champion="champion"
        :best="champion === best"
        :selected="selectedPreviewId === champion.championId"
        :overlay="scroll"
        @choose="emit('select', champion.championId, $event)"
        @preview="emit('preview', champion.championId)"
      />
      <span
        v-for="slot in emptySlots"
        :key="`empty-${slot}`"
        class="border-la-line/10 bg-la-tint/3 box-border h-19 w-12 shrink-0 rounded border border-solid"
        aria-hidden="true"
      />
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { AlbumsOutline } from '@vicons/ionicons5'
import { useTranslation } from 'i18next-vue'
import { NIcon } from 'naive-ui'
import { computed } from 'vue'

import BenchChampionButton from './BenchChampionButton.vue'
import BenchTooltip from './BenchTooltip.vue'
import type { BenchChampionOption } from './types'

const { champions, personal, fillRow, scroll, selectedPreviewId } = defineProps<{
  champions: readonly BenchChampionOption[]
  personal?: boolean
  fillRow?: boolean
  scroll?: boolean
  selectedPreviewId?: number | null
}>()

const emit = defineEmits<{
  select: [championId: number, complete: boolean]
  preview: [championId: number]
}>()

const { t } = useTranslation()
const minSlots = 6
const emptySlots = computed(() =>
  fillRow && !scroll ? Math.max(0, minSlots - champions.length) : 0
)

const best = computed(() => {
  const available = champions.filter((entry) => entry.availability === 'available' && entry.rank)
  return available.sort((a, b) => {
    if (a.grade && b.grade && a.rankSource === b.rankSource) {
      const byTier = a.grade.localeCompare(b.grade)
      if (byTier) {
        return byTier
      }
    }

    return a.rank! - b.rank!
  })[0]
})

const disableLeavingPool = (element: Element) => {
  element.setAttribute('inert', '')
}
</script>

<style scoped>
.bench-slots {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.25rem;
}

.bench-slots-scroll {
  flex-wrap: nowrap;
  gap: 0.375rem;
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: 2px;
}

.bench-hand-mark {
  position: absolute;
  left: -0.75rem;
  top: 1.5rem;
  translate: -50% -50%;
  display: flex;
  padding-block: 2px;
  color: var(--la-color-link);
  background: var(--la-card-muted-surface);
}

.pool-enter-active,
.pool-leave-active {
  transition: opacity 200ms ease-out;
}

.pool-enter-from,
.pool-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .pool-enter-active,
  .pool-leave-active {
    transition: none;
  }
}
</style>
