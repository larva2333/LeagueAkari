<template>
  <SettingsSection
    :title="t('toolkit.claim.luckyPoro.title')"
    :footer="t('toolkit.claim.luckyPoro.hint')"
  >
    <div class="flex flex-col gap-3 p-3">
      <div class="flex flex-wrap items-center gap-2">
        <NButton
          v-if="!ams.luckyPoroState.running"
          size="small"
          type="primary"
          secondary
          :disabled="!lcs.isConnected || enabledIds.length === 0"
          @click="handleStart"
        >
          {{ t('toolkit.claim.luckyPoro.claimButton', { count: enabledIds.length }) }}
        </NButton>
        <NButton v-else size="small" type="warning" secondary @click="handleStop">
          {{ t('toolkit.claim.luckyPoro.stopButton') }}
        </NButton>

        <div class="text-la-fg/70 flex items-center gap-1.5 text-xs">
          <span>{{ t('toolkit.claim.luckyPoro.redeemsPerShard') }}</span>
          <NInputNumber
            :value="ams.settings.luckyPoroSettings.redeemsPerShard"
            size="tiny"
            class="stepper-only w-20"
            :min="1"
            :max="2"
            :step="1"
            :keyboard="{ ArrowUp: false, ArrowDown: false }"
            :input-props="{ tabindex: -1, inputmode: 'none' }"
            :disabled="ams.luckyPoroState.running"
            @update:value="handleUpdateRepeats"
          />
        </div>

        <div class="ml-auto flex items-center gap-1">
          <NButton
            size="tiny"
            quaternary
            :disabled="ams.luckyPoroState.running"
            @click="handleSelectFirstScreen"
          >
            {{ t('toolkit.claim.luckyPoro.selectFirstScreen') }}
          </NButton>
          <NButton
            size="tiny"
            quaternary
            :disabled="ams.luckyPoroState.running"
            @click="handleSelectAll"
          >
            {{ t('toolkit.claim.luckyPoro.selectAll') }}
          </NButton>
          <NButton
            size="tiny"
            quaternary
            :disabled="ams.luckyPoroState.running"
            @click="handleClear"
          >
            {{ t('toolkit.claim.luckyPoro.clear') }}
          </NButton>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div
          v-for="shard of LUCKY_PORO_SHARDS"
          :key="shard.id"
          role="checkbox"
          tabindex="0"
          :aria-checked="enabledSet.has(shard.id)"
          class="border-la-line/16 hover:bg-la-tint/8 flex cursor-pointer items-center gap-2 rounded border border-solid px-2 py-1.5 transition-colors"
          :class="[
            enabledSet.has(shard.id) ? 'border-la-accent/60 bg-la-accent/8' : 'bg-la-card/50',
            ams.luckyPoroState.running ? 'pointer-events-none opacity-65' : ''
          ]"
          @click="handleToggleShard(shard.id)"
          @keydown.enter.prevent="handleToggleShard(shard.id)"
          @keydown.space.prevent="handleToggleShard(shard.id)"
        >
          <NCheckbox
            :checked="enabledSet.has(shard.id)"
            size="small"
            class="pointer-events-none shrink-0"
          />
          <ChampionIcon
            :champion-id="shard.championId"
            class="border-la-line/20 size-7 shrink-0 rounded-sm border border-solid"
          />
          <div class="flex min-w-0 flex-col leading-tight">
            <span class="truncate text-xs font-medium">
              {{ resources.champions.name(shard.championId) }}
            </span>
            <span class="text-la-fg/45 text-[10px]">
              {{
                shard.firstScreen
                  ? t('toolkit.claim.luckyPoro.firstScreen')
                  : t('toolkit.claim.luckyPoro.scrollNeeded')
              }}
            </span>
          </div>
        </div>
      </div>

      <div v-if="ams.luckyPoroState.statusText" class="text-la-fg/65 text-xs">
        {{ ams.luckyPoroState.statusText }}
      </div>
    </div>
  </SettingsSection>
</template>

<script setup lang="ts">
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { useInstance } from '@renderer-shared/shards'
import { AutoMiscRenderer } from '@renderer-shared/shards/auto-misc'
import { useAutoMiscStore } from '@renderer-shared/shards/auto-misc/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import {
  DEFAULT_LUCKY_PORO_SHARD_IDS,
  LUCKY_PORO_SHARDS,
  type LuckyPoroShardId
} from '@shared/shards/auto-misc'
import { useTranslation } from 'i18next-vue'
import { NButton, NCheckbox, NInputNumber, useMessage } from 'naive-ui'
import { computed } from 'vue'

const { t } = useTranslation()
const message = useMessage()
const resources = useAkariResourceProvider()
const lcs = useLeagueClientStore()
const ams = useAutoMiscStore()
const am = useInstance(AutoMiscRenderer)

const enabledIds = computed(() => ams.settings.luckyPoroSettings.enabledShardIds)
const enabledSet = computed(() => new Set(enabledIds.value))

const saveSettings = (nextIds: LuckyPoroShardId[], nextRepeats?: number) => {
  const redeemsPerShard = Math.max(
    1,
    Math.min(2, Math.floor(nextRepeats ?? ams.settings.luckyPoroSettings.redeemsPerShard ?? 2))
  )
  void am.setLuckyPoroSettings({
    enabledShardIds: [...nextIds],
    redeemsPerShard
  })
}

const handleToggleShard = (id: LuckyPoroShardId) => {
  if (ams.luckyPoroState.running) {
    return
  }

  const next = new Set(enabledIds.value)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }

  const ordered = LUCKY_PORO_SHARDS.map((shard) => shard.id).filter((shardId) => next.has(shardId))
  saveSettings(ordered)
}

const handleUpdateRepeats = (value: number | null) => {
  if (value === null) {
    return
  }

  saveSettings(enabledIds.value, value)
}

const handleSelectFirstScreen = () => {
  saveSettings([...DEFAULT_LUCKY_PORO_SHARD_IDS])
}

const handleSelectAll = () => {
  saveSettings(LUCKY_PORO_SHARDS.map((shard) => shard.id))
}

const handleClear = () => {
  saveSettings([])
}

const handleStart = async () => {
  const res = await am.startLuckyPoroClaim()
  if (res.result === 'failed') {
    message.warning(() =>
      t('toolkit.claim.luckyPoro.failedMessage', { reason: res.reason ?? 'unknown' })
    )
  }
}

const handleStop = async () => {
  await am.stopLuckyPoroClaim()
}
</script>

<style scoped>
.stepper-only :deep(.n-input__input-el) {
  pointer-events: none;
  user-select: none;
  caret-color: transparent;
}
</style>
