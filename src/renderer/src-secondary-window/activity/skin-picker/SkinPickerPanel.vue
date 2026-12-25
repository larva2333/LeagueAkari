<template>
  <template v-if="skins.length">
    <div v-if="compact" ref="compactRoot" class="flex min-w-0 items-center gap-1">
      <SkinScrollRow
        compact
        class="min-w-0 flex-1"
        :selected-id="selection?.selectedSkinId"
        @wheel.exact="openSkinId = null"
      >
        <SkinPickerItem
          v-for="skin in skins"
          :key="skin.id"
          compact
          :skin="skin"
          :selected-id="selection?.selectedSkinId"
          :disabled="isApplying || !selection || selection.skinSelectionDisabled"
          :max-width="Math.max(compactWidth, 240)"
          :open="openSkinId === skin.id"
          @update:open="setOpen(skin.id, $event)"
          @select="applySkin"
        />
      </SkinScrollRow>
      <NSpin v-if="isApplying" :size="12" class="shrink-0" />
    </div>
    <SkinPicker
      v-else
      :champion-name="championName"
      :skins="skins"
      :selected-id="selection?.selectedSkinId"
      :applying="isApplying"
      :disabled="!selection || selection.skinSelectionDisabled"
      @select="applySkin"
    />
  </template>
</template>

<script setup lang="ts">
import { useComponentName } from '@renderer-shared/composables/useComponentName'
import { useInstance } from '@renderer-shared/shards'
import { LeagueClientRenderer } from '@renderer-shared/shards/league-client'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { LoggerRenderer } from '@renderer-shared/shards/logger'
import type { CarouselSkins } from '@shared/types/league-client/champ-select'
import type { ChampDetails } from '@shared/types/league-client/game-data'
import { INLINE_SKIN_PICKER_KEY } from '@secondary-window/components/champion-tab/inline-skin-picker'
import { useElementSize } from '@vueuse/core'
import { useTranslation } from 'i18next-vue'
import { NSpin, useMessage } from 'naive-ui'
import {
  computed,
  inject,
  onMounted,
  ref,
  shallowReactive,
  shallowRef,
  useTemplateRef,
  watch
} from 'vue'

import SkinPicker from './SkinPicker.vue'
import SkinPickerItem from './SkinPickerItem.vue'
import SkinScrollRow from './SkinScrollRow.vue'
import type { SkinOption } from './types'

const { compact = false } = defineProps<{ compact?: boolean }>()

const { t } = useTranslation()
const message = useMessage()
const componentName = useComponentName()

const lcs = useLeagueClientStore()
const lc = useInstance(LeagueClientRenderer)
const logger = useInstance(LoggerRenderer)
const inlineSkin = inject(INLINE_SKIN_PICKER_KEY, null)

const carousel = shallowRef<CarouselSkins[]>()
const catalog = shallowReactive(new Map<number, ChampDetails>())
const isApplying = ref(false)
const openSkinId = ref<number | null>(null)
const compactRoot = useTemplateRef('compactRoot')
const { width: compactWidth } = useElementSize(compactRoot)

const setOpen = (id: number, open: boolean) => {
  if (open) {
    openSkinId.value = id
  } else if (openSkinId.value === id) {
    openSkinId.value = null
  }
}

const championId = computed(() => carousel.value?.[0]?.championId ?? 0)
const details = computed(() => catalog.get(championId.value))
const selection = computed(() => {
  const info = lcs.champSelect.skinSelectorInfo
  return info?.selectedChampionId === championId.value ? info : null
})

const championName = computed(() => {
  if (details.value) {
    // Tencent's localized champion data puts the personal name in title.
    return lcs.auth?.region === 'TENCENT' ? details.value.title : details.value.name
  }

  return selection.value?.championName || lcs.gameData.champions[championId.value]?.name || ''
})

