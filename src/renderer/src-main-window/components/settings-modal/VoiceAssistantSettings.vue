<template>
  <SettingsSection
    setting-id="misc.voice-assistant"
    :title="t('settings.misc.voiceAssistant.title')"
  >
    <SettingsRow
      setting-id="misc.voice-assistant.launch"
      :label="t('settings.misc.voiceAssistant.launch.label')"
      :label-description="t('settings.misc.voiceAssistant.launch.description')"
      :label-width="400"
    >
      <NButton size="small" type="primary" secondary @click="launchExternal">
        {{ t('settings.misc.voiceAssistant.launch.button') }}
      </NButton>
    </SettingsRow>

    <SettingsRow
      setting-id="misc.voice-assistant.executable-path"
      :label="t('settings.misc.voiceAssistant.executablePath.label')"
      :label-description="t('settings.misc.voiceAssistant.executablePath.description')"
      :label-width="300"
    >
      <NInput
        class="w-72!"
        size="small"
        :value="store.settings.executablePath"
        @update:value="(val) => va.setExecutablePath(val)"
      />
    </SettingsRow>
  </SettingsSection>
</template>

<script setup lang="ts">
import SettingsRow from '@renderer-shared/components/settings-navigation/SettingsRow.vue'
import SettingsSection from '@renderer-shared/components/settings-navigation/SettingsSection.vue'
import { useInstance } from '@renderer-shared/shards'
import { VoiceAssistantRenderer } from '@renderer-shared/shards/voice-assistant'
import { useVoiceAssistantStore } from '@renderer-shared/shards/voice-assistant/store'
import { useTranslation } from 'i18next-vue'
import { NButton, NInput, useMessage } from 'naive-ui'

const { t } = useTranslation()
const message = useMessage()
const store = useVoiceAssistantStore()
const va = useInstance(VoiceAssistantRenderer)

const launchExternal = async () => {
  const result = await va.launchExternal()
  if (!result.ok && result.error) {
    message.warning(result.error)
  }
}
</script>
