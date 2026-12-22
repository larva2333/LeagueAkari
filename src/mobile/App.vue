<template>
  <main class="mobile-app">
    <div
      v-if="view && snapshot && (view.loading || busy)"
      class="loading-bar"
      role="status"
      :aria-label="t('lanMobile.phone.loading')"
    />
    <header class="topbar">
      <div class="brand">
        <img src="/assets/app-icon.png" class="brand-icon" alt="" />
        League Akari <span>{{ t('lanMobile.phone.title') }}</span>
      </div>
      <div class="connection-badges">
        <span :class="{ connected: snapshot?.connected }">{{
          t(
            snapshot?.connected
              ? 'lanMobile.phone.clientConnected'
              : 'lanMobile.phone.clientDisconnected'
          )
        }}</span><span :class="{ connected: synchronized }">{{
          t(synchronized ? 'lanMobile.phone.synchronized' : 'lanMobile.phone.reconnecting')
        }}</span>
      </div>
    </header>
    <div v-if="connectionError" class="connection-warning" role="status">
      <p>{{ t('lanMobile.phone.offline') }}</p>
      <button class="secondary-button" @click="connect">
        {{ t('lanMobile.phone.reconnect') }}
      </button>
    </div>
    <template v-if="view && snapshot">
      <section class="controls data-card">
        <div class="primary-controls">
          <MobileSelect
            :value="view.source"
            :options="view.filters.sources"
            :disabled="disabled"
            :aria-label="t('lanMobile.phone.source')"
            @change="changeSource"
          />
          <MobileSelect
            :value="view.mode"
            :options="view.filters.modes"
            :disabled="disabled"
            :aria-label="t('lanMobile.phone.mode')"
            @change="changeMode"
          />
          <button
            type="button"
            class="secondary-button champions-button"
            :disabled="disabled"
            @click="
              handleCommand({
                type: 'tab',
                value: view.tab === 'champions' && view.champion ? 'champion' : 'champions'
              })
            "
          >
            {{
              t(
                view.tab === 'champions' && view.champion
                  ? 'lanMobile.phone.currentChampion'
                  : 'lanMobile.phone.champions'
              )
            }}
          </button>
          <button
            type="button"
            class="icon-button refresh-button"
            :disabled="disabled"
            :aria-label="t('lanMobile.phone.refresh')"
            @click="handleCommand({ type: 'refresh' })"
          >
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path
                d="M20 12A8 8 0 1 1 17.66 6.34M20 4V9H15"
                stroke="currentColor"
                stroke-width="2.1"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        </div>
        <div v-if="filterRows.length" class="filter-summary">
          <span>{{ filterSummary }}</span>
          <button
            type="button"
            class="filter-toggle"
            :aria-expanded="filtersExpanded"
            aria-controls="mobile-filter-controls"
            @click="filtersExpanded = !filtersExpanded"
          >
            {{ t('lanMobile.phone.filters') }} {{ filtersExpanded ? '▴' : '▾' }}
          </button>
        </div>
        <div
          v-if="filterRows.length && filtersExpanded"
          id="mobile-filter-controls"
          class="filter-controls"
        >
          <div v-for="row in filterRows" :key="row.type" class="filter-field">
            <span>{{ row.label }}</span>
            <MobileSelect
              :value="row.value"
              :options="row.options"
              :disabled="disabled"
              :aria-label="row.label"
              @change="changeFilter(row.type, $event)"
            />
          </div>
        </div>
        <div v-if="view.source !== view.effectiveSource && view.effectiveSource" class="muted">
          {{ t('lanMobile.phone.effectiveSource', { source: view.effectiveSource }) }}
        </div>
      </section>
      <div v-if="view.unavailable" class="empty-state">
        {{ t('lanMobile.phone.dataUnavailable') }}
      </div>
      <template v-else-if="view.tab === 'champions'">
        <nav v-if="view.augments.length" class="section-nav">
          <button
            :class="{ selected: overviewSection === 'champions' }"
            @click="overviewSection = 'champions'"
          >
            {{ t('lanMobile.phone.champions') }}</button><button
            :class="{ selected: overviewSection === 'augments' }"
            @click="overviewSection = 'augments'"
          >
            {{ t('lanMobile.phone.section.augments') }}
          </button>
        </nav>
        <section v-if="overviewSection === 'augments' && view.augments.length" class="data-card">
          <AugmentGrid :augments="view.augments" @inspect="inspected = $event" />
        </section>
        <template v-else>
          <input
            v-model="championSearch"
            type="search"
            class="champion-search"
            :placeholder="t('lanMobile.phone.searchChampion')"
            :aria-label="t('lanMobile.phone.searchChampion')"
          />
          <div class="champion-grid">
            <button
              v-for="champion in visibleChampions"
              :key="champion.id"
              class="champion-tile"
              :disabled="disabled"
              @click="handleCommand({ type: 'champion', value: champion.id })"
            >
              <span class="ranked-icon"
                ><MobileIcon :resource="champion" /><span
                  v-if="champion.rank"
                  class="rank-badge"
                  >#{{ champion.rank }}</span
                ></span
              ><span>{{ champion.name }}</span>
            </button>
          </div>
          <div v-if="!visibleChampions.length && !view.loading" class="empty-state">
            {{ t('lanMobile.phone.empty') }}
          </div>
        </template>
      </template>
      <ChampionDetails
        v-else-if="view.champion"
        :view="view"
        :snapshot="snapshot"
        :disabled="disabled"
        @command="handleCommand"
        @inspect="inspected = $event"
      />
      <div v-else class="empty-state">
        {{ t(view.loading ? 'lanMobile.phone.loading' : 'lanMobile.phone.empty') }}
      </div>
    </template>
    <div v-else-if="!connectionError" class="empty-state">
      {{ t(snapshot ? 'lanMobile.phone.waitingForDesktop' : 'lanMobile.phone.connecting') }}
    </div>
    <ResourceDetails :resources="inspected" @close="inspected = null" />
    <div v-if="toast" class="toast" :class="{ 'toast-error': toast.error }" role="status">
      {{ toast.text }}
    </div>
  </main>
