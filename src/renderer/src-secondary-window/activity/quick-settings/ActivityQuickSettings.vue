<template>
  <SettingsSection :title="t('activity.quickActions')">
    <div class="quick-settings-grid">
      <SettingsNavigationRow
        v-if="inChampSelect"
        v-slot="{ labelId }"
        :label="t('activity.champSelect.operations.temporarilyDisabled.label')"
        :description="t('activity.champSelect.operations.temporarilyDisabled.description')"
        :label-width="0"
        :gap="10"
      >
        <NSwitch
          size="small"
          :aria-labelledby="labelId"
          :theme-overrides="{ railColorActive: theme.errorColor }"
          :value="autoSelectStore.temporarilyDisabled"
          @update:value="autoSelect.setTemporarilyDisabled($event)"
        />
      </SettingsNavigationRow>

      <SettingsNavigationRow
        v-slot="{ labelId }"
        target-id="automation.gameflow.auto-matchmaking.enabled"
        :label="t('automation.gameflow.sections.autoMatchmaking')"
        :description="t('automation.gameflow.autoMatchmakingEnabled.description')"
        :label-width="0"
        :gap="10"
      >
        <NSwitch
          size="small"
          :aria-labelledby="labelId"
          :value="store.settings.autoMatchmakingEnabled"
          @update:value="gameflow.setAutoMatchmakingEnabled($event)"
        />
      </SettingsNavigationRow>

      <SettingsNavigationRow
        v-slot="{ labelId }"
        target-id="automation.gameflow.auto-matchmaking.minimum-members"
        :label="t('automation.gameflow.autoMatchmakingMinimumMembers.label')"
        :description="
          t('automation.gameflow.autoMatchmakingMinimumMembers.description', {
            members: store.settings.autoMatchmakingMinimumMembers
          })
        "
        :label-width="0"
        :gap="10"
      >
        <NInputNumber
          class="stepper-only w-22!"
          size="small"
          :input-props="{
            'aria-labelledby': labelId,
            tabindex: -1,
            inputmode: 'none',
            onKeydown: preventEdit,
            onPaste: preventEdit,
            onDrop: preventEdit
          }"
          :keyboard="{ ArrowUp: false, ArrowDown: false }"
          :min="1"
          :max="5"
          :value="Math.min(5, Math.max(1, store.settings.autoMatchmakingMinimumMembers))"
          @update:value="gameflow.setAutoMatchmakingMinimumMembers(Math.min(5, Math.max(1, $event ?? 1)))"
        />
      </SettingsNavigationRow>

      <SettingsNavigationRow
        v-slot="{ labelId }"
        target-id="automation.gameflow.auto-matchmaking.wait-for-invitees"
        :label="t('automation.gameflow.autoMatchmakingWaitForInvitees.label')"
        :description="t('automation.gameflow.autoMatchmakingWaitForInvitees.description')"
        :label-width="0"
        :gap="10"
      >
        <NSwitch
          size="small"
          :aria-labelledby="labelId"
          :value="store.settings.autoMatchmakingWaitForInvitees"
          @update:value="gameflow.setAutoMatchmakingWaitForInvitees($event)"
        />
      </SettingsNavigationRow>

      <SettingsNavigationRow
        v-slot="{ labelId }"
        target-id="automation.gameflow.auto-matchmaking.delay"
        :label="t('automation.gameflow.autoMatchmakingDelaySeconds.label')"
        :description="t('automation.gameflow.autoMatchmakingDelaySeconds.description')"
        :label-width="0"
        :gap="10"
      >
        <NInputNumber
          class="stepper-only w-22!"
          size="small"
          :input-props="{
            'aria-labelledby': labelId,
            tabindex: -1,
            inputmode: 'none',
            onKeydown: preventEdit,
            onPaste: preventEdit,
            onDrop: preventEdit
          }"
          :keyboard="{ ArrowUp: false, ArrowDown: false }"
          :min="0"
          :max="5"
          :value="Math.min(5, Math.max(0, store.settings.autoMatchmakingDelaySeconds))"
          @update:value="gameflow.setAutoMatchmakingDelaySeconds(Math.min(5, Math.max(0, $event ?? 0)))"
        />
      </SettingsNavigationRow>

      <SettingsNavigationRow
        v-slot="{ labelId }"
        target-id="automation.gameflow.ready-check.enabled"
        :label="t('automation.gameflow.sections.readyCheck')"
        :description="t('automation.gameflow.autoAcceptEnabled.description')"
        :label-width="0"
        :gap="10"
      >
        <NSwitch
          size="small"
          :aria-labelledby="labelId"
          :value="store.settings.autoAcceptEnabled"
          @update:value="gameflow.setAutoAcceptEnabled($event)"
        />
      </SettingsNavigationRow>
    </div>
  </SettingsSection>
</template>

<script setup lang="ts">
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import { useInstance } from '@renderer-shared/shards'
import { AutoGameflowRenderer } from '@renderer-shared/shards/auto-gameflow'
import { useAutoGameflowStore } from '@renderer-shared/shards/auto-gameflow/store'
import { AutoSelectRenderer } from '@renderer-shared/shards/auto-select'
import { useAutoSelectStore } from '@renderer-shared/shards/auto-select/store'
import SettingsNavigationRow from '@secondary-window/components/SettingsNavigationRow.vue'
import { useTranslation } from 'i18next-vue'
import { NInputNumber, NSwitch, useThemeVars } from 'naive-ui'

defineProps<{ inChampSelect: boolean }>()

const { t } = useTranslation()
const theme = useThemeVars()

const autoSelect = useInstance(AutoSelectRenderer)
const autoSelectStore = useAutoSelectStore()

const gameflow = useInstance(AutoGameflowRenderer)
const store = useAutoGameflowStore()

const preventEdit = (event: Event) => {
  event.preventDefault()
}
</script>

<style scoped>
@reference '@renderer-shared/assets/css/tailwind.css';

.quick-settings-grid {
  @apply grid grid-cols-1;
}

.quick-settings-grid > :deep(.settings-row) {
  @apply border-la-line/5 dark:border-la-line/10 border-b py-2;
}

.quick-settings-grid > :deep(.settings-row:last-child) {
  @apply border-b-0;
}

@media (min-width: 580px) {
  .quick-settings-grid {
    @apply grid-cols-2;
  }

  .quick-settings-grid > :deep(.settings-row:nth-child(odd)) {
    @apply border-la-line/5 dark:border-la-line/10 border-r;
  }

  .quick-settings-grid > :deep(.settings-row:nth-child(odd):last-child) {
    @apply col-span-2 border-r-0;
  }

  .quick-settings-grid > :deep(.settings-row:nth-last-child(2):nth-child(odd)) {
    @apply border-b-0;
  }
}

.stepper-only :deep(.n-input__input-el) {
  pointer-events: none;
  user-select: none;
  caret-color: transparent;
  cursor: default;
}
</style>
