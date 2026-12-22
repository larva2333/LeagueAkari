<template>
  <div class="flex h-full min-h-0 flex-col gap-2">
    <div class="border-la-line/10 shrink-0 border-b px-1">
      <NTabs
        :value="activeTab"
        type="line"
        size="small"
        :animated="false"
        :theme-overrides="{ tabGapSmallLine: '16px', panePaddingSmall: '0px' }"
        @update:value="handleSelectTab"
      >
        <NTab name="secondary">{{ t('settings.multiWindow.tabs.secondary') }}</NTab>
        <NTab v-if="as.isWindows" name="mayhem">
          {{ t('settings.multiWindow.tabs.mayhem') }}
        </NTab>
        <NTab name="lan-mobile">{{ t('settings.multiWindow.tabs.lanMobile') }}</NTab>
        <NTab name="ongoing-game">{{ t('settings.multiWindow.tabs.ongoingGame') }}</NTab>
        <NTab name="cd-timer">{{ t('settings.multiWindow.tabs.cdTimer') }}</NTab>
        <NTab v-if="as.isWindows" name="voice-assistant">
          {{ t('settings.multiWindow.tabs.voiceAssistant') }}
        </NTab>
      </NTabs>
    </div>

    <NScrollbar ref="scrollbarEl" class="min-h-0 flex-1" @scroll="handleScroll">
      <div ref="contentEl" class="flex flex-col gap-6 pb-6">
        <SettingsSection
          data-mw-section="secondary"
          setting-id="multi-window.secondary"
          :title="t('settings.multiWindow.secondaryWindow.title')"
        >
        <SettingsRow
          setting-id="multi-window.secondary.enabled"
          :label="t('settings.multiWindow.secondaryWindow.enabled.label')"
          :label-width="400"
        >
          <template #labelDescription>
            <div>{{ t('settings.multiWindow.secondaryWindow.enabled.description') }}</div>
            <div>
              <TranslationComponent
                :translation="t('settings.multiWindow.secondaryWindow.enabled.descriptionWithIcon')"
              >
                <template #icon>
                  <Window24FilledIcon class="text-la-fg inline-block size-4 align-middle" />
                </template>
              </TranslationComponent>
            </div>
          </template>
          <NSwitch
            size="small"
            :value="secondaryWindowStore.settings.enabled"
            @update:value="(val) => wm.secondaryWindow.setEnabled(val)"
          />
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.secondary.auto-show-stages"
          :label="t('settings.multiWindow.secondaryWindow.autoShowStages.label')"
          :label-description="t('settings.multiWindow.secondaryWindow.autoShowStages.description')"
          :gap="16"
        >
          <NCheckboxGroup
            :value="secondaryWindowStore.settings.autoShowStages"
            @update:value="setAutoShowStages"
          >
            <div class="flex flex-wrap justify-end gap-x-4 gap-y-1">
              <NCheckbox
                v-for="stage in SECONDARY_WINDOW_AUTO_SHOW_STAGES"
                :key="stage"
                :value="stage"
              >
                {{ t(`settings.multiWindow.secondaryWindow.autoShowStages.${stage}`) }}
              </NCheckbox>
            </div>
          </NCheckboxGroup>
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.secondary.shortcut"
          :disabled="!as.nativeSupport.nativeInput.available"
          :label-width="400"
          :label="t('settings.multiWindow.secondaryWindow.showShortcut.label')"
          :label-description="t('settings.multiWindow.secondaryWindow.showShortcut.description')"
        >
          <ShortcutSelector
            :target-id="AkariSecondaryWindow.SHOW_WINDOW_SHORTCUT_TARGET_ID"
            :shortcut-id="secondaryWindowStore.settings.showShortcut"
            @update:shortcut-id="(id) => wm.secondaryWindow.setShowShortcut(id)"
          />
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.secondary.opacity"
          :label="t('settings.multiWindow.secondaryWindow.opacity.label')"
          :label-description="t('settings.multiWindow.secondaryWindow.opacity.description')"
          :label-width="400"
        >
          <NSlider
            class="w-48!"
            size=""
            :min="0.3"
            :max="1"
            :step="0.01"
            :format-tooltip="(v) => `${(v * 100).toFixed()}%`"
            @update:value="(val) => wm.secondaryWindow.setOpacity(val)"
            :value="secondaryWindowStore.settings.opacity"
          ></NSlider>
        </SettingsRow>
        <SettingsRow
          v-if="as.isWindows"
          setting-id="multi-window.secondary.attach-to-client"
          :label="t('settings.multiWindow.secondaryWindow.attachToClient.label')"
          :label-description="t('settings.multiWindow.secondaryWindow.attachToClient.description')"
          :label-width="400"
        >
          <NSwitch
            size="small"
            :value="secondaryWindowStore.settings.attachToClient"
            @update:value="(val) => wm.secondaryWindow.setAttachToClient(val)"
          />
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.secondary.skin-selector"
          :label="t('settings.multiWindow.secondaryWindow.showSkinSelector.label')"
          :label-description="
            t('settings.multiWindow.secondaryWindow.showSkinSelector.description')
          "
          :label-width="400"
        >
          <NSwitch
            size="small"
            :value="secondaryWindowStore.settings.showSkinSelector"
            @update:value="(val) => wm.secondaryWindow.setShowSkinSelector(val)"
          />
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.secondary.reset-position"
          :label="t('settings.multiWindow.secondaryWindow.resetWindowPosition.label')"
          :label-description="
            t('settings.multiWindow.secondaryWindow.resetWindowPosition.description')
          "
          :label-width="400"
        >
          <NButton
            size="small"
            type="warning"
            secondary
            @click="() => wm.secondaryWindow.resetPosition()"
            >{{ t('settings.multiWindow.secondaryWindow.resetWindowPosition.button') }}</NButton
          >
        </SettingsRow>
      </SettingsSection>
      <SettingsSection
        v-if="as.isWindows"
        data-mw-section="mayhem"
        :title="t('opgg.filters.modes.aram_mayhem')"
      >
        <SettingsRow
          :label="t('activity.championBench.overlay')"
          :label-description="t('activity.championBench.overlayDescription')"
          :label-width="400"
        >
          <NSwitch
            size="small"
            :value="mayhem.settings.enabled"
            @update:value="(value) => wm.mayhemWindow.setEnabled(value)"
          />
        </SettingsRow>
        <SettingsRow :label="t('activity.championBench.shopTabs')" :label-width="160">
          <NCheckboxGroup :value="mayhem.settings.shop.tabs" @update:value="setShopTabs">
            <div class="flex flex-wrap gap-3">
              <NCheckbox
                v-for="tab in MAYHEM_SHOP_TABS"
                :key="tab"
                :value="tab"
                :label="t(`activity.championBench.shop.${tab}`)"
              />
            </div>
          </NCheckboxGroup>
        </SettingsRow>
        <SettingsRow
          v-if="mayhem.settings.shop.tabs.length"
          :label="t('activity.championBench.defaultShopTab')"
          :label-width="160"
        >
          <NRadioGroup :value="mayhem.settings.shop.defaultTab" @update:value="setDefaultShopTab">
            <div class="flex flex-wrap gap-3">
              <NRadio
                v-for="tab in mayhem.settings.shop.tabs"
                :key="tab"
                :value="tab"
                :label="t(`activity.championBench.shop.${tab}`)"
              />
            </div>
          </NRadioGroup>
        </SettingsRow>
      </SettingsSection>
      <SettingsSection
        data-mw-section="lan-mobile"
        setting-id="multi-window.lan-mobile"
        :title="t('lanMobile.title')"
      >
        <LanMobileSettings />
      </SettingsSection>
      <SettingsSection
        data-mw-section="ongoing-game"
        setting-id="multi-window.ongoing-game"
        :title="
          as.isElevated
            ? t('settings.multiWindow.ongoingGameWindow.title')
            : t('settings.multiWindow.ongoingGameWindow.titleRequireAdmin')
        "
      >
        <SettingsRow
          setting-id="multi-window.ongoing-game.enabled"
          :label="t('settings.multiWindow.ongoingGameWindow.enabled.label')"
          :label-description="t('settings.multiWindow.ongoingGameWindow.enabled.description')"
          :label-width="400"
        >
          <NSwitch
            size="small"
            :value="ogws.settings.enabled"
            @update:value="(val) => wm.ongoingGameWindow.setEnabled(val)"
          />
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.ongoing-game.shortcut"
          :disabled="!as.nativeSupport.nativeInput.available"
          :label-width="400"
          :label="t('settings.multiWindow.ongoingGameWindow.showShortcut.label')"
          :label-description="t('settings.multiWindow.ongoingGameWindow.showShortcut.description')"
        >
          <ShortcutSelector
            :target-id="AkariOngoingGameWindow.SHOW_WINDOW_SHORTCUT_TARGET_ID"
            :shortcut-id="ogws.settings.showShortcut"
            @update:shortcut-id="(id) => wm.ongoingGameWindow.setShowShortcut(id)"
          />
        </SettingsRow>
      </SettingsSection>
      <SettingsSection
        data-mw-section="cd-timer"
        setting-id="multi-window.cd-timer"
        :title="
          as.isElevated
            ? t('settings.multiWindow.cdTimerWindow.title')
            : t('settings.multiWindow.cdTimerWindow.titleRequireAdmin')
        "
      >
        <SettingsRow
          setting-id="multi-window.cd-timer.enabled"
          :disabled="!as.nativeSupport.nativeInput.available"
          :label="t('settings.multiWindow.cdTimerWindow.enabled.label')"
          :label-description="t('settings.multiWindow.cdTimerWindow.enabled.description')"
          :label-width="400"
        >
          <NSwitch
            size="small"
            :disabled="!as.nativeSupport.nativeInput.available"
            :value="ctws.settings.enabled"
            @update:value="(val) => wm.cdTimerWindow.setEnabled(val)"
          />
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.cd-timer.shortcut"
          :disabled="!as.nativeSupport.nativeInput.available"
          :label-width="400"
          :label="t('settings.multiWindow.cdTimerWindow.showShortcut.label')"
          :label-description="t('settings.multiWindow.cdTimerWindow.showShortcut.description')"
        >
          <ShortcutSelector
            :target-id="AkariCdTimerWindow.SHOW_WINDOW_SHORTCUT_TARGET_ID"
            :shortcut-id="ctws.settings.showShortcut"
            @update:shortcut-id="(id) => wm.cdTimerWindow.setShowShortcut(id)"
          />
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.cd-timer.reset-position"
          :disabled="!as.nativeSupport.nativeInput.available"
          :label="t('settings.multiWindow.cdTimerWindow.resetWindowPosition.label')"
          :label-description="
            t('settings.multiWindow.cdTimerWindow.resetWindowPosition.description')
          "
          :label-width="400"
        >
          <NButton
            size="small"
            type="warning"
            secondary
            :disabled="!as.nativeSupport.nativeInput.available"
            @click="() => wm.cdTimerWindow.resetPosition()"
            >{{ t('settings.multiWindow.cdTimerWindow.resetWindowPosition.button') }}</NButton
          >
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.cd-timer.type"
          :disabled="!as.nativeSupport.nativeInput.available"
          :label="t('settings.multiWindow.cdTimerWindow.timerType.label')"
          :label-description="t('settings.multiWindow.cdTimerWindow.timerType.description')"
          :label-width="400"
        >
          <NRadioGroup
            size="small"
            :disabled="!as.nativeSupport.nativeInput.available"
            :value="ctws.settings.timerType"
            @update:value="(val) => wm.cdTimerWindow.setTimerType(val)"
          >
            <div class="flex flex-wrap justify-end gap-x-3 gap-y-1">
              <NRadio value="countdown">{{
                t('settings.multiWindow.cdTimerWindow.timerType.options.countdown')
              }}</NRadio>
              <NRadio value="countup">{{
                t('settings.multiWindow.cdTimerWindow.timerType.options.countup')
              }}</NRadio>
            </div>
          </NRadioGroup>
        </SettingsRow>
        <SettingsRow
          setting-id="multi-window.cd-timer.reverse-adjustment"
          :disabled="!as.nativeSupport.nativeInput.available"
          :label="t('settings.multiWindow.cdTimerWindow.reverseAdjustmentDirection.label')"
          :label-description="
            t('settings.multiWindow.cdTimerWindow.reverseAdjustmentDirection.description')
          "
          :label-width="400"
        >
          <NSwitch
            size="small"
            :disabled="!as.nativeSupport.nativeInput.available"
            :value="ctws.settings.reverseAdjustmentDirection"
            @update:value="(val) => wm.cdTimerWindow.setReverseAdjustmentDirection(val)"
          />
        </SettingsRow>
        <template #footer>
          <div class="text-la-fg/50 text-[11px] leading-4">
            {{ t('settings.multiWindow.cdTimerWindow.description.lineA') }}
          </div>
          <div
            class="mt-0.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[11px] leading-4"
          >
            <span class="text-la-fg/65 font-medium">{{
              t('settings.multiWindow.cdTimerWindow.description.leftClick1')
            }}</span>
            <span>{{ t('settings.multiWindow.cdTimerWindow.description.leftClick2') }}</span>
            <span class="text-la-fg/65 font-medium">{{
              t('settings.multiWindow.cdTimerWindow.description.rightDoubleClick1')
            }}</span>
            <span>{{ t('settings.multiWindow.cdTimerWindow.description.rightDoubleClick2') }}</span>
            <span class="text-la-fg/65 font-medium">{{
              t('settings.multiWindow.cdTimerWindow.description.wheel1')
            }}</span>
            <span>{{ t('settings.multiWindow.cdTimerWindow.description.wheel2') }}</span>
          </div>
        </template>
      </SettingsSection>
      <VoiceAssistantSettings
        v-if="as.isWindows"
        data-mw-section="voice-assistant"
      />
      </div>
    </NScrollbar>
  </div>