</template>

<script setup lang="ts">
import type {
  ChampionDataMode,
  ChampionDataPosition,
  LanMobileCommand,
  MobileResource
} from '@shared/lan-mobile'
import type { ChampionDataSourceId } from '@shared/types/champion-data'
import i18next from 'i18next'
import { useTranslation } from 'i18next-vue'
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'

import AugmentGrid from './components/AugmentGrid.vue'
import ChampionDetails from './components/ChampionDetails.vue'
import MobileIcon from './components/MobileIcon.vue'
import MobileSelect from './components/MobileSelect.vue'
import ResourceDetails from './components/ResourceDetails.vue'
import { useMobileConnection } from './connection'

const { t } = useTranslation()
const { snapshot, synchronized, busy, connectionError, connect, sendCommand } =
  useMobileConnection()
const view = computed(() => snapshot.value?.view)
const disabled = computed(() => !synchronized.value || busy.value || !!view.value?.loading)
const championSearch = ref('')
const filtersExpanded = ref(false)
const overviewSection = ref<'champions' | 'augments'>('champions')
const inspected = ref<MobileResource[] | null>(null)
const toast = ref<{ text: string; error: boolean } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null
let historyInitialized = false
let lastHistoryKey: string | null = null
let pendingHistoryKey: string | null = null

const getRouteState = (tab: 'champions' | 'champion', championId: number | null) =>
  tab === 'champion' && championId
    ? { key: `champion:${championId}`, hash: `#champion=${championId}`, tab, championId }
    : { key: 'champions', hash: '#champions', tab: 'champions' as const, championId: null }

const parseHashRoute = (hash: string): { key: string; tab: 'champions' | 'champion'; championId: number | null } | null => {
  if (hash === '#champions') {
    return { key: 'champions', tab: 'champions', championId: null }
  }
  const match = /^#champion=(\d+)$/.exec(hash)
  if (match) {
    const championId = Number(match[1])
    if (Number.isInteger(championId) && championId > 0) {
      return { key: `champion:${championId}`, tab: 'champion', championId }
    }
  }
  return null
}

