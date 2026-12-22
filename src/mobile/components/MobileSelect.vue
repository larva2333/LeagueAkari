<template>
  <div ref="rootEl" class="mobile-select" :class="{ 'mobile-select--open': open }">
    <button
      type="button"
      class="mobile-select__trigger"
      :disabled="disabled"
      :aria-label="ariaLabel"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggle"
      @keydown.escape="close"
    >
      <span class="mobile-select__label">{{ selectedLabel }}</span>
      <svg
        class="mobile-select__arrow"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M4 6L8 10L12 6"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
    <div v-if="open" class="mobile-select__menu" role="listbox" :aria-label="ariaLabel">
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        class="mobile-select__option"
        :class="{ 'is-selected': option.value === value }"
        role="option"
        :aria-selected="option.value === value"
        :disabled="option.disabled"
        @click="select(option.value)"
      >
        <span>{{ option.label }}</span>
        <span v-if="option.value === value" class="mobile-select__check" aria-hidden="true">✓</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export interface MobileSelectOption {
  label: string
  value: string
  disabled?: boolean
}

const props = defineProps<{
  value: string
  options: MobileSelectOption[]
  disabled?: boolean
  ariaLabel?: string
}>()

const emit = defineEmits<{
  change: [value: string]
}>()

const rootEl = ref<HTMLElement | null>(null)
const open = ref(false)

const selectedLabel = computed(
  () => props.options.find((option) => option.value === props.value)?.label ?? props.value
)

const close = () => {
  open.value = false
}

const toggle = () => {
  if (props.disabled) return
  open.value = !open.value
}

const select = (nextValue: string) => {
  open.value = false
  if (nextValue !== props.value) {
    emit('change', nextValue)
  }
}

const onDocumentPointerDown = (event: PointerEvent) => {
  if (!open.value) return
  const target = event.target as Node | null
  if (target && rootEl.value?.contains(target)) return
  open.value = false
}

const onDocumentKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && open.value) {
    open.value = false
  }
}

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) open.value = false
  }
)

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeyDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeyDown)
})
</script>
