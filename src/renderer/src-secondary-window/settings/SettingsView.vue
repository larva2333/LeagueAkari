<template>
  <div class="@container box-border flex min-h-0 w-full flex-col overflow-hidden">
    <div class="flex shrink-0 items-center gap-2 px-3 pt-2.5 pb-3">
      <NTooltip placement="bottom">
        <template #trigger>
          <NButton
            quaternary
            size="small"
            :aria-label="t('secondaryWindow.backToActivity')"
            @click="router.push('/')"
          >
            <template #icon
              ><NIcon><ArrowBack /></NIcon
            ></template>
          </NButton>
        </template>
        {{ t('secondaryWindow.backToActivity') }}
      </NTooltip>
      <div
        role="heading"
        aria-level="1"
        class="text-la-fg/85 dark:text-la-fg/90 text-xl leading-7 font-bold"
      >
        {{ t('secondaryWindow.settings') }}
      </div>
    </div>
    <NScrollbar class="min-h-0 flex-1" content-class="px-2 pb-4">
      <div class="flex flex-col gap-3.5">
        <SettingsSection :title="t('opgg.view.settings.sections.window')">
          <div class="settings-pair-grid">
            <SettingsNavigationRow
              target-id="multi-window.secondary.enabled"
              :label="t('settings.multiWindow.secondaryWindow.enabled.label')"
              :description="t('settings.multiWindow.secondaryWindow.enabled.description')"
              :label-width="0"
              :gap="12"
            >
              <span class="text-la-fg/60 text-[13px] whitespace-nowrap">
                {{
                  t(
                    windowStore.settings.enabled
                      ? 'settings.navigation.enabled'
                      : 'settings.navigation.disabled'
                  )
                }}
              </span>
            </SettingsNavigationRow>
            <SettingsRow
              v-if="appCommon.isWindows"
              :label="t('settings.multiWindow.secondaryWindow.attachToClient.label')"
              :label-description="
                t('settings.multiWindow.secondaryWindow.attachToClient.description')
              "
              :label-width="0"
              :gap="12"
            >
              <NSwitch
                :value="windowStore.settings.attachToClient"
                :aria-label="t('settings.multiWindow.secondaryWindow.attachToClient.label')"
                size="small"
                @update:value="windowManager.secondaryWindow.setAttachToClient($event)"
              />
            </SettingsRow>
            <SettingsRow
              :setting-id="AUTO_RUNES_TARGET_ID"
              :label="t('opgg.automation.enabled')"
              :label-description="t('opgg.automation.description')"
              :label-width="0"
              :gap="12"
            >
              <NSwitch
                :value="automation.enabled"
                :disabled="savingAutomation"
                :aria-label="t('opgg.automation.enabled')"
                size="small"
                @update:value="saveAutomation({ ...automation, enabled: $event })"
              />
            </SettingsRow>
          </div>
        </SettingsSection>
        <SettingsSection
          v-if="store.visibleSources.length"
          :title="t('opgg.view.settings.sections.sources')"
        >
          <SourceSettings
            :automation="automation"
            :saving-automation="savingAutomation"
            @update:automation="saveAutomation"
          />
        </SettingsSection>
        <SettingsSection :title="t('opgg.view.settings.sections.preferences')">
          <SettingsRow
            :setting-id="FLASH_POSITION_TARGET_ID"
            :label="t('opgg.view.settings.flashPosition.label')"
            align="start"
          >
            <NRadioGroup
              name="champion-data-flash-position"
              role="radiogroup"
              size="small"
              :aria-label="t('opgg.view.settings.flashPosition.label')"
              :value="flashPosition"
              @update:value="setFlashPosition"
            >
              <div class="flex flex-row flex-wrap gap-x-4 gap-y-1">
                <NRadio value="d">{{ t('opgg.view.settings.flashPosition.options.d') }}</NRadio>
                <NRadio value="f">{{ t('opgg.view.settings.flashPosition.options.f') }}</NRadio>
                <NRadio value="auto">{{
                  t('opgg.view.settings.flashPosition.options.auto')
                }}</NRadio>
              </div>
            </NRadioGroup>
          </SettingsRow>
        </SettingsSection>
      </div>
    </NScrollbar>
  </div>
</template>

<script setup lang="ts">
import {
  AUTO_RUNES_TARGET_ID,
  FLASH_POSITION_TARGET_ID
} from '@renderer-shared/components/settings-navigation/targets/secondary-window'
import SettingsNavigationRow from '@secondary-window/components/SettingsNavigationRow.vue'
import SettingsRow from '@renderer-shared/components/settings-navigation/SettingsRow.vue'
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import { useInstance } from '@renderer-shared/shards'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { WindowManagerRenderer } from '@renderer-shared/shards/window-manager'
import { useSecondaryWindowStore } from '@renderer-shared/shards/window-manager/store'
import { ChampionDataRenderer } from '@secondary-window/shards/champion-data'
import { useChampionDataStore } from '@secondary-window/shards/champion-data/store'
import type { ChampionDataAutomationSettings } from '@shared/shards/champion-data/automation'
import type { FlashPosition } from '@shared/types/champion-data'
import { ArrowBack } from '@vicons/ionicons5'
import { useTranslation } from 'i18next-vue'
import {
  NButton,
  NIcon,
  NRadio,
  NRadioGroup,
  NScrollbar,
  NSwitch,
  NTooltip,
  useMessage
} from 'naive-ui'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import SourceSettings from './SourceSettings.vue'

const { t } = useTranslation()
const router = useRouter()
const appCommon = useAppCommonStore()
const windowStore = useSecondaryWindowStore()
const windowManager = useInstance(WindowManagerRenderer)
const controller = useInstance(ChampionDataRenderer)
const store = useChampionDataStore()
const message = useMessage()

const flashPosition = computed(() => store.settings.flashPosition)
const automation = computed(() => store.settings.automation)

const savingAutomation = ref(false)

const setFlashPosition = async (value: FlashPosition) => {
  try {
    await controller.setFlashPosition(value)
  } catch (error) {
    message.error(String(error))
  }
}

const saveAutomation = async (value: ChampionDataAutomationSettings) => {
  savingAutomation.value = true

  try {
    await controller.setAutomation(value)
  } catch {
    message.error(() => t('opgg.view.settings.sources.saveFailed'))
  } finally {
    savingAutomation.value = false
  }
}
</script>

<style scoped>
@reference '@renderer-shared/assets/css/tailwind.css';

.settings-pair-grid {
  @apply grid grid-cols-1;
}

.settings-pair-grid > :deep(.settings-row) {
  @apply border-la-line/5 dark:border-la-line/10 border-b py-2.5;
}

.settings-pair-grid > :deep(.settings-row:last-child) {
  @apply border-b-0;
}

@media (min-width: 580px) {
  .settings-pair-grid {
    @apply grid-cols-2;
  }

  .settings-pair-grid > :deep(.settings-row:nth-child(odd)) {
    @apply border-la-line/5 dark:border-la-line/10 border-r;
  }

  .settings-pair-grid > :deep(.settings-row:nth-child(odd):last-child) {
    @apply col-span-2 border-r-0;
  }

  .settings-pair-grid > :deep(.settings-row:nth-last-child(2):nth-child(odd)) {
    @apply border-b-0;
  }
}
</style>
