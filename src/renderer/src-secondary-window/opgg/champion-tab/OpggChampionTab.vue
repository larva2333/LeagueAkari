<template>
  <OpggChampionDetails class="h-full" :compact="props.compact" />
</template>

<script setup lang="ts">
import OpggChampionDetails from './OpggChampionDetails.vue'
import { provideOpggPage } from '../context'

const props = defineProps<{ pageId: number; compact?: boolean }>()

provideOpggPage(() => props.pageId)
</script>
