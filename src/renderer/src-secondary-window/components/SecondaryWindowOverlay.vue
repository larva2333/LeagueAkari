<template>
  <div class="flex h-full min-h-0 flex-col overflow-hidden">
    <!-- Quick champion bench strip with stats & quick-switch -->
    <div v-if="session?.benchEnabled" class="border-la-line/10 bg-la-card/55 shrink-0 border-b">
      <ChampionBenchPanel
        overlay
        :mayhem-stats="stats"
        :selected-preview-id="previewChampionId"
        @preview="handlePreview"
      />
    </div>

    <!-- Active / previewed champion bar (hidden until a champion is selected or previewed) -->
    <div
      v-if="previewChampionId"
      class="border-la-line/10 bg-la-card/70 flex shrink-0 items-center justify-between gap-2 border-b px-2.5 py-1.5"
    >
      <div class="flex min-w-0 items-center gap-2">
        <ChampionIcon
          :champion-id="previewChampionId"
          class="border-la-line/25 size-7 shrink-0 rounded-sm border border-solid"
        />
        <div class="flex min-w-0 flex-col leading-tight">
          <span class="truncate text-xs font-semibold">
            {{ previewChampionName || t('activity.championBench.current') }}
          </span>
          <span class="text-la-fg/55 truncate text-[10px]">
            {{ t('secondaryWindow.overlayDetails') }}
            <template v-if="activeBuildSource">
              · {{ t(`opgg.filters.sources.${activeBuildSource}`) }}
            </template>
          </span>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <NButton
          size="tiny"
          :type="detailsExpanded ? 'primary' : 'default'"
          secondary
          @click="toggleDetails"
        >
          <template #icon>
            <NIcon :size="14">
              <ChevronUp v-if="detailsExpanded" />
              <ChevronDown v-else />
            </NIcon>
          </template>
          {{
            detailsExpanded
              ? t('secondaryWindow.hideOverlayDetails')
              : t('secondaryWindow.showOverlayDetails')
          }}
        </NButton>
      </div>
    </div>

    <!-- Expanded build recommendations (runes, spells, items, skill order) -->
    <div
      v-if="detailsExpanded && previewChampionId"
      class="bg-la-card/30 flex h-0 min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div
        v-if="mayhemEnabled && previewChampionId > 0"
        class="border-la-line/10 shrink-0 border-b px-2.5 py-1.5"
      >
        <MayhemRecommendations
          :champion-id="previewChampionId"
          :band="selectedBand === 'all' ? null : selectedBand"
          :max-augments="5"
        />
      </div>

      <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
        <Qq101Page
          v-if="activeBuildSource === 'qq101' && activeQq101PageId"
          :key="`qq101-${activeQq101PageId}`"
          :page-id="activeQq101PageId"
          class="h-0 min-h-0 flex-1"
        />
        <OpggChampionTab
          v-else-if="activeBuildSource === 'opgg' && activeOpggPageId !== null"
          :key="`opgg-${activeOpggPageId}`"
          :page-id="activeOpggPageId"
          class="h-0 min-h-0 flex-1"
        />
        <div v-else class="text-la-fg/55 flex flex-1 items-center justify-center p-4 text-xs">
          {{ t('opgg.automation.status.loading') }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import ChampionBenchPanel from '@secondary-window/activity/champion-bench/ChampionBenchPanel.vue'
import MayhemRecommendations from '@secondary-window/activity/champion-bench/mayhem/MayhemRecommendations.vue'
import { useQq101MayhemStats } from '@secondary-window/activity/champion-bench/mayhem/useQq101MayhemStats'
import { useChampionData } from '@secondary-window/context'
import OpggChampionTab from '@secondary-window/opgg/champion-tab/OpggChampionTab.vue'
import Qq101Page from '@secondary-window/qq101/Qq101Page.vue'
import { useChampionDataStore } from '@secondary-window/shards/champion-data/store'
import type { ChampionDataSourceId } from '@shared/types/champion-data'
import { ChevronDown, ChevronUp } from '@vicons/ionicons5'
import { useTranslation } from 'i18next-vue'
import { NButton, NIcon } from 'naive-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  activeSource: ChampionDataSourceId | null
}>()

