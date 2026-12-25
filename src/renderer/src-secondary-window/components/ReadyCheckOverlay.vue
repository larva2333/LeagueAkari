<template>
  <div class="ready-check-overlay">
    <div class="flex min-w-0 flex-1 items-center gap-3">
      <div
        class="flex size-10 shrink-0 items-center justify-center rounded-full"
        :class="badgeClass"
        aria-hidden="true"
      >
        <NIcon :component="statusIcon" :size="20" />
      </div>

      <div class="flex min-w-0 flex-col gap-0.5">
        <div class="truncate text-sm leading-tight font-semibold" role="status">
          <template v-if="readyCheckState === 'countdown'">
            <TranslationComponent :translation="t('activity.header.autoAcceptIn')">
              <template #time>
                <span class="text-la-accent font-bold tabular-nums">
                  {{
                    t('activity.lounge.operations.delay', {
                      seconds: (timeLeft / 1000).toFixed(1)
                    })
                  }}
                </span>
              </template>
            </TranslationComponent>
          </template>
          <template v-else-if="readyCheckState">
            {{ t(`activity.header.${readyCheckState}`) }}
          </template>
          <template v-else>
            {{ t('activity.header.phase.ready-check') }}
          </template>
        </div>

        <div class="text-la-fg/60 flex min-w-0 items-center gap-1.5 text-xs">
          <span v-if="modeName" class="truncate">{{ modeName }}</span>
          <span v-if="modeName" aria-hidden="true">·</span>
          <span class="shrink-0">{{ t('activity.header.phase.ready-check') }}</span>
        </div>
      </div>
    </div>

    <div class="flex shrink-0 items-center gap-2">
      <template v-if="readyCheckState === 'countdown'">
        <NButton size="small" secondary @click="cancelAutoAccept">
          {{ t('activity.header.cancelAccept') }}
        </NButton>
        <NButton size="small" type="error" secondary @click="respond('decline')">
          <template #icon>
            <NIcon :component="CloseOutline" :size="15" />
          </template>
          {{ t('activity.header.decline') }}
        </NButton>
      </template>

      <template v-else-if="readyCheckState === 'accepted'">
        <NButton size="small" type="error" secondary @click="respond('decline')">
          <template #icon>
            <NIcon :component="CloseOutline" :size="15" />
          </template>
          {{ t('activity.header.switchDecline') }}
        </NButton>
      </template>

      <template v-else-if="readyCheckState === 'pending'">
        <NButton size="small" type="error" secondary @click="respond('decline')">
          <template #icon>
            <NIcon :component="CloseOutline" :size="15" />
          </template>
          {{ t('activity.header.decline') }}
        </NButton>
        <NButton size="small" type="primary" @click="respond('accept')">
          {{ t('activity.header.accept') }}
        </NButton>
      </template>

      <template v-else-if="readyCheckState === 'declined'">
        <NButton size="small" secondary @click="respond('accept')">
          {{ t('activity.header.switchAccept') }}
        </NButton>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useComponentName } from '@renderer-shared/composables/useComponentName'
import { useTimeLeft } from '@renderer-shared/composables/useTimeLeft'
import { useInstance } from '@renderer-shared/shards'
import { AutoGameflowRenderer } from '@renderer-shared/shards/auto-gameflow'
import { useAutoGameflowStore } from '@renderer-shared/shards/auto-gameflow/store'
import { LeagueClientRenderer } from '@renderer-shared/shards/league-client'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { LoggerRenderer } from '@renderer-shared/shards/logger'
import {
  CheckmarkCircle,
  CloseCircle,
  CloseOutline,
  HelpCircle,
  TimeOutline
} from '@vicons/ionicons5'
import { TranslationComponent, useTranslation } from 'i18next-vue'
import { NButton, NIcon } from 'naive-ui'
import { computed } from 'vue'

const { t } = useTranslation()
const componentName = useComponentName()
const logger = useInstance(LoggerRenderer)

const lc = useInstance(LeagueClientRenderer)
const lcs = useLeagueClientStore()
const agf = useInstance(AutoGameflowRenderer)
const agfs = useAutoGameflowStore()

const modeName = computed(
  () =>
    lcs.gameflow.session?.gameData.queue.name || lcs.gameflow.session?.map?.gameModeShortName || ''
)

const readyCheckState = computed(() => {
  const check = lcs.matchmaking.readyCheck
  if (check?.state !== 'InProgress') {
    return null
  }

  switch (check.playerResponse) {
    case 'Accepted':
      return 'accepted'
    case 'Declined':
      return 'declined'
    default:
      return agfs.willAcceptAt > 0 ? 'countdown' : 'pending'
  }
})

const statusIcon = computed(() => {
  switch (readyCheckState.value) {
    case 'accepted':
      return CheckmarkCircle
    case 'declined':
      return CloseCircle
    case 'countdown':
      return TimeOutline
    default:
      return HelpCircle
  }
})

const badgeClass = computed(() => {
  switch (readyCheckState.value) {
    case 'accepted':
      return 'bg-emerald-500/15 text-emerald-500 dark:bg-emerald-400/15 dark:text-emerald-400'
    case 'declined':
      return 'bg-rose-500/15 text-rose-500 dark:bg-rose-400/15 dark:text-rose-400'
    case 'countdown':
      return 'bg-la-accent/15 text-la-accent'
    default:
      return 'bg-la-tint/10 text-la-fg/75'
  }
})

const { timeLeft } = useTimeLeft(
  () => (readyCheckState.value === 'countdown' ? agfs.willAcceptAt : 0),
  null
)

const respond = async (response: 'accept' | 'decline') => {
  try {
    await lc.api.matchmaking[response]()
    if (response === 'decline') {
      await lc.api.lobby.deleteSearchMatch().catch(() => {})
      if (agfs.settings.autoMatchmakingEnabled) {
        await agf.setAutoMatchmakingEnabled(false)
      }
    }
  } catch (error) {
    logger.warn(componentName, `Failed to ${response} ready check`, error)
  }
}

const cancelAutoAccept = async () => {
  try {
    await agf.cancelAutoAccept()
  } catch (error) {
    logger.warn(componentName, 'Failed to cancel auto-accept', error)
  }
}
</script>

<style scoped>
@reference '@renderer-shared/assets/css/tailwind.css';

.ready-check-overlay {
  @apply border-la-line/12 bg-la-card/90 flex h-full min-h-0 flex-1 items-center justify-between gap-3 border-t px-3 py-2.5;
}
</style>
