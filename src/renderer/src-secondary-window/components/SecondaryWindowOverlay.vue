<template>
  <div class="flex h-full min-h-0 flex-col overflow-hidden">
    <!-- Quick champion bench strip with stats & quick-switch -->
    <div
      v-if="session?.benchEnabled"
      ref="benchStripRef"
      class="border-la-line/10 bg-la-card/55 flex shrink-0 items-end gap-1.5 border-b pr-2"
    >
      <ChampionBenchPanel
        overlay
        class="min-w-0 flex-1"
        :mayhem-stats="stats"
        :selected-preview-id="previewChampionId"
        @preview="handlePreview"
      />
      <NButton
        v-if="previewChampionId"
        class="mb-1.5 shrink-0"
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
          t(
            detailsExpanded
              ? 'secondaryWindow.hideOverlayDetails'
              : 'secondaryWindow.showOverlayDetails'
          )
        }}
      </NButton>
    </div>

    <!-- Active / previewed champion bar (shown only when collapsed; expanded view shows skins inline in ChampionTabHeader) -->
    <div
      v-if="previewChampionId && !detailsExpanded"
      ref="championBarRef"
      class="border-la-line/10 bg-la-card/70 flex shrink-0 items-center gap-2 border-b px-2.5 py-1.5"
    >
      <template v-if="showQuickSkinBar && previewChampionId === currentChampionId">
        <span class="text-la-fg/70 shrink-0 text-xs font-medium whitespace-nowrap">
          {{ t('activity.skinSelection.currentSkin') }}
        </span>
        <SkinPickerPanel compact class="min-w-0 flex-1" />
      </template>

      <div v-else class="flex shrink-0 items-center gap-2">
        <ChampionIcon
          :champion-id="previewChampionId"
          class="border-la-line/25 size-8 shrink-0 rounded-sm border border-solid"
        />
        <span class="max-w-20 truncate text-xs font-semibold">
          {{ previewChampionName || t('activity.championBench.current') }}
        </span>
        <TierBadge v-if="previewChampionTier != null" :tier="previewChampionTier" />
        <span
          v-if="previewChampionStat?.winRate != null"
          class="shrink-0 text-xs font-bold tabular-nums"
          :style="{ color: getWinRateColor(previewChampionStat.winRate) }"
        >
          {{ (previewChampionStat.winRate * 100).toFixed(1) }}%
        </span>
        <span
          v-if="previewChampionStat?.rank"
          class="text-la-fg/65 shrink-0 text-[11px] font-medium tabular-nums"
        >
          #{{ previewChampionStat.rank }}
        </span>
      </div>

      <div v-if="!session?.benchEnabled" class="ml-auto flex shrink-0 items-center gap-1.5">
        <NButton size="tiny" type="default" secondary @click="toggleDetails">
          <template #icon>
            <NIcon :size="14">
              <ChevronDown />
            </NIcon>
          </template>
          {{ t('secondaryWindow.showOverlayDetails') }}
        </NButton>
      </div>
    </div>

    <!-- Expanded build recommendations (runes, spells, items, skill order) -->
    <div
      v-if="detailsExpanded && previewChampionId"
      class="bg-la-card/30 relative flex h-0 min-h-0 flex-1 flex-col overflow-hidden"
    >
      <NButton
        v-if="!session?.benchEnabled"
        class="overlay-collapse-btn"
        size="tiny"
        type="primary"
        secondary
        @click="toggleDetails"
      >
        <template #icon>
          <NIcon :size="14">
            <ChevronUp />
          </NIcon>
        </template>
        {{ t('secondaryWindow.hideOverlayDetails') }}
      </NButton>

      <div
        v-if="mayhemEnabled && previewChampionId > 0 && activeBuildSource !== 'qq101'"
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
          compact
          class="h-0 min-h-0 flex-1"
        />
        <OpggChampionTab
          v-else-if="activeBuildSource === 'opgg' && activeOpggPageId !== null"
          :key="`opgg-${activeOpggPageId}`"
          :page-id="activeOpggPageId"
          compact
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
import { parseGradeTier } from '@secondary-window/activity/champion-bench/grade-tier'
import { useQq101MayhemStats } from '@secondary-window/activity/champion-bench/mayhem/useQq101MayhemStats'
import SkinPickerPanel from '@secondary-window/activity/skin-picker/SkinPickerPanel.vue'
import TierBadge from '@secondary-window/components/champion-statistics/TierBadge.vue'
import { useWinRateTheme } from '@secondary-window/components/champion-statistics/theme'
import { useChampionData } from '@secondary-window/context'
import OpggChampionTab from '@secondary-window/opgg/champion-tab/OpggChampionTab.vue'
import Qq101Page from '@secondary-window/qq101/Qq101Page.vue'
import { useChampionDataStore } from '@secondary-window/shards/champion-data/store'
import type { ChampionDataSourceId } from '@shared/types/champion-data'
import { ChevronDown, ChevronUp } from '@vicons/ionicons5'
import { useTranslation } from 'i18next-vue'
import { NButton, NIcon } from 'naive-ui'
import { INLINE_SKIN_PICKER_KEY } from '@secondary-window/components/champion-tab/inline-skin-picker'
import { useResizeObserver } from '@vueuse/core'
import { computed, provide, ref, watch } from 'vue'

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
const { getWinRateColor } = useWinRateTheme()

