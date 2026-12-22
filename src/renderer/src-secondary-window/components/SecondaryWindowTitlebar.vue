<template>
  <div
    class="border-la-line/8 box-border flex h-(--la-titlebar-height) shrink-0 items-stretch border-b"
    :class="{ '[-webkit-app-region:drag]': !windowStore.settings.attachToClient }"
  >
    <div
      v-if="appCommon.isMacOS"
      class="w-(--la-mac-titlebar-safe-left) shrink-0 [-webkit-app-region:no-drag]"
    />
    <div class="flex min-w-0 flex-1 items-center gap-1 px-2">
      <NTooltip v-for="tab in tabs" :key="tab.id" placement="bottom" :disabled="tab.enabled">
        <template #trigger>
          <span
            class="flex h-7 shrink-0 [-webkit-app-region:no-drag]"
            :class="{ 'cursor-not-allowed': !tab.enabled }"
          >
            <button
              type="button"
              :aria-pressed="tab.id === activeTab"
              :disabled="!tab.enabled"
              class="group relative m-0 flex h-full w-20 cursor-pointer appearance-none items-center justify-center rounded-md border-0 bg-transparent px-1.5 py-0 font-[inherit] text-xs leading-normal transition-colors focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-35"
              :class="
                tab.id === activeTab
                  ? 'text-la-secondary-titlebar-active-tab'
                  : 'text-la-fg/55 enabled:hover:bg-la-tint/8 enabled:hover:text-la-fg/85 dark:enabled:hover:text-la-fg/90'
              "
              @click="$emit('select', tab.id)"
            >
              <HorizontalExpand
                v-if="tab.id === 'activity'"
                :show="lcs.gameflow.phase === 'ChampSelect'"
              >
                <span class="flex pr-1">
                  <span
                    role="img"
                    :aria-label="t('activity.champSelect.operations.title')"
                    class="bg-la-secondary-tab-status-dot size-1.5 shrink-0 rounded-full"
                  />
                </span>
              </HorizontalExpand>
              <NIcon v-if="tab.id === 'activity'" :size="15" class="shrink-0"><Pulse /></NIcon>
              <OpggIcon v-else-if="tab.id === 'opgg'" class="size-4 shrink-0" />
              <span
                v-else
                class="box-border flex size-4 shrink-0 items-center justify-center rounded-sm border border-current text-[7px] leading-none font-bold"
              >
                101
              </span>
              <MarqueeText class="ml-1.5 underline-offset-4 group-focus-visible:underline">{{
                tab.label
              }}</MarqueeText>
              <span
                v-if="tab.id === activeTab"
                class="absolute right-2 -bottom-1 left-2 h-0.5 rounded-full bg-current"
              />
            </button>
          </span>
        </template>
        {{ t('opgg.sources.disabled') }}
      </NTooltip>
    </div>

    <div
      class="flex h-full shrink-0 items-center justify-end gap-1 px-2 transition-all duration-300 ease-in-out [-webkit-app-region:no-drag]"
      :class="{ 'brightness-80': windowStore.focus === 'blurred' }"
      @mousedown.left.prevent
    >
      <NTooltip v-if="windowStore.settings.attachToClient" placement="bottom">
        <template #trigger>
          <NButton
            size="tiny"
            quaternary
            :aria-pressed="overlayCollapsed"
            :aria-label="overlayCollapseLabel"
            class="h-7! w-7! shrink-0 rounded-md! p-0!"
            @click="$emit('toggle-collapse')"
          >
            <template #icon>
              <SecondaryTitlebarIcon :name="overlayCollapsed ? 'expand' : 'collapse'" :size="16" />
            </template>
          </NButton>
        </template>
        {{ overlayCollapseLabel }}
      </NTooltip>
      <NTooltip v-if="appCommon.isWindows" placement="bottom">
        <template #trigger>
          <NButton
            size="tiny"
            quaternary
            :type="windowStore.settings.attachToClient ? 'primary' : 'default'"
            :aria-pressed="windowStore.settings.attachToClient"
            :aria-label="attachLabel"
            class="h-7! w-7! shrink-0 rounded-md! p-0!"
            @click="
              windowManager.secondaryWindow.setAttachToClient(!windowStore.settings.attachToClient)
            "
          >
            <template #icon>
              <SecondaryTitlebarIcon
                :name="windowStore.settings.attachToClient ? 'detach' : 'attach'"
                :size="16"
              />
            </template>
          </NButton>
        </template>
        {{ attachLabel }}
      </NTooltip>
      <NPopover trigger="click" placement="bottom-end" :show-arrow="false">
        <template #trigger>
          <NTooltip placement="bottom">
            <template #trigger>
              <NButton
                size="tiny"
                quaternary
                :aria-label="t('lanMobile.title')"
                class="h-7! w-7! shrink-0 rounded-md! p-0!"
              >
                <template #icon>
                  <SecondaryTitlebarIcon name="mobile" :size="16" />
                </template>
              </NButton>
            </template>
            {{ t('lanMobile.title') }}
          </NTooltip>
        </template>
        <LanMobilePanel />
      </NPopover>
      <NTooltip v-if="!windowStore.settings.attachToClient" placement="bottom">
        <template #trigger>
          <NButton
            size="tiny"
            quaternary
            :type="windowStore.settings.pinned ? 'primary' : 'default'"
            :aria-pressed="windowStore.settings.pinned"
            :aria-label="pinLabel"
            class="h-7! w-7! shrink-0 rounded-md! p-0!"
            @click="windowManager.secondaryWindow.setPinned(!windowStore.settings.pinned)"
          >
            <template #icon>
              <SecondaryTitlebarIcon
                :name="windowStore.settings.pinned ? 'pinned' : 'pin'"
                :size="16"
              />
            </template>
          </NButton>
        </template>
        {{ pinLabel }}
      </NTooltip>
      <NTooltip placement="bottom">
        <template #trigger>
          <NButton
            size="tiny"
            quaternary
            :aria-label="t('secondaryWindow.settings')"
            class="h-7! w-7! shrink-0 rounded-md! p-0!"
            @click="$emit('settings')"
          >
            <template #icon>
              <SecondaryTitlebarIcon name="settings" :size="16" />
            </template>
          </NButton>
        </template>
        {{ t('secondaryWindow.settings') }}
      </NTooltip>
      <span
        v-if="!appCommon.isMacOS"
        class="bg-la-line/15 mx-0.5 h-3.5 w-px shrink-0"
        aria-hidden="true"
      />
      <NTooltip
        v-if="!appCommon.isMacOS && !windowStore.settings.attachToClient"
        placement="bottom"
      >
        <template #trigger>
          <NButton
            size="tiny"
            quaternary
            tabindex="-1"
            :aria-label="t('secondaryWindow.minimize')"
            class="h-7! w-7! shrink-0 rounded-md! p-0!"
            @click="windowManager.secondaryWindow.minimize()"
          >
            <template #icon>
              <SecondaryTitlebarIcon name="minimize" :size="16" />
            </template>
          </NButton>
        </template>
        {{ t('secondaryWindow.minimize') }}
      </NTooltip>
      <NTooltip v-if="!appCommon.isMacOS" placement="bottom">
        <template #trigger>
          <NButton
            size="tiny"
            quaternary
            tabindex="-1"
            :aria-label="t('secondaryWindow.close')"
            class="h-7! w-7! shrink-0 rounded-md! p-0! hover:bg-red-600! hover:text-white! dark:hover:bg-red-500!"
            @click="windowManager.secondaryWindow.hide()"
          >
            <template #icon>
              <SecondaryTitlebarIcon name="close" :size="16" />
            </template>
          </NButton>
        </template>
        {{ t('secondaryWindow.close') }}
      </NTooltip>
    </div>
  </div>
