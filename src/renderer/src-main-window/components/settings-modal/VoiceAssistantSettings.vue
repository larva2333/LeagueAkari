<template>
  <SettingsSection
    data-voice-assistant-settings
    setting-id="multi-window.voice-assistant"
    :title="t('settings.misc.voiceAssistant.title')"
  >
    <SettingsRow
      setting-id="misc.voice-assistant.enabled"
      :label="t('settings.misc.voiceAssistant.enabled.label')"
      :label-description="t('settings.misc.voiceAssistant.enabled.description')"
      :label-width="400"
    >
      <NSwitch
        size="small"
        :value="store.settings.enabled"
        @update:value="(val) => va.setEnabled(val)"
      />
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.panel"
      :label="t('settings.misc.voiceAssistant.panel.label')"
      :label-description="t('settings.misc.voiceAssistant.panel.description')"
      :label-width="340"
    >
      <div class="flex flex-wrap items-center gap-2">
        <NTag size="small" :type="statusTagType" :bordered="false">
          {{ store.statusText }}
        </NTag>
        <NButton size="small" type="primary" secondary @click="togglePanel">
          {{ t('settings.misc.voiceAssistant.panel.toggle') }}
        </NButton>
        <NButton size="small" secondary @click="resetPanelPosition">
          {{ t('settings.misc.voiceAssistant.panel.reset') }}
        </NButton>
        <NButton size="small" secondary @click="repairVoiceAssistant">
          {{ t('settings.misc.voiceAssistant.panel.repair') }}
        </NButton>
        <NButton size="small" secondary @click="rebuildPanel">
          {{ t('settings.misc.voiceAssistant.panel.rebuild') }}
        </NButton>
      </div>
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.status"
      :label="t('settings.misc.voiceAssistant.status.label')"
      :label-description="t('settings.misc.voiceAssistant.status.description')"
      :label-width="360"
    >
      <div class="flex items-center gap-2">
        <NTag size="small" :type="store.helperRunning ? 'success' : 'default'" :bordered="false">
          {{
            store.helperRunning
              ? t('settings.misc.voiceAssistant.status.running')
              : t('settings.misc.voiceAssistant.status.stopped')
          }}
        </NTag>
        <NTag size="small" :type="store.isAdmin ? 'success' : 'warning'" :bordered="false">
          {{
            store.isAdmin
              ? t('settings.misc.voiceAssistant.status.admin')
              : t('settings.misc.voiceAssistant.status.standard')
          }}
        </NTag>
      </div>
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.game-window-only"
      :label="t('settings.misc.voiceAssistant.gameWindowOnly.label')"
      :label-description="t('settings.misc.voiceAssistant.gameWindowOnly.description')"
      :label-width="400"
    >
      <NSwitch
        size="small"
        :value="store.settings.gameWindowOnly"
        @update:value="(val) => va.setGameWindowOnly(val)"
      />
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.send-all-chat"
      :label="t('settings.misc.voiceAssistant.sendAllChat.label')"
      :label-description="t('settings.misc.voiceAssistant.sendAllChat.description')"
      :label-width="400"
    >
      <NSwitch
        size="small"
        :value="store.settings.sendAllChat"
        @update:value="(val) => va.setSendAllChat(val)"
      />
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.push-to-talk-key"
      :label="t('settings.misc.voiceAssistant.pushToTalkKey.label')"
      :label-description="t('settings.misc.voiceAssistant.pushToTalkKey.description')"
      :label-width="340"
    >
      <NSelect
        class="w-40!"
        size="small"
        :value="store.settings.pushToTalkKey"
        :options="pttKeyOptions"
        @update:value="(val) => va.setPushToTalkKey(val)"
      />
    </SettingsRow>

    <SettingsRow
      setting-id="multi-window.voice-assistant.toggle-all-chat-key"
      :label="t('settings.misc.voiceAssistant.toggleAllChatKey.label')"
      :label-description="t('settings.misc.voiceAssistant.toggleAllChatKey.description')"
      :label-width="340"
    >
      <NSelect
        class="w-40!"
        size="small"
        clearable
        :value="store.settings.toggleAllChatKey || null"
        :options="toggleAllKeyOptions"
        @update:value="(val) => va.setToggleAllChatKey(val ?? '')"
      />
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.panel-hotkey"
      :label="t('settings.misc.voiceAssistant.panelHotkey.label')"
      :label-description="t('settings.misc.voiceAssistant.panelHotkey.description')"
      :label-width="340"
    >
      <NSelect
        class="w-40!"
        size="small"
        clearable
        :value="store.settings.panelHotkey || null"
        :options="panelKeyOptions"
        @update:value="(val) => va.setPanelHotkey(val ?? '')"
      />
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.commit-wait"
      :label="t('settings.misc.voiceAssistant.voiceCommitWaitMs.label')"
      :label-description="t('settings.misc.voiceAssistant.voiceCommitWaitMs.description')"
      :label-width="340"
    >
      <NInputNumber
        class="w-32!"
        size="small"
        :min="400"
        :max="5000"
        :step="100"
        :value="store.settings.voiceCommitWaitMs"
        @update:value="(val) => val !== null && va.setVoiceCommitWaitMs(val)"
      />
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.keywords"
      :label="t('settings.misc.voiceAssistant.gameWindowKeywords.label')"
      :label-description="t('settings.misc.voiceAssistant.gameWindowKeywords.description')"
      :label-width="300"
    >
      <NInput
        class="w-64!"
        size="small"
        :value="keywordsInput"
        @focus="handleImeFocus(true)"
        @blur="commitKeywords"
        @update:value="(val) => (keywordsInput = val)"
        @keyup.enter="commitKeywords"
      />
    </SettingsRow>

    <div class="border-la-line/10 flex flex-col gap-3 border-t px-3 pt-3.5 pb-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="text-la-fg/90 text-sm font-medium">
            {{ t('settings.misc.voiceAssistant.replacements.title') }}
          </div>
          <div class="text-la-fg/60 mt-0.5 text-xs">
            {{ t('settings.misc.voiceAssistant.replacements.description') }}
          </div>
        </div>
        <div class="flex items-center gap-2">
          <NButton size="tiny" secondary @click="addRuleRow">
            {{ t('settings.misc.voiceAssistant.replacements.add') }}
          </NButton>
          <NButton size="tiny" type="primary" @click="saveRules">
            {{ t('settings.misc.voiceAssistant.replacements.save') }}
          </NButton>
        </div>
      </div>

      <div class="border-la-line/15 rounded border">
        <NScrollbar ref="rulesScrollbarEl" style="max-height: 224px">
          <div ref="rulesListEl" class="flex flex-col gap-2 p-2">
            <div
              v-if="draftRules.length === 0"
              class="text-la-fg/45 py-3 text-center text-xs"
            >
              {{ t('settings.misc.voiceAssistant.replacements.empty') }}
            </div>
            <div
              v-for="(rule, index) in draftRules"
              :key="index"
              class="flex items-center gap-2"
            >
              <NInput
                v-model:value="rule.a"
                size="small"
                class="flex-1"
                :placeholder="t('settings.misc.voiceAssistant.replacements.sourcePlaceholder')"
                @focus="handleImeFocus(true)"
                @blur="handleImeFocus(false)"
              />
              <span class="text-la-fg/50 shrink-0 text-xs">→</span>
              <NInput
                v-model:value="rule.b"
                size="small"
                class="flex-1"
                :placeholder="t('settings.misc.voiceAssistant.replacements.targetPlaceholder')"
                @focus="handleImeFocus(true)"
                @blur="handleImeFocus(false)"
              />
              <NButton size="small" quaternary type="error" @click="removeRuleRow(index)">
                {{ t('settings.misc.voiceAssistant.replacements.remove') }}
              </NButton>
            </div>
          </div>
        </NScrollbar>
      </div>

      <div class="flex flex-col gap-1.5">
        <div class="text-la-fg/70 text-xs">
          {{ t('settings.misc.voiceAssistant.replacements.jsonLabel') }}
        </div>
        <div class="flex items-stretch gap-2">
          <NInput
            v-model:value="jsonInput"
            class="min-h-full flex-1"
            type="textarea"
            size="small"
            :autosize="{ minRows: 3, maxRows: 5 }"
            :placeholder="jsonPlaceholder"
            @focus="handleImeFocus(true)"
            @blur="handleImeFocus(false)"
          />
          <div class="flex shrink-0 flex-col justify-between gap-1.5">
            <NButton size="small" secondary class="w-full" @click="importJson">
              {{ t('settings.misc.voiceAssistant.replacements.importJson') }}
            </NButton>
            <NButton size="small" secondary class="w-full" @click="exportJson">
              {{ t('settings.misc.voiceAssistant.replacements.exportJson') }}
            </NButton>
          </div>
        </div>
      </div>

      <div class="border-la-line/15 bg-la-card/50 flex flex-col gap-2 rounded border p-2.5">
        <div class="text-la-fg/70 text-xs">
          {{ t('settings.misc.voiceAssistant.preview.title') }}
        </div>
        <div class="flex items-center gap-2">
          <NInput
            v-model:value="previewInput"
            size="small"
            :placeholder="t('settings.misc.voiceAssistant.preview.placeholder')"
            @focus="handleImeFocus(true)"
            @blur="handleImeFocus(false)"
            @keyup.enter="runPreview"
          />
          <NButton size="small" secondary @click="runPreview">
            {{ t('settings.misc.voiceAssistant.preview.button') }}
          </NButton>
        </div>
        <div v-if="previewOutput" class="text-la-fg/80 text-xs">
          {{
            t('settings.misc.voiceAssistant.preview.result', {
              replaced: previewOutput.replaced,
              final: previewOutput.finalMessage
            })
          }}
        </div>
      </div>
    </div>
  </SettingsSection>