</template>

<script setup lang="ts">
import LanMobileSettings from '@renderer-shared/components/lan-mobile/LanMobileSettings.vue'
import SettingsRow from '@renderer-shared/components/settings-navigation/SettingsRow.vue'
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import { useInstance } from '@renderer-shared/shards'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import {
  AkariCdTimerWindow,
  AkariSecondaryWindow,
  WindowManagerRenderer
} from '@renderer-shared/shards/window-manager'
import { AkariOngoingGameWindow } from '@renderer-shared/shards/window-manager'
import {
  useCdTimerWindowStore,
  useMayhemWindowStore,
  useOngoingGameWindowStore,
  useSecondaryWindowStore
} from '@renderer-shared/shards/window-manager/store'
import { Window24Filled as Window24FilledIcon } from '@vicons/fluent'
import { MAYHEM_SHOP_TABS, SECONDARY_WINDOW_AUTO_SHOW_STAGES } from '@shared/shards/window-manager'
import { TranslationComponent, useTranslation } from 'i18next-vue'
import {
  NButton,
  NCheckbox,
  NCheckboxGroup,
  NRadio,
  NRadioGroup,
  NScrollbar,
  NSlider,
  NSwitch,
  NTab,
  NTabs
} from 'naive-ui'
import { computed, onBeforeUnmount, useTemplateRef } from 'vue'