const skins = computed<SkinOption[]>(() => {
  const options: SkinOption[] = []

  for (const skin of carousel.value ?? []) {
    if (!skin.unlocked) {
      continue
    }

    const localized = details.value?.skins.find((item) => item.id === skin.id)
    const name = localized?.name || skin.name
    const chromas = skin.childSkins
      .filter((item) => item.unlocked && !item.disabled)
      .map((item) => {
        const fullName = localized?.chromas?.find((chroma) => chroma.id === item.id)?.name
        const shortName = fullName?.startsWith(name) ? fullName.slice(name.length).trim() : fullName

        return {
          id: item.id,
          name: shortName || item.shortName || item.name,
          image: item.chromaPreviewPath || item.tilePath,
          color: item.colors[0]
        }
      })

    if (!skin.disabled || chromas.length) {
      options.push({ id: skin.id, name, image: skin.tilePath, disabled: skin.disabled, chromas })
    }
  }

  return options
})

const resolveSkinSplashPath = (skinId?: number | null) => {
  if (!skinId || !carousel.value) {
    return null
  }

  for (const skin of carousel.value) {
    if (skin.id === skinId) {
      return skin.splashPath || null
    }

    const chroma = skin.childSkins.find((item) => item.id === skinId)
    if (chroma) {
      return chroma.splashPath || skin.splashPath || null
    }
  }

  return null
}

const syncInlineSkinSplash = (skinId?: number | null) => {
  if (!inlineSkin || !championId.value || inlineSkin.championId.value !== championId.value) {
    return
  }

  const splashPath = resolveSkinSplashPath(skinId)
  if (splashPath) {
    inlineSkin.setSplashPath(splashPath)
  }
}

watch(
  [championId, () => selection.value?.selectedSkinId, carousel],
  ([, selectedSkinId]) => {
    syncInlineSkinSplash(selectedSkinId)
  },
  { immediate: true }
)

const applySkin = async (skinId: number) => {
  if (isApplying.value || !selection.value || selection.value.skinSelectionDisabled) {
    return
  }

  isApplying.value = true

  try {
    await lc.api.champSelect.setSkin(skinId)
    syncInlineSkinSplash(skinId)
    message.success(() => t('activity.skinSelection.success'))
  } catch (error) {
    logger.warn(componentName, 'Failed to set champion select skin', error)
    message.warning(() => t('activity.skinSelection.failed'))
  } finally {
    isApplying.value = false
  }
}

lc.onLcuEventVue<CarouselSkins[]>(
  '/lol-champ-select/v1/skin-carousel-skins',
  ({ eventType, data }) => {
    carousel.value = eventType === 'Delete' ? [] : data
  }
)

const loadCarouselSkins = async () => {
  try {
    const { data } = await lc.api.champSelect.getCarouselSkins()
    carousel.value = data
  } catch (error) {
    logger.warn(componentName, 'Failed to initialize skin carousel', error)
  }
}

onMounted(async () => {
  // Opening the panel during champion select can miss the first carousel event.
  const selectedChampion =
    lcs.champSelect.skinSelectorInfo?.selectedChampionId || lcs.champSelect.currentChampion
  if (carousel.value || !selectedChampion) {
    return
  }

  await loadCarouselSkins()
})

watch(
  () => lcs.champSelect.currentChampion,
  (selectedChampion) => {
    if (selectedChampion && selectedChampion > 0 && championId.value !== selectedChampion) {
      void loadCarouselSkins()
    }
  }
)

watch(
  championId,
  async (id, _, onCleanup) => {
    if (!id || catalog.has(id)) {
      return
    }

    const controller = new AbortController()
    const { signal } = controller
    onCleanup(() => controller.abort())

    try {
      const champion = await lc.api.gameData.getChampDetails(id, { signal })
      if (!signal.aborted) {
        catalog.set(id, champion.data)
      }
    } catch (error) {
      if (!signal.aborted) {
        logger.warn(componentName, 'Failed to load localized skin names', error)
      }
    }
  },
  { immediate: true }
)
</script>