</template>

<script setup lang="ts">
import SettingsRow from '@renderer-shared/components/settings-navigation/SettingsRow.vue'
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import { useInstance } from '@renderer-shared/shards'
import { VoiceAssistantRenderer } from '@renderer-shared/shards/voice-assistant'
import { useVoiceAssistantStore } from '@renderer-shared/shards/voice-assistant/store'
import type {
  VoiceAssistantPreviewResult,
  VoiceAssistantReplacementRule
} from '@shared/shards/voice-assistant'
import { useTranslation } from 'i18next-vue'
import {
  NButton,
  NInput,
  NInputNumber,
  NScrollbar,
  NSelect,
  NSwitch,
  NTag,
  useMessage
} from 'naive-ui'
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'

const { t } = useTranslation()
const message = useMessage()
const store = useVoiceAssistantStore()
const va = useInstance(VoiceAssistantRenderer)

const jsonPlaceholder = '{"投降":"/ff"} 或 [{"a":"重开","b":"/remake"}]'

const pttKeyOptions = [
  { label: '右 Alt (ralt)', value: 'ralt' },
  { label: '右 Ctrl (rctrl)', value: 'rctrl' },
  { label: 'F8', value: 'f8' },
  { label: 'F9', value: 'f9' },
  { label: 'F10', value: 'f10' },
  { label: 'F12', value: 'f12' }
]

