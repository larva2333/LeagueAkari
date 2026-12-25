<template>
  <div
    class="va-shell box-border h-full w-full overflow-hidden select-none"
    :class="[isDocked ? 'va-docked flex items-center justify-center' : 'flex flex-col']"
    @contextmenu.prevent="handleContextMenu"
  >
    <SetupInAppScope />
    <template v-if="isDocked">
      <div
        class="drag-region flex h-full w-full items-center justify-center gap-1.5 px-1.5"
        @pointerdown="handleDragStart"
      >
        <span class="status-dot" :class="statusDotClass"></span>
        <span class="text-la-fg/85 text-[11px]">{{
          t('voiceAssistant.overlay.sendAllShort')
        }}</span>
        <div class="no-drag flex items-center">
          <NSwitch
            size="small"
            :value="vaStore.settings.sendAllChat"
            @update:value="(val) => va.setSendAllChat(val)"
          />
        </div>
      </div>
    </template>

    <template v-else>
      <div
        class="drag-region flex h-7 shrink-0 items-center gap-1 px-2"
        @pointerdown="handleDragStart"
      >
        <div
          class="flex size-5 shrink-0 items-center justify-center rounded-full"
          :class="
            vaStore.listening
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : 'text-la-accent'
          "
        >
          <NIcon :size="14">
            <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="8" y="2.5" width="8" height="11.5" rx="4" fill="currentColor" />
              <path
                d="M4.5 10.75C4.5 14.9 7.86 18.25 12 18.25C16.14 18.25 19.5 14.9 19.5 10.75"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
              <path
                d="M12 18.25V21M8 21H16"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
          </NIcon>
        </div>

        <div class="min-w-0 flex-1 truncate text-xs font-medium" :class="statusTextClass">
          {{ vaStore.statusText }}
        </div>

        <div class="no-drag flex items-center gap-0.5">
          <NButton
            size="tiny"
            quaternary
            circle
            :title="t('voiceAssistant.overlay.settings')"
            @click="openSettings"
          >
            <template #icon>
              <NIcon :size="13"><SettingsOutline /></NIcon>
            </template>
          </NButton>

          <NButton
            size="tiny"
            quaternary
            circle
            :title="
              vaStore.settings.panelExpanded
                ? t('voiceAssistant.overlay.collapse')
                : t('voiceAssistant.overlay.expand')
            "
            @click="toggleExpand"
          >
            <template #icon>
              <NIcon :size="13">
                <ChevronUp v-if="vaStore.settings.panelExpanded" />
                <ChevronDown v-else />
              </NIcon>
            </template>
          </NButton>

          <NButton
            size="tiny"
            quaternary
            circle
            :title="t('voiceAssistant.overlay.hide')"
            @click="hidePanel"
          >
            <template #icon>
              <NIcon :size="13"><Close /></NIcon>
            </template>
          </NButton>
        </div>
      </div>

      <div
        class="drag-region flex h-7 shrink-0 flex-nowrap items-center justify-between gap-2 overflow-hidden px-2.5 pb-0.5 whitespace-nowrap"
        @pointerdown="handleDragStart"
      >
        <div class="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <span class="text-la-fg/80 text-[11px]">{{ t('voiceAssistant.overlay.gameOnly') }}</span>
          <div class="no-drag flex shrink-0 items-center">
            <NSwitch
              size="small"
              :value="vaStore.settings.gameWindowOnly"
              @update:value="(val) => va.setGameWindowOnly(val)"
            />
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <span class="text-la-fg/80 text-[11px]">{{ t('voiceAssistant.overlay.sendAll') }}</span>
          <div class="no-drag flex shrink-0 items-center">
            <NSwitch
              size="small"
              :value="vaStore.settings.sendAllChat"
              @update:value="(val) => va.setSendAllChat(val)"
            />
          </div>
        </div>
      </div>

      <div
        v-if="vaStore.settings.panelExpanded"
        class="no-drag border-la-line/15 mx-2 mb-1.5 flex min-h-0 flex-1 flex-col border-t pt-1.5"
      >
        <div class="flex min-h-0 flex-1 items-start gap-1">
          <NScrollbar class="min-h-0 flex-1" content-style="padding-right: 4px;">
            <div
              class="text-xs leading-snug break-words"
              :class="vaStore.lastReplacedText ? 'text-la-fg' : 'text-la-fg/55 text-[11px]'"
            >
              {{
                vaStore.lastReplacedText ||
                t('voiceAssistant.overlay.idleHint', { key: displayPttKey })
              }}
            </div>
          </NScrollbar>

          <NButton
            size="tiny"
            quaternary
            circle
            class="shrink-0 self-end"
            :disabled="!vaStore.lastReplacedText"
            :title="t('voiceAssistant.overlay.copy')"
            @click="copyLastText"
          >
            <template #icon>
              <NIcon :size="13"><CopyOutline /></NIcon>
            </template>
          </NButton>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useInstance } from '@renderer-shared/shards'
import { SetupInAppScope } from '@renderer-shared/shards/setup-in-app-scope/setup-in-app-scope-component'
import { VoiceAssistantRenderer } from '@renderer-shared/shards/voice-assistant'
import { useVoiceAssistantStore } from '@renderer-shared/shards/voice-assistant/store'
import { useVoiceAssistantWindowStore } from '@renderer-shared/shards/window-manager/store'
import { ChevronDown, ChevronUp, Close, CopyOutline, SettingsOutline } from '@vicons/ionicons5'
import { useTranslation } from 'i18next-vue'
import { NButton, NIcon, NScrollbar, NSwitch } from 'naive-ui'
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'

