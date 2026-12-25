<template>
  <SetupInAppScope />

  <!-- Minimized floating icon when attached to client outside ChampSelect (or manually minimized) -->
  <div
    v-if="isOverlayMinimized"
    class="bg-la-card box-border flex h-full w-full items-center justify-center overflow-hidden"
  >
    <NTooltip placement="left">
      <template #trigger>
        <button
          type="button"
          class="hover:bg-la-tint/10 text-la-fg/85 relative m-0 flex h-full w-full cursor-pointer appearance-none items-center justify-center border-0 bg-transparent p-0 transition-colors"
          :aria-label="t('secondaryWindow.expandOverlay')"
          @click="overlayMinimized = false"
          @contextmenu.prevent="windowManager.secondaryWindow.setAttachToClient(false)"
        >
          <NIcon :size="24"><AkariLogo /></NIcon>
          <span
            v-if="inChampSelect || inReadyCheck"
            class="bg-la-secondary-tab-status-dot ring-la-card absolute top-1.5 right-1.5 size-2 rounded-full ring-2"
            aria-hidden="true"
          />
        </button>
      </template>
      {{ t('secondaryWindow.expandOverlay') }}
    </NTooltip>
  </div>

  <!-- Normal / expanded floating overlay window -->
  <div
    v-else
    class="flex h-full flex-col overflow-hidden"
    :class="
      windowStore.settings.attachToClient
        ? 'min-h-0 min-w-0'
        : 'min-h-(--la-app-min-height) min-w-(--la-app-min-width)'
    "
  >
    <SecondaryWindowTitlebar
      :sources="sources"
      :active-tab="activeTab"
      :overlay-collapsed="false"
      @select="selectTab"
      @settings="openSettings"
      @toggle-collapse="overlayMinimized = true"
    />
    <div
      v-if="automation.canAutoApplyRunes && championData.game.mayhemRunesDisabled"
      class="bg-la-card text-la-fg/75 px-3 py-1.5 text-center text-xs"
      role="status"
    >
      {{ t('opgg.automation.status.mayhemRunesDisabled') }}
    </div>
    <SecondaryWindowOverlay
      v-if="showChampSelectOverlay"
      :active-source="activeSource"
      class="h-0 min-h-0 flex-1"
      @update-height="overlayContentHeight = $event"
    />
    <ReadyCheckOverlay v-else-if="showReadyCheckOverlay" />
    <RouterView v-else v-slot="{ Component, route: currentRoute }">
      <KeepAlive>
        <component
          :is="Component"
          :key="currentRoute.name ?? currentRoute.path"
          v-bind="currentRoute.name === 'sources' ? sourceViewProps : {}"
          class="h-0 min-h-0 flex-1"
        />
      </KeepAlive>
    </RouterView>
  </div>
</template>

<script setup lang="ts">
import AkariLogo from '@renderer-shared/assets/icon/AkariLogo.vue'
import { useInstance } from '@renderer-shared/shards'
import { useChampionDataAutomationStore } from '@renderer-shared/shards/champion-data-automation/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { SetupInAppScope } from '@renderer-shared/shards/setup-in-app-scope/setup-in-app-scope-component'
import { WindowManagerRenderer } from '@renderer-shared/shards/window-manager'
import { useSecondaryWindowStore } from '@renderer-shared/shards/window-manager/store'
import type { ChampionDataSourceId } from '@shared/types/champion-data'
import { useTranslation } from 'i18next-vue'
import { NIcon, NTooltip } from 'naive-ui'
import { computed, ref, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import ReadyCheckOverlay from './components/ReadyCheckOverlay.vue'
import SecondaryWindowOverlay from './components/SecondaryWindowOverlay.vue'
import SecondaryWindowTitlebar from './components/SecondaryWindowTitlebar.vue'
import { provideChampionData } from './context'
import { useLanMobileBridge } from './lan-mobile-bridge'
import { useSecondarySettingsNavigation } from './settings/navigation'
import { useChampionDataSources } from './sources/use-champion-data-sources'

const router = useRouter()
const route = useRoute()
const { t } = useTranslation()
const automation = useChampionDataAutomationStore()
const lcs = useLeagueClientStore()
const windowStore = useSecondaryWindowStore()
const windowManager = useInstance(WindowManagerRenderer)

const championData = provideChampionData()
useSecondarySettingsNavigation()

const { sources, activeSource, selectSource } = useChampionDataSources()
useLanMobileBridge(championData, activeSource, selectSource)

const overlayMinimized = ref(true)
const overlayContentHeight = ref(180)

const inChampSelect = computed(
  () => lcs.gameflow.phase === 'ChampSelect' && !lcs.champSelect.session?.isSpectating
)
const inReadyCheck = computed(() => lcs.gameflow.phase === 'ReadyCheck')

const isOverlayMinimized = computed(
  () => windowStore.settings.attachToClient && overlayMinimized.value
)

const showChampSelectOverlay = computed(
  () => windowStore.settings.attachToClient && inChampSelect.value && route.name === 'activity'
)
const showReadyCheckOverlay = computed(
  () => windowStore.settings.attachToClient && inReadyCheck.value
)

const activeTab = computed(() => {
  if (route.name === 'activity') {
    return 'activity'
  }

  return route.name === 'sources' ? activeSource.value : null
})

const sourceViewProps = computed(() => ({
  activeSource: activeSource.value,
  hasVisibleSource: sources.value.length > 0
}))

const selectTab = (tab: ChampionDataSourceId | 'activity') => {
  overlayMinimized.value = false

  if (tab === 'activity') {
    void router.push('/activity')
    return
  }

  selectSource(tab)
  void router.push('/champion-data')
}

const openSettings = () => {
  overlayMinimized.value = false
  void router.push('/settings')
}

const desiredOverlayMode = computed<'minimized' | 'expanded'>(() =>
  overlayMinimized.value ? 'minimized' : 'expanded'
)

const desiredOverlayHeight = computed(() => {
  if (overlayMinimized.value) {
    return 44
  }

  if (showChampSelectOverlay.value) {
    return overlayContentHeight.value
  }

  if (showReadyCheckOverlay.value) {
    return 112
  }

  return 440
})

// Auto-expand when entering ChampSelect or ReadyCheck and collapse back to the floating icon otherwise.
watch(
  [() => windowStore.settings.attachToClient, () => inChampSelect.value || inReadyCheck.value],
  ([attached, shouldExpand]) => {
    if (!attached) {
      return
    }

    overlayMinimized.value = !shouldExpand
    if (inChampSelect.value) {
      void router.push('/activity')
    }
  },
  { immediate: true }
)

watch(
  [() => windowStore.settings.attachToClient, desiredOverlayMode, desiredOverlayHeight],
  ([attached, mode, height]) => {
    if (!attached) {
      return
    }

    void windowManager.secondaryWindow.setOverlayLayout(mode, height)
  },
  { immediate: true }
)
</script>