const toggleAllKeyOptions = [
  { label: '右 Shift (rshift)', value: 'rshift' },
  { label: '右 Ctrl (rctrl)', value: 'rctrl' },
  { label: 'F7', value: 'f7' },
  { label: 'F8', value: 'f8' },
  { label: 'F9', value: 'f9' },
  { label: 'F10', value: 'f10' },
  { label: 'F12', value: 'f12' }
]

const panelKeyOptions = [
  { label: 'F11', value: 'f11' },
  { label: 'F10', value: 'f10' },
  { label: 'F12', value: 'f12' },
  { label: 'F9', value: 'f9' },
  { label: 'F8', value: 'f8' }
]

const draftRules = ref<VoiceAssistantReplacementRule[]>([])
const keywordsInput = ref('')
const jsonInput = ref('')
const previewInput = ref('')
const previewOutput = ref<VoiceAssistantPreviewResult | null>(null)

const statusTagType = computed(() => {
  switch (store.statusTone) {
    case 'green':
      return 'success'
    case 'gold':
      return 'warning'
    case 'red':
      return 'error'
    default:
      return 'default'
  }
})

const handleImeFocus = (active: boolean) => {
  void va.setImeTyping(active)
}

const syncDraftsFromStore = () => {
  draftRules.value = store.settings.replacements.map((rule) => ({ a: rule.a, b: rule.b }))
  keywordsInput.value = store.settings.gameWindowKeywords.join(', ')
}