const PANEL_WIDTH = 224
const PANEL_HEIGHT_EXPANDED = 132
const PANEL_HEIGHT_COLLAPSED = 64
const PANEL_WIDTH_DOCKED = 116
const PANEL_HEIGHT_DOCKED = 34

const { t } = useTranslation()
const va = useInstance(VoiceAssistantRenderer)
const vaStore = useVoiceAssistantStore()
const windowStore = useVoiceAssistantWindowStore()

let dragging = false
let dragPointerId: number | null = null
let dragCaptureElement: HTMLElement | null = null

const stopDrag = () => {
  if (!dragging) {
    return
  }

  dragging = false
  if (dragCaptureElement && dragPointerId !== null) {
    try {
      dragCaptureElement.releasePointerCapture(dragPointerId)
    } catch {
      // Ignore if pointer capture was already released.
    }
  }
  dragCaptureElement = null
  dragPointerId = null

  window.removeEventListener('pointermove', handleDragMove)
  window.removeEventListener('pointerup', stopDrag)
  window.removeEventListener('pointercancel', stopDrag)
  window.removeEventListener('lostpointercapture', stopDrag)
  window.removeEventListener('blur', stopDrag)
  void va.finishPanelDrag()
}

const handleDragMove = (event: PointerEvent) => {
  if (dragging && (event.buttons & 1) === 0) {
    stopDrag()
  }
}

const handleDragStart = (event: PointerEvent) => {
  if (event.button !== 0) {
    return
  }

  const target = event.target as HTMLElement | null
  if (target?.closest('.no-drag, button, input, a, [role="switch"]')) {
    return
  }

  if (dragging) {
    stopDrag()
  }

  dragging = true
  dragPointerId = event.pointerId
  dragCaptureElement = (event.currentTarget as HTMLElement | null) ?? target
  if (dragCaptureElement) {
    try {
      dragCaptureElement.setPointerCapture(event.pointerId)
    } catch {
      // Ignore environments where pointer capture is unavailable.
    }
  }

  window.addEventListener('pointermove', handleDragMove)
  window.addEventListener('pointerup', stopDrag)
  window.addEventListener('pointercancel', stopDrag)
  window.addEventListener('lostpointercapture', stopDrag)
  window.addEventListener('blur', stopDrag)
  void va.startPanelDrag()
}

const isDocked = computed(() => windowStore.settings.docked)

const displayPttKey = computed(() => {
  const key = vaStore.settings.pushToTalkKey.toLowerCase()
  if (key === 'ralt') return '右 Alt'
  if (key === 'rctrl') return '右 Ctrl'
  if (key === 'lalt') return '左 Alt'
  if (key === 'lctrl') return '左 Ctrl'
  return key.toUpperCase()
})

const statusTextClass = computed(() => {
  switch (vaStore.statusTone) {
    case 'green':
      return 'text-emerald-600 dark:text-emerald-400'
    case 'gold':
      return 'text-amber-600 dark:text-amber-300'
    case 'red':
      return 'text-rose-600 dark:text-rose-400'
    default:
      return 'text-la-fg/70'
  }
})

const statusDotClass = computed(() => {
  if (vaStore.listening) {
    return 'bg-emerald-500 dark:bg-emerald-400'
  }

  switch (vaStore.statusTone) {
    case 'green':
      return 'bg-emerald-500 dark:bg-emerald-400'
    case 'gold':
      return 'bg-amber-500 dark:bg-amber-300'
    case 'red':
      return 'bg-rose-500 dark:bg-rose-400'
    default:
      return 'bg-la-fg/40'
  }
})

const syncLayout = () => {
  if (isDocked.value) {
    void va.setPanelLayout({
      docked: true,
      width: PANEL_WIDTH_DOCKED,
      height: PANEL_HEIGHT_DOCKED
    })
    return
  }

  void va.setPanelLayout({
    docked: false,
    width: PANEL_WIDTH,
    height: vaStore.settings.panelExpanded ? PANEL_HEIGHT_EXPANDED : PANEL_HEIGHT_COLLAPSED
  })
}

const toggleExpand = async () => {
  const next = !vaStore.settings.panelExpanded
  await va.setPanelExpanded(next)
  void va.setPanelLayout({
    docked: false,
    width: PANEL_WIDTH,
    height: next ? PANEL_HEIGHT_EXPANDED : PANEL_HEIGHT_COLLAPSED
  })
}

const hidePanel = () => {
  void va.hidePanel()
}

const openSettings = () => {
  void va.openSettings()
}

const copyLastText = () => {
  if (!vaStore.lastReplacedText) {
    return
  }

  void va.copyText(vaStore.lastReplacedText)
}

const handleContextMenu = () => {
  void va.showContextMenu()
}

watch(
  () => [isDocked.value, vaStore.settings.panelExpanded] as const,
  () => {
    syncLayout()
  }
)

let heartbeatTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  void va.syncOverlayHandle()
  void va.sendHeartbeat()
  syncLayout()
  heartbeatTimer = setInterval(() => {
    void va.sendHeartbeat()
  }, 5000)
})

onBeforeUnmount(() => {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
  stopDrag()
})
</script>

<style>
html,
body,
#app {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
  background: transparent;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}
</style>

<style scoped>
@reference '@renderer-shared/assets/css/tailwind.css';

.va-shell {
  border: 1.5px solid color-mix(in srgb, var(--la-color-accent) 65%, transparent);
  border-radius: 14px;
  background-color: var(--la-card-surface-95);
  color: var(--la-color-foreground);
  box-shadow: 0 6px 18px rgb(0 0 0 / 0.22);
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease;
}

.va-docked {
  border-radius: 12px;
}

.drag-region {
  cursor: move;
  touch-action: none;
}

.no-drag {
  cursor: default;
}

.status-dot {
  @apply size-2 shrink-0 rounded-full;
}
</style>