const session = computed(() => lcs.champSelect.session)
const currentChampionId = computed(() => lcs.champSelect.currentChampion || null)

const previewChampionId = ref<number | null>(currentChampionId.value)
const detailsExpanded = ref(Boolean(currentChampionId.value))
const benchStripRef = ref<HTMLElement | null>(null)
const benchStripHeight = ref(84)
const championBarRef = ref<HTMLElement | null>(null)
const championBarHeight = ref(64)

useResizeObserver(benchStripRef, (entries) => {
  const height = entries[0]?.borderBoxSize?.[0]?.blockSize ?? entries[0]?.contentRect.height
  if (height && height > 0) {
    benchStripHeight.value = Math.ceil(height)
  }
})

useResizeObserver(championBarRef, (entries) => {
  const height = entries[0]?.borderBoxSize?.[0]?.blockSize ?? entries[0]?.contentRect.height
  if (height && height > 0) {
    championBarHeight.value = Math.ceil(height)
  }
})

const showQuickSkinBar = computed(() => Boolean(lcs.isConnected && currentChampionId.value))
const inlineSkinChampionId = computed(() => (lcs.isConnected ? currentChampionId.value : null))
const overrideSkinSplashPath = ref<string | null>(null)
const inlineSkinSplashPath = computed(() => overrideSkinSplashPath.value)

watch(currentChampionId, () => {
  overrideSkinSplashPath.value = null
})

provide(INLINE_SKIN_PICKER_KEY, {
  championId: inlineSkinChampionId,
  splashPath: inlineSkinSplashPath,
  setSplashPath: (path: string | null) => {
    overrideSkinSplashPath.value = path
  }
})

const previewChampionName = computed(() =>
  previewChampionId.value ? resources.champions.name(previewChampionId.value) : ''
)

const previewChampionStat = computed(() => {
  const id = previewChampionId.value
  return id ? (stats.value[id] ?? null) : null
})

const previewChampionTier = computed(() => {
  return parseGradeTier(previewChampionStat.value?.grade)
})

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
  // Titlebar (36) + measured bench strip height (auto-expands cleanly if heroes wrap to a 2nd row)
  let height = 36
  if (session.value?.benchEnabled) {
    height += benchStripHeight.value
  }

  if (previewChampionId.value) {
    if (detailsExpanded.value) {
      height += mayhemEnabled.value && activeBuildSource.value !== 'qq101' ? 390 : 350
    } else {
      height += championBarHeight.value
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

<style scoped>
.overlay-collapse-btn {
  position: absolute;
  top: 8px;
  right: 10px;
  z-index: 10;
}
</style>
