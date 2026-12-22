<template>
  <Transition name="resource-modal">
    <div
      v-if="resources && resources.length"
      class="resource-overlay"
      role="dialog"
      aria-modal="true"
      :aria-label="t('lanMobile.phone.details')"
      @click.self="$emit('close')"
    >
      <div class="resource-dialog">
        <div class="dialog-heading">
          <h2>{{ t('lanMobile.phone.details') }}</h2>
          <button
            type="button"
            class="icon-button"
            :aria-label="t('lanMobile.phone.close')"
            @click="$emit('close')"
          >
            ×
          </button>
        </div>
        <article
          v-for="(resource, index) in displayedResources"
          :key="`${resource.id}-${index}`"
          class="resource-description"
        >
          <div class="resource-description-heading">
            <MobileIcon :resource="resource" eager />
            <h3>{{ resource.name }}</h3>
          </div>
          <p>{{ resource.description || t('lanMobile.phone.noDescription') }}</p>
        </article>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import type { MobileResource } from '@shared/lan-mobile'
import { useTranslation } from 'i18next-vue'
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'

import MobileIcon from './MobileIcon.vue'

const props = defineProps<{ resources: MobileResource[] | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useTranslation()
const lastResources = ref<MobileResource[]>([])
const displayedResources = computed(() =>
  props.resources && props.resources.length ? props.resources : lastResources.value
)
watch(
  () => props.resources,
  (value) => {
    if (value && value.length) lastResources.value = value
  },
  { immediate: true }
)
const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && props.resources?.length) {
    emit('close')
  }
}
onMounted(() => window.addEventListener('keydown', handleKeydown))
onScopeDispose(() => window.removeEventListener('keydown', handleKeydown))
</script>