import ShortcutSelector from '@main-window/components/ShortcutSelector.vue'
import VoiceAssistantSettings from './VoiceAssistantSettings.vue'

export type MultiWindowSettingsTab =
  | 'secondary'
  | 'mayhem'
  | 'lan-mobile'
  | 'ongoing-game'
  | 'cd-timer'
  | 'voice-assistant'

const { t } = useTranslation()

const activeTab = defineModel<MultiWindowSettingsTab>('tabName', { default: 'secondary' })
const contentEl = useTemplateRef<HTMLElement>('contentEl')

let lockScrollSpy = false
let lockTimer: ReturnType<typeof setTimeout> | null = null

const as = useAppCommonStore()

const sectionOrder = computed<MultiWindowSettingsTab[]>(() => {
  const list: MultiWindowSettingsTab[] = ['secondary']
  if (as.isWindows) list.push('mayhem')
  list.push('lan-mobile', 'ongoing-game', 'cd-timer')
  if (as.isWindows) list.push('voice-assistant')
  return list
})

const handleSelectTab = (value: string | number) => {
  const tab = value as MultiWindowSettingsTab
  activeTab.value = tab

  const target = contentEl.value?.querySelector<HTMLElement>(`[data-mw-section="${tab}"]`)
  if (!target) {
    return
  }

  lockScrollSpy = true
  if (lockTimer) {
    clearTimeout(lockTimer)
  }

  target.scrollIntoView({ behavior: 'smooth', block: 'start', inline: 'nearest' })

  lockTimer = setTimeout(() => {
    lockScrollSpy = false
    lockTimer = null
  }, 600)
}

