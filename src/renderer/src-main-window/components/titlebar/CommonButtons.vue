<template>
  <div class="common-buttons" :class="{ blurred: mws.focus === 'blurred' }">
    <!-- notice -->
    <NPopover
      :z-index="TITLE_BAR_TOOLTIP_Z_INDEX"
      :show="shouldShowNoticeTooltip || noticeTooltipShow"
      @update:show="(v) => (noticeTooltipShow = v)"
    >
      <template #trigger>
        <div class="common-button-outer" @click="sn.showNoticeModal()">
          <NBadge dot :show="shouldShowNoticeBadge" :offset="[-4, 4]">
            <div class="common-button-inner">
              <NIcon><Notification /></NIcon>
            </div>
          </NBadge>
        </div>
      </template>

      <template v-if="sns.noticeSummary">
        <div>
          <div class="text-la-fg/80 font-bold">
            {{ t('titlebar.actions.noticeSummary') }}
          </div>
          <div class="bg-la-tint/10 my-2 h-px"></div>
          <div class="text-la-fg/80 mb-2 max-w-100 text-xs">
            {{ sns.noticeSummary }}
          </div>
          <div class="flex justify-end gap-2">
            <NButton
              size="tiny"
              @click="setRead()"
              v-if="
                aks.notice?.severity !== 'low' && sns.lastNoticeRevision !== aks.notice?.revision
              "
              >{{ t('titlebar.actions.noticeOk') }}</NButton
            >
            <NButton size="tiny" type="primary" @click="sn.showNoticeModal()">{{
              t('titlebar.actions.noticeSeeMore')
            }}</NButton>
          </div>
        </div>
      </template>
      <template v-else>
        {{ t('titlebar.actions.notice') }}
      </template>
    </NPopover>

    <!-- github -->
    <NTooltip :z-index="TITLE_BAR_TOOLTIP_Z_INDEX">
      <template #trigger>
        <div class="common-button-outer" @click="handleToGithub">
          <div class="common-button-inner">
            <NIcon><LogoGithub /></NIcon>
          </div>
        </div>
      </template>
      {{ t('titlebar.actions.github') }}
    </NTooltip>

    <!-- voice assistant -->
    <NTooltip v-if="as.isWindows" :z-index="TITLE_BAR_TOOLTIP_Z_INDEX">
      <template #trigger>
        <div class="common-button-outer" @click="handleToggleVoiceAssistant">
          <div class="common-button-inner">
            <NIcon>
              <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="8" y="2.5" width="8" height="11.5" rx="4" fill="currentColor" />
                <path
                  d="M4.5 10.75C4.5 14.9 7.86 18.25 12 18.25C16.14 18.25 19.5 14.9 19.5 10.75"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
                <path
                  d="M12 18.25V21M8 21H16"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </NIcon>
          </div>
        </div>
      </template>
      {{ t('titlebar.actions.voiceAssistant') }}
    </NTooltip>

    <!-- secondary window -->
    <HorizontalExpand :show="secondaryWindowStore.settings.enabled" class="h-full">
      <NTooltip :z-index="TITLE_BAR_TOOLTIP_Z_INDEX">
        <template #trigger>
          <div class="common-button-outer" @click="handleShowSecondaryWindow">
            <div class="common-button-inner">
              <NIcon><Window24Filled /></NIcon>
            </div>
          </div>
        </template>
        {{ t('titlebar.actions.secondaryWindow') }}
      </NTooltip>
    </HorizontalExpand>

    <!-- theme selector -->
    <NPopover
      v-model:show="themePopoverShow"
      trigger="click"
      placement="bottom-end"
      :z-index="TITLE_BAR_TOOLTIP_Z_INDEX"
    >
      <template #trigger>
        <NTooltip :disabled="themePopoverShow" :z-index="TITLE_BAR_TOOLTIP_Z_INDEX">
          <template #trigger>
            <button
              type="button"
              class="common-button-outer border-0 bg-transparent p-0"
              :aria-label="t('titlebar.actions.theme')"
            >
              <span class="common-button-inner">
                <NIcon><ColorPaletteOutline /></NIcon>
              </span>
            </button>
          </template>
          {{ t('titlebar.actions.theme') }}
        </NTooltip>
      </template>
      <ThemePicker />
    </NPopover>
  </div>
