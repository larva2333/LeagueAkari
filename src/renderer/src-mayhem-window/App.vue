<template>
  <NConfigProvider :theme="darkTheme" abstract>
    <SetupInAppScope />
    <AkariResourceProvider :value="resources">
      <OfferCards v-if="cards.length" :cards="cards" />
      <EquipmentPanel
        v-if="store.shopOpen && !cards.length && store.settings.shop.tabs.length"
        :shop="shop"
        :owned="selection.ids"
        :destiny="destiny"
        :destiny-source="destinySource"
        :loading="loading"
        @layout="updateShop"
      />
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
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { SetupInAppScope } from '@renderer-shared/shards/setup-in-app-scope/setup-in-app-scope-component'
import { WindowManagerRenderer } from '@renderer-shared/shards/window-manager'
import { useMayhemWindowStore } from '@renderer-shared/shards/window-manager/store'
import { useMayhemRecommendations } from '@secondary-window/activity/champion-bench/mayhem/useMayhemRecommendations'
import type { MayhemShopBounds } from '@shared/shards/window-manager'
import { NConfigProvider, darkTheme } from 'naive-ui'
import { computed, shallowRef, watch } from 'vue'

import EquipmentPanel from './EquipmentPanel.vue'
import OfferCards from './OfferCards.vue'
import {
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
