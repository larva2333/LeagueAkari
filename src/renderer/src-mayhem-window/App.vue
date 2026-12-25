<template>
  <NConfigProvider :theme="darkTheme" abstract>
    <SetupInAppScope />
    <AkariResourceProvider :value="resources">
      <OfferCards v-if="cards.length" :cards="cards" />
      <EquipmentPanel
        v-if="
          store.shopOpen && !cards.length && (store.settings.shop.tabs.length || archmageSelected)
        "
        :shop="shop"
        :owned="selection.ids"
        :destiny="destiny"
        :destiny-source="destinySource"
        :loading="loading"
        :archmage-selected="archmageSelected"
        :archmage-plan="archmagePlan"
        :archmage-loading="archmageLoading"
        :archmage-error="archmageError"
        @layout="updateShop"
        @refresh-archmage="() => loadArchmage(true)"
      />
      <PremadeOverlay v-if="store.tabOpen && !store.shopOpen && !cards.length" />
    </AkariResourceProvider>
  </NConfigProvider>
</template>

<script setup lang="ts">
import { useColorThemeAttr } from '@renderer-shared/composables/useColorThemeAttr'
import {
  AkariResourceProvider,
  createAkariResourceProvider
} from '@renderer-shared/providers/akari-resource'
import { useInstance } from '@renderer-shared/shards'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { useExtraAssetsStore } from '@renderer-shared/shards/extra-assets/store'
import { LeagueClientRenderer } from '@renderer-shared/shards/league-client'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { SetupInAppScope } from '@renderer-shared/shards/setup-in-app-scope/setup-in-app-scope-component'
import { WindowManagerRenderer } from '@renderer-shared/shards/window-manager'
import { useMayhemWindowStore } from '@renderer-shared/shards/window-manager/store'
import { useMayhemRecommendations } from '@secondary-window/activity/champion-bench/mayhem/useMayhemRecommendations'
import type { MayhemShopBounds } from '@shared/shards/window-manager'
import { NConfigProvider, darkTheme } from 'naive-ui'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'

import { type ArchmagePlan, loadArchmagePlan } from './archmage'
import EquipmentPanel from './EquipmentPanel.vue'
import OfferCards from './OfferCards.vue'
import PremadeOverlay from './premade/PremadeOverlay.vue'
import {
  ARCHMAGE_ID,
  DESTINY_ID,
  type Selection,
  matchOffer,
  readOwned,
  recordChoice,
  scoreOffer
} from './offer'

const app = useAppCommonStore()
useColorThemeAttr(() => app.resolvedTheme)
const resources = createAkariResourceProvider()
const store = useMayhemWindowStore()
const wm = useInstance(WindowManagerRenderer)
const leagueClient = useInstance(LeagueClientRenderer)
const league = useLeagueClientStore()
const extra = useExtraAssetsStore()
const band = computed(() => (store.settings.band === 'all' ? null : store.settings.band))
const { recommendations, baselines, stages, shop, destiny, destinySource, loadDestiny, loading } =
  useMayhemRecommendations(
    computed(() => store.championId),
    band
  )

const catalog = computed(() => {
  const names = Object.values(extra.kiwiAugmentsMap).flatMap((item) =>
    [item.name_cn, item.name_en]
      .filter(Boolean)
      .map((name) => ({ id: Number(item.augmentID), name }))
  )
  for (const item of Object.values(league.gameData.augments)) {
    if (item.id >= 1000 && item.nameTRA) names.push({ id: item.id, name: item.nameTRA })
  }
  return names
})

const offer = computed(() => (store.shopOpen ? [] : matchOffer(store.titles, catalog.value)))
const selection = shallowRef<Selection>({ ids: [], rounds: 0 })
const cards = computed(() =>
  scoreOffer(
    offer.value,
    recommendations.value,
    selection.value,
    baselines.value,
    stages.value,
    resources.augments.rarities
  )
)
const destinySelected = computed(() => selection.value.ids.includes(DESTINY_ID))
const archmageSelected = computed(() => selection.value.ids.includes(ARCHMAGE_ID))
const archmagePlan = shallowRef<ArchmagePlan | null>(null)
const archmageLoading = ref(false)
const archmageError = ref(false)
let archmageRequest: AbortController | undefined

const loadArchmage = async (force = false) => {
  const championId = store.championId
  if (championId <= 0) {
    archmagePlan.value = null
    return
  }

  archmageRequest?.abort()
  const request = new AbortController()
  archmageRequest = request
  archmageLoading.value = true
  archmageError.value = false

  try {
    const plan = await loadArchmagePlan({
      championId,
      locale: app.settings.locale,
      force,
      signal: request.signal,
      getLcuChampDetails: league.isConnected
        ? (id, signal) =>
            leagueClient.api.gameData.getChampDetails(id, { signal }).then((r) => r.data)
        : undefined
    })

    if (!request.signal.aborted && store.championId === championId) {
      archmagePlan.value = plan
    }
  } catch {
    if (!request.signal.aborted) {
      archmageError.value = true
    }
  } finally {
    if (archmageRequest === request) {
      archmageRequest = undefined
      archmageLoading.value = false
    }
  }
}

onBeforeUnmount(() => archmageRequest?.abort())

// The helper can report the shop opening before it clears the previous card titles.
watch(offer, (current, previous) => {
  const id = previous[store.clicked]
  if (current.length || !id) return
  selection.value = recordChoice(selection.value, id)
})

watch(
  [() => store.owned, () => resources.augments.rarities],
  ([owned, rarities]) => {
    selection.value = readOwned(selection.value, owned, rarities)
  },
  { immediate: true }
)

watch(
  [band, destinySelected, () => store.shopOpen],
  ([, selected]) => {
    if (selected) void loadDestiny()
  },
  { immediate: true }
)

watch(
  [() => store.championId, () => app.settings.locale, archmageSelected, () => store.shopOpen],
  ([championId, locale], previous) => {
    const prevChampionId = previous?.[0]
    const prevLocale = previous?.[1]

    if (previous && (championId !== prevChampionId || locale !== prevLocale)) {
      archmagePlan.value = null
      archmageError.value = false
    }

    if (
      archmageSelected.value &&
      championId > 0 &&
      !archmageLoading.value &&
      (!archmagePlan.value || championId !== prevChampionId || locale !== prevLocale)
    ) {
      void loadArchmage(false)
    }
  },
  { immediate: true }
)

let shopBounds: MayhemShopBounds | null = null
const updateShop = (bounds: MayhemShopBounds | null) => {
  shopBounds = bounds
  void wm.mayhemWindow.layout(false, 0, shopBounds)
}
</script>

<style>
html,
body,
#app {
  margin: 0;
  background: transparent;
  overflow: hidden;
  user-select: none;
  font-family: 'Segoe UI', 'Microsoft YaHei', sans-serif;
}
</style>