</template>

<script setup lang="ts">
import HorizontalExpand from '@renderer-shared/components/HorizontalExpand.vue'
import { useInstance } from '@renderer-shared/shards'
import { useAkariApiStore } from '@renderer-shared/shards/akari-api/store'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { VoiceAssistantRenderer } from '@renderer-shared/shards/voice-assistant'
import { WindowManagerRenderer } from '@renderer-shared/shards/window-manager'
import {
  useMainWindowStore,
  useSecondaryWindowStore
} from '@renderer-shared/shards/window-manager/store'
import { LEAGUE_AKARI_GITHUB } from '@shared/constants/common'
import ThemePicker from '@main-window/components/theme-picker/ThemePicker.vue'
import { Notification } from '@vicons/carbon'
import { Window24Filled } from '@vicons/fluent'
import { ColorPaletteOutline, LogoGithub } from '@vicons/ionicons5'
import { useTranslation } from 'i18next-vue'
import { NBadge, NButton, NIcon, NPopover, NTooltip } from 'naive-ui'
import { computed, ref } from 'vue'

import { SimpleNotificationsRenderer } from '@main-window/shards/simple-notifications'
import { useSimpleNotificationsStore } from '@main-window/shards/simple-notifications/store'

const { t } = useTranslation()

const as = useAppCommonStore()
const mws = useMainWindowStore()
const secondaryWindowStore = useSecondaryWindowStore()
const aks = useAkariApiStore()
const sns = useSimpleNotificationsStore()
const wm = useInstance(WindowManagerRenderer)
const sn = useInstance(SimpleNotificationsRenderer)
const va = useInstance(VoiceAssistantRenderer)

const TITLE_BAR_TOOLTIP_Z_INDEX = 75000

const handleToggleVoiceAssistant = () => {
  void va.togglePanel()
}

const handleShowSecondaryWindow = () => {
  wm.secondaryWindow.show()
}

const handleToGithub = () => {
  window.open(LEAGUE_AKARI_GITHUB, '_blank')
}

const shouldShowNoticeBadge = computed(() => {
  return (
    aks.notice !== null &&
    (aks.notice.severity === 'medium' || aks.notice.severity === 'high') &&
    sns.lastNoticeRevision !== aks.notice.revision
  )
})

const noticeTooltipShow = ref(false)
const themePopoverShow = ref(false)
const shouldShowNoticeTooltip = computed(() => {
  return (
    aks.notice !== null &&
    aks.notice.summary &&
    aks.notice.severity === 'medium' &&
    sns.lastNoticeRevision !== aks.notice.revision
  )
})

const setRead = () => {
  sns.lastNoticeRevision = aks.notice?.revision ?? null
}
</script>

<style scoped>
.common-buttons {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: space-around;

  &.blurred {
    filter: brightness(0.8);
  }

  .common-button-outer {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 32px;
    height: 100%;
    cursor: pointer;
    -webkit-app-region: no-drag;
  }

  .common-button-inner {
    padding: 4px;
    border-radius: 2px;
    transition:
      background-color 0.3s,
      color 0.3s;
    font-size: 16px;

    i {
      display: block;
    }
  }

  .common-button-inner-img {
    width: 16px;
    height: 16px;
  }
}

.common-button-inner {
  color: var(--la-color-text-primary);
}

.common-button-outer:hover .common-button-inner {
  background-color: var(--la-color-control-hover);
  color: var(--la-color-foreground);
}

.common-button-outer:active .common-button-inner {
  background-color: var(--la-color-control-pressed);
}
</style>