const emit = defineEmits<{
  'update-height': [height: number]
}>()

const { t } = useTranslation()
const resources = useAkariResourceProvider()
const lcs = useLeagueClientStore()
const championData = useChampionData()
const championDataStore = useChampionDataStore()
const { stats, enabled: mayhemEnabled, selectedBand } = useQq101MayhemStats()

const session = computed(() => lcs.champSelect.session)
const currentChampionId = computed(() => lcs.champSelect.currentChampion || null)

const previewChampionId = ref<number | null>(currentChampionId.value)
const detailsExpanded = ref(Boolean(currentChampionId.value))

const previewChampionName = computed(() =>
  previewChampionId.value ? resources.champions.name(previewChampionId.value) : ''
)

const activeBuildSource = computed<ChampionDataSourceId | null>(() => {
  if (props.activeSource && championDataStore.sourceStates[props.activeSource].canRequest) {
    return props.activeSource
  }

  if (championDataStore.sourceStates.qq101.canRequest) {
    return 'qq101'
  }

  if (championDataStore.sourceStates.opgg.canRequest) {
    return 'opgg'
  }

  return null
})

const activeQq101PageId = computed(() => {
  const id = previewChampionId.value
  if (!id) {
    return null
  }

  const pages = championData.qq101.state.pages.items
  const exact =
    pages.find((page) => page.currentGame && page.view?.championId === id) ??
    pages.find((page) => page.view?.championId === id)

  return exact?.id ?? null
})

const activeOpggPageId = computed(() => {
  const id = previewChampionId.value
  if (!id) {
    return null
  }

  const snapshot = championData.opgg.state.snapshot
  const matched = snapshot.openedPages.find((pageId) => {
    const page = snapshot.pages[pageId]
    return page?.query.championId === id
  })

  return matched ?? null
})

const ensureChampionDetailsLoaded = (championId: number) => {
  if (activeBuildSource.value === 'qq101' && !activeQq101PageId.value) {
    void championData.qq101.controller.selectChampion(championId)
  } else if (activeBuildSource.value === 'opgg' && activeOpggPageId.value === null) {
    void championData.opgg.controller.open(championId)
  }
}

const handlePreview = (championId: number) => {
  if (!championId || championId <= 0) {
    return
  }

  previewChampionId.value = championId
  detailsExpanded.value = true
  ensureChampionDetailsLoaded(championId)
}

const toggleDetails = () => {
  const next = !detailsExpanded.value
  detailsExpanded.value = next

  if (next && previewChampionId.value) {
    ensureChampionDetailsLoaded(previewChampionId.value)
  }
}

watch([activeBuildSource, previewChampionId, detailsExpanded], ([source, id, expanded]) => {
  if (source && id && id > 0 && expanded) {
    ensureChampionDetailsLoaded(id)
  }
})

watch(
  currentChampionId,
  (id) => {
    if (id && id > 0) {
      previewChampionId.value = id
      detailsExpanded.value = true
      ensureChampionDetailsLoaded(id)
    } else {
      previewChampionId.value = null
      detailsExpanded.value = false
    }
  },
  { immediate: true }
)

const preferredHeight = computed(() => {
  // Titlebar (36) + bench strip (~130 with 48px avatars & larger win rate)
  let height = 36
  if (session.value?.benchEnabled) {
    height += 130
  }

  if (previewChampionId.value) {
    height += 44
    if (detailsExpanded.value) {
      height += mayhemEnabled.value ? 390 : 350
    }
  }

  return height
})

watch(
  preferredHeight,
  (height) => {
    emit('update-height', height)
  },
  { immediate: true }
)
</script>