</template>

<script setup lang="ts">
import OpggIcon from '@renderer-shared/assets/icon/OpggIcon.vue'
import HorizontalExpand from '@renderer-shared/components/HorizontalExpand.vue'
import LanMobilePanel from '@renderer-shared/components/lan-mobile/LanMobilePanel.vue'
import MarqueeText from '@renderer-shared/components/MarqueeText.vue'
import { useInstance } from '@renderer-shared/shards'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { WindowManagerRenderer } from '@renderer-shared/shards/window-manager'
import { useSecondaryWindowStore } from '@renderer-shared/shards/window-manager/store'
import type { ChampionDataSourceId } from '@shared/types/champion-data'
import { Pulse } from '@vicons/ionicons5'
import { useTranslation } from 'i18next-vue'
import { NButton, NIcon, NPopover, NTooltip } from 'naive-ui'
import { computed } from 'vue'

import SecondaryTitlebarIcon from './SecondaryTitlebarIcon.vue'
import type { ChampionDataSourceOption } from '../sources/use-champion-data-sources'

const props = defineProps<{
  sources: readonly ChampionDataSourceOption[]
  activeTab: ChampionDataSourceId | 'activity' | null
  overlayCollapsed?: boolean
}>()

defineEmits<{
  select: [tab: ChampionDataSourceId | 'activity']
  settings: []
  'toggle-collapse': []
}>()

const { t } = useTranslation()
const appCommon = useAppCommonStore()
const lcs = useLeagueClientStore()
const windowStore = useSecondaryWindowStore()
const windowManager = useInstance(WindowManagerRenderer)

const tabs = computed(() => [
  { id: 'activity' as const, label: t('activity.title'), enabled: true },
  ...props.sources.map((source) => ({
    ...source,
    label: t(`opgg.filters.sources.${source.id}`)
  }))
])

const pinLabel = computed(() =>
  windowStore.settings.pinned ? t('secondaryWindow.unpin') : t('secondaryWindow.pin')
)

const attachLabel = computed(() =>
  windowStore.settings.attachToClient
    ? t('secondaryWindow.detachFromClient')
    : t('secondaryWindow.attachToClient')
)

const overlayCollapseLabel = computed(() =>
  props.overlayCollapsed ? t('secondaryWindow.expandOverlay') : t('secondaryWindow.collapseOverlay')
)
</script>
