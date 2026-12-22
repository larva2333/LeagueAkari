<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    class="block shrink-0"
    :width="size"
    :height="size"
    aria-hidden="true"
  >
    <template v-if="name === 'collapse'">
      <path d="M6.5 14.5L12 9l5.5 5.5" />
    </template>

    <template v-else-if="name === 'expand'">
      <path d="M6.5 9.5L12 15l5.5-5.5" />
    </template>

    <template v-else-if="name === 'attach'">
      <rect x="4.5" y="4.5" width="10.5" height="10.5" rx="2" />
      <path d="M9 19.5h8a2.5 2.5 0 0 0 2.5-2.5V9" />
    </template>

    <template v-else-if="name === 'detach'">
      <rect x="4.5" y="4.5" width="10.5" height="10.5" rx="2" fill="currentColor" fill-opacity="0.22" />
      <rect x="9" y="9" width="10.5" height="10.5" rx="2" fill="currentColor" fill-opacity="0.22" />
    </template>

    <template v-else-if="name === 'mobile'">
      <rect x="7" y="4.25" width="10" height="15.5" rx="2.25" />
      <path d="M10.5 16.75h3" />
    </template>

    <template v-else-if="name === 'pin'">
      <path d="M14.5 4.5l5 5-2 1-3 3 .5 3-3-3-4.5 4.5-.5-.5 4.5-4.5-3-3 3 .5 3-3z" />
    </template>

    <template v-else-if="name === 'pinned'">
      <path
        d="M14.5 4.5l5 5-2 1-3 3 .5 3-3-3-4.5 4.5-.5-.5 4.5-4.5-3-3 3 .5 3-3z"
        fill="currentColor"
        fill-opacity="0.28"
      />
    </template>

    <template v-else-if="name === 'settings'">
      <g transform="translate(12 12) scale(0.76) translate(-12 -12)" stroke-width="2.3">
        <circle cx="12" cy="12" r="3" />
        <path
          d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        />
      </g>
    </template>

    <template v-else-if="name === 'minimize'">
      <path d="M6.5 12h11" />
    </template>

    <template v-else-if="name === 'close'">
      <path d="M6.75 6.75l10.5 10.5M17.25 6.75l-10.5 10.5" />
    </template>
  </svg>
</template>

<script setup lang="ts">
export type SecondaryTitlebarIconName =
  | 'collapse'
  | 'expand'
  | 'attach'
  | 'detach'
  | 'mobile'
  | 'pin'
  | 'pinned'
  | 'settings'
  | 'minimize'
  | 'close'

const { size = 16 } = defineProps<{
  name: SecondaryTitlebarIconName
  size?: number
}>()
</script>