const syncHistoryFromView = (tab: 'champions' | 'champion', championId: number | null) => {
  const next = getRouteState(tab, championId)
  if (!historyInitialized) {
    historyInitialized = true
    lastHistoryKey = next.key
    window.history.replaceState(
      { akariRoute: true, canGoBack: false, tab: next.tab, championId: next.championId },
      '',
      next.hash
    )
    return
  }
  if (pendingHistoryKey !== null) {
    if (next.key === pendingHistoryKey) {
      lastHistoryKey = next.key
      pendingHistoryKey = null
    }
    return
  }
  if (next.key === lastHistoryKey) {
    return
  }
  lastHistoryKey = next.key
  window.history.pushState(
    { akariRoute: true, canGoBack: true, tab: next.tab, championId: next.championId },
    '',
    next.hash
  )
}

const handlePopState = (event: PopStateEvent) => {
  const state = event.state as { tab?: 'champions' | 'champion'; championId?: number | null } | null
  const target =
    state?.tab === 'champions' || state?.tab === 'champion'
      ? getRouteState(state.tab, state.championId ?? null)
      : parseHashRoute(window.location.hash)
  if (!target || !view.value) return

  const current = getRouteState(view.value.tab, view.value.championId)
  if (target.key === current.key) {
    lastHistoryKey = target.key
    pendingHistoryKey = null
    return
  }

  pendingHistoryKey = target.key
  lastHistoryKey = target.key
  if (target.tab === 'champions') {
    void sendCommand({ type: 'tab', value: 'champions' })
  } else if (target.championId) {
    void sendCommand({ type: 'champion', value: target.championId })
  }
}

const visibleChampions = computed(() => {
  const query = championSearch.value.trim().toLowerCase()
  return (view.value?.champions ?? []).filter(
    (champion) =>
      !query ||
      [champion.name, ...champion.searchKeywords].some((value) =>
        value.toLowerCase().includes(query)
      )
  )
})
const filterRows = computed(() => {
  const value = view.value
  if (!value) return []
  return [
    { type: 'region' as const, value: value.region, options: value.filters.regions },
    { type: 'tier' as const, value: value.tier, options: value.filters.tiers },
    { type: 'patch' as const, value: value.patch ?? '', options: value.filters.patches },
    { type: 'position' as const, value: value.position, options: value.filters.positions }
  ]
    .filter((row) => row.options.length)
    .map((row) => ({ ...row, label: t(`lanMobile.phone.${row.type}`) }))
})
const filterSummary = computed(() =>
  filterRows.value
    .map((row) => row.options.find((option) => option.value === row.value)?.label)
    .filter(Boolean)
    .join(' · ')
)

watch(
  () => view.value?.locale,
  (locale) => {
    if (locale) void i18next.changeLanguage(locale.startsWith('zh') ? 'zh-CN' : 'en')
  }
)
watch(
  () => [view.value?.championId, view.value?.mode, view.value?.tab],
  () => {
    inspected.value = null
  }
)
watch(
  () => (view.value ? [view.value.tab, view.value.championId] as const : null),
  (route) => {
    if (route) {
      syncHistoryFromView(route[0], route[1])
    }
  },
  { immediate: true }
)
const handleCommand = async (command: LanMobileCommand) => {
  if (disabled.value) return
  const result = await sendCommand(command)
  if (!result.ok || command.type === 'apply') {
    if (toastTimer) clearTimeout(toastTimer)
    toast.value = {
      text: result.ok ? t('lanMobile.phone.applied') : t(`lanMobile.errors.${result.reason}`),
      error: !result.ok
    }
    toastTimer = setTimeout(() => {
      toast.value = null
    }, 5_000)
  }
}
const changeSource = (value: string) =>
  handleCommand({ type: 'source', value: value as ChampionDataSourceId })
const changeMode = (value: string) =>
  handleCommand({ type: 'mode', value: value as ChampionDataMode })
const changeFilter = (type: 'region' | 'tier' | 'patch' | 'position', value: string) =>
  type === 'position'
    ? handleCommand({ type, value: value as ChampionDataPosition })
    : handleCommand({ type, value })
onMounted(() => {
  window.addEventListener('popstate', handlePopState)
})
onScopeDispose(() => {
  if (toastTimer) clearTimeout(toastTimer)
  window.removeEventListener('popstate', handlePopState)
})
</script>
