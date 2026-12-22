<template>
  <NTabs
    ref="tabs"
    :value="activeSource"
    type="line"
    size="small"
    :tabs-padding="12"
    :pane-style="{ padding: '0' }"
    @update:value="selectedSource = $event"
  >
    <NTabPane v-for="source in store.visibleSources" :key="source" :name="source">
      <template #tab>
        <span class="flex items-center gap-1.5">
          <OpggIcon v-if="source === 'opgg'" class="size-4 shrink-0" />
          <span
            v-else
            class="flex h-4 min-w-5 shrink-0 items-center justify-center rounded-sm border border-current px-0.5 text-[9px] leading-none font-bold"
            aria-hidden="true"
          >
            101
          </span>
          <span>{{ t(`opgg.filters.sources.${source}`) }}</span>
          <NTag
            v-if="store.effectiveDefaultSource === source"
            size="tiny"
            type="info"
            :bordered="false"
          >
            {{ t('opgg.view.settings.sources.default') }}
          </NTag>
        </span>
      </template>
      <div class="settings-pair-grid">
        <SettingsRow
          :label="
            t('opgg.view.settings.sources.enableLabel', {
              source: t(`opgg.filters.sources.${source}`)
            })
          "
          :label-description="t('opgg.view.settings.sources.enableDescription')"
          :label-width="0"
          :gap="12"
        >
          <NSwitch
            :value="sourcePreferences.enabled[source]"
            :disabled="saving"
            :aria-label="
              t('opgg.view.settings.sources.enableLabel', {
                source: t(`opgg.filters.sources.${source}`)
              })
            "
            size="small"
            @update:value="(enabled) => setSourceEnabled(source, enabled)"
          />
        </SettingsRow>
        <SettingsRow
          :label="t('opgg.view.settings.sources.defaultSource')"
          :label-description="t('opgg.view.settings.sources.defaultDescription')"
          :label-width="0"
          :gap="12"
        >
          <NSwitch
            :value="store.effectiveDefaultSource === source"
            size="small"
            :disabled="
              saving || !sourcePreferences.enabled[source] || store.effectiveDefaultSource === source
            "
            :aria-label="
              t('opgg.view.settings.sources.defaultLabel', {
                source: t(`opgg.filters.sources.${source}`)
              })
            "
            @update:value="() => setDefaultSource(source)"
          />
        </SettingsRow>
      </div>
      <SettingsRow
        :label="t('opgg.automation.preferences')"
        :label-description="t('opgg.automation.preferencesDescription')"
        control-full-line
        class="border-la-line/5 dark:border-la-line/10 border-t py-2.5"
      >
        <div v-if="source === 'opgg'" class="flex w-full gap-2">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="text-la-fg/55 text-xs">{{ t('opgg.filters.region') }}</span>
            <OpggRegionSelect
              :disabled="savingAutomation"
              :value="automation.opgg.region"
              @update:value="
                emit('update:automation', {
                  ...automation,
                  opgg: { ...automation.opgg, region: $event }
                })
              "
            />
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="text-la-fg/55 text-xs">{{ t('opgg.filters.rankTier') }}</span>
            <OpggTierSelect
              :disabled="savingAutomation"
              :value="automation.opgg.tier"
              @update:value="
                emit('update:automation', {
                  ...automation,
                  opgg: { ...automation.opgg, tier: $event }
                })
              "
            />
          </div>
        </div>
        <div v-else class="flex w-full gap-2">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="text-la-fg/55 text-xs">{{ t('qq101.region') }}</span>
            <NSelect
              v-bind="filterSelectDefaults"
              value="cn"
              disabled
              :options="qq101RegionOptions"
              :render-label="renderQq101RegionLabel"
              :aria-label="t('qq101.region')"
            />
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="text-la-fg/55 text-xs">{{ t('qq101.tier') }}</span>
            <Qq101TierSelect
              :disabled="savingAutomation"
              :value="automation.qq101.tier"
              @update:value="emit('update:automation', { ...automation, qq101: { tier: $event } })"
            />
          </div>
        </div>
      </SettingsRow>
    </NTabPane>
  </NTabs>
</template>

<script setup lang="ts">
import OpggRegionSelect from '../opgg/filters/OpggRegionSelect.vue'
import OpggTierSelect from '../opgg/filters/OpggTierSelect.vue'
import Qq101TierSelect from '../qq101/filters/Qq101TierSelect.vue'
import OpggIcon from '@renderer-shared/assets/icon/OpggIcon.vue'
import SettingsRow from '@renderer-shared/components/settings-navigation/SettingsRow.vue'
import { useInstance } from '@renderer-shared/shards'
import { ChampionDataRenderer } from '@secondary-window/shards/champion-data'
import { useChampionDataStore } from '@secondary-window/shards/champion-data/store'
import type { ChampionDataAutomationSettings } from '@shared/shards/champion-data/automation'
import type {
  ChampionDataSourceId,
  ChampionDataSourcePreferences
} from '@shared/types/champion-data'
import FilterLabel from '@secondary-window/components/query-filter/FilterLabel.vue'
import { filterSelectDefaults } from '@secondary-window/components/query-filter/select-presentation'
import { useTranslation } from 'i18next-vue'
import {
  NSelect,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
  type SelectRenderLabel,
  type TabsInst,
  useMessage
} from 'naive-ui'
import { computed, h, ref, useTemplateRef, watch } from 'vue'

defineProps<{
  automation: ChampionDataAutomationSettings
  savingAutomation: boolean
}>()

const emit = defineEmits<{
  'update:automation': [value: ChampionDataAutomationSettings]
}>()

const { t } = useTranslation()
const championData = useInstance(ChampionDataRenderer)
const store = useChampionDataStore()
const message = useMessage()

const sourcePreferences = computed(() => store.settings.sourcePreferences)
const selectedSource = ref<ChampionDataSourceId | null>(null)
const activeSource = computed(() => {
  if (selectedSource.value && store.sourceStates[selectedSource.value].visible) {
    return selectedSource.value
  }

  return store.visibleSources[0] ?? null
})

const tabs = useTemplateRef<TabsInst>('tabs')
const saving = ref(false)

const qq101RegionOptions = computed(() => [
  {
    label: t('qq101.regions.cn'),
    value: 'cn'
  }
])

const renderQq101RegionLabel: SelectRenderLabel = (option) =>
  h(FilterLabel, {
    label: String(option.label ?? ''),
    icon: 'region'
  })

const saveSources = async (preferences: ChampionDataSourcePreferences) => {
  saving.value = true

  try {
    await championData.setSourcePreferences(preferences)
  } catch {
    message.error(() => t('opgg.view.settings.sources.saveFailed'))
  } finally {
    saving.value = false
  }
}

const setSourceEnabled = (source: ChampionDataSourceId, enabled: boolean) =>
  saveSources({
    ...sourcePreferences.value,
    enabled: { ...sourcePreferences.value.enabled, [source]: enabled }
  })

const setDefaultSource = (source: ChampionDataSourceId) =>
  saveSources({
    ...sourcePreferences.value,
    defaultSource: source
  })

watch(
  () => store.effectiveDefaultSource,
  () => tabs.value?.syncBarPosition(),
  { flush: 'post' }
)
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
