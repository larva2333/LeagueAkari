<template>
  <Transition name="pool" @before-leave="disableLeavingPool">
    <div
      v-if="champions.length || fillRow"
      class="bench-slots"
      :class="{ 'bench-slots-scroll': scroll }"
      role="group"
      :aria-label="t(personal ? 'activity.championBench.subset' : 'activity.championBench.bench')"
    >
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
        class="border-la-line/10 bg-la-tint/3 box-border h-13 w-12 shrink-0 rounded border border-solid"
        aria-hidden="true"
      />
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import { computed } from 'vue'

import BenchChampionButton from './BenchChampionButton.vue'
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