const handleScroll = (event: Event) => {
  if (lockScrollSpy || !contentEl.value) {
    return
  }

  const container = event.target as HTMLElement
  if (!container) {
    return
  }

  const containerRect = container.getBoundingClientRect()
  const atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 16
  if (atBottom) {
    const last = sectionOrder.value[sectionOrder.value.length - 1]
    if (last) {
      activeTab.value = last
    }
    return
  }

  let current: MultiWindowSettingsTab = sectionOrder.value[0] ?? 'secondary'
  for (const key of sectionOrder.value) {
    const section = contentEl.value.querySelector<HTMLElement>(`[data-mw-section="${key}"]`)
    if (!section) {
      continue
    }

    const offsetTop = section.getBoundingClientRect().top - containerRect.top
    if (offsetTop <= 80) {
      current = key
    } else {
      break
    }
  }

  if (activeTab.value !== current) {
    activeTab.value = current
  }
}

onBeforeUnmount(() => {
  if (lockTimer) {
    clearTimeout(lockTimer)
    lockTimer = null
  }
})
const secondaryWindowStore = useSecondaryWindowStore()
const ogws = useOngoingGameWindowStore()
const ctws = useCdTimerWindowStore()
const mayhem = useMayhemWindowStore()

const wm = useInstance(WindowManagerRenderer)

const setShopTabs = (values: (string | number)[]) => {
  const tabs = MAYHEM_SHOP_TABS.filter((tab) => values.includes(tab))
  const { defaultTab } = mayhem.settings.shop
  void wm.mayhemWindow.setShop({
    tabs,
    defaultTab: tabs.includes(defaultTab) ? defaultTab : (tabs[0] ?? 'items')
  })
}

const setDefaultShopTab = (value: string | number | boolean) => {
  const tabs = mayhem.settings.shop.tabs
  const defaultTab = tabs.find((tab) => tab === value)
  if (defaultTab) void wm.mayhemWindow.setShop({ tabs, defaultTab })
}

const setAutoShowStages = (values: (string | number)[]) => {
  return wm.secondaryWindow.setAutoShowStages(
    SECONDARY_WINDOW_AUTO_SHOW_STAGES.filter((stage) => values.includes(stage))
  )
}
</script>