const togglePanel = () => {
  void va.togglePanel()
}

const resetPanelPosition = () => {
  void va.resetPanelPosition()
  message.success(t('settings.misc.voiceAssistant.panel.resetDone'))
}

const repairVoiceAssistant = () => {
  void va.repair()
  message.success(t('settings.misc.voiceAssistant.panel.repairDone'))
}

const rebuildPanel = () => {
  void va.rebuildPanel()
  message.success(t('settings.misc.voiceAssistant.panel.rebuildDone'))
}

const commitKeywords = () => {
  handleImeFocus(false)
  const keywords = keywordsInput.value
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean)
  void va.setGameWindowKeywords(keywords)
}

const rulesScrollbarEl = useTemplateRef<{ scrollTo: (options: { top: number; behavior?: 'smooth' | 'auto' }) => void }>('rulesScrollbarEl')
const rulesListEl = useTemplateRef<HTMLElement>('rulesListEl')

const addRuleRow = async () => {
  draftRules.value.push({ a: '', b: '' })
  await nextTick()

  rulesScrollbarEl.value?.scrollTo({
    top: 99999,
    behavior: 'smooth'
  })

  requestAnimationFrame(() => {
    const inputs = rulesListEl.value?.querySelectorAll<HTMLInputElement>('input')
    if (inputs && inputs.length >= 2) {
      inputs[inputs.length - 2].focus()
    }
  })
}

const removeRuleRow = (index: number) => {
  draftRules.value.splice(index, 1)
}

const saveRules = async () => {
  const cleaned = draftRules.value
    .map((rule) => ({ a: rule.a.trim(), b: rule.b }))
    .filter((rule) => rule.a.length > 0)

  await va.setReplacements(cleaned)
  draftRules.value = cleaned
  message.success(
    t('settings.misc.voiceAssistant.replacements.saved', { count: cleaned.length })
  )
}

const importJson = async () => {
  const raw = jsonInput.value.trim()
  if (!raw) {
    message.warning(t('settings.misc.voiceAssistant.replacements.jsonEmpty'))
    return
  }

  const result = await va.parseReplaceJson(raw)
  if (!result.ok || !result.rules) {
    message.warning(result.error || t('settings.misc.voiceAssistant.replacements.jsonInvalid'))
    return
  }

  draftRules.value.push(...result.rules)
  jsonInput.value = ''
  message.success(
    t('settings.misc.voiceAssistant.replacements.jsonImported', { count: result.rules.length })
  )
}

const exportJson = async () => {
  const cleaned = draftRules.value
    .map((rule) => ({ a: rule.a.trim(), b: rule.b }))
    .filter((rule) => rule.a.length > 0)

  if (cleaned.length === 0) {
    message.warning(t('settings.misc.voiceAssistant.replacements.jsonExportEmpty'))
    return
  }

  const formatted = JSON.stringify(cleaned, null, 2)
  jsonInput.value = formatted

  try {
    await navigator.clipboard.writeText(formatted)
  } catch {
    // Fallback ignored when clipboard API is unavailable.
  }

  message.success(
    t('settings.misc.voiceAssistant.replacements.jsonExported', { count: cleaned.length })
  )
}

const runPreview = async () => {
  const cleaned = draftRules.value
    .map((rule) => ({ a: rule.a.trim(), b: rule.b }))
    .filter((rule) => rule.a.length > 0)

  previewOutput.value = await va.previewReplacement(previewInput.value, cleaned)
}

watch(
  () => [store.settings.replacements, store.settings.gameWindowKeywords] as const,
  () => {
    syncDraftsFromStore()
  },
  { immediate: true, deep: true }
)

onBeforeUnmount(() => {
  void va.setImeTyping(false)
})
</script>
