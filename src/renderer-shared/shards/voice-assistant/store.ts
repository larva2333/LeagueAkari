import {
  VOICE_ASSISTANT_DEFAULT_KEYWORDS,
  type VoiceAssistantReplacementRule,
  type VoiceAssistantStatusTone
} from '@shared/shards/voice-assistant'
import { defineStore } from 'pinia'
import { ref, shallowReactive } from 'vue'

export const useVoiceAssistantStore = defineStore('shard:voice-assistant-renderer', () => {
  const settings = shallowReactive({
    enabled: true,
    pushToTalkKey: 'ralt',
    toggleAllChatKey: 'rshift',
    panelHotkey: 'f11',
    chatKey: 'enter',
    allChatKey: 'shift+enter',
    voiceCommitWaitMs: 1800,
    gameWindowOnly: true,
    sendAllChat: false,
    replacements: [] as VoiceAssistantReplacementRule[],
    gameWindowKeywords: [...VOICE_ASSISTANT_DEFAULT_KEYWORDS],
    panelExpanded: true
  })

  const helperRunning = ref(false)
  const isAdmin = ref(false)
  const listening = ref(false)
  const inGameMatchAlive = ref(false)
  const statusText = ref('就绪')
  const statusTone = ref<VoiceAssistantStatusTone>('muted')
  const lastRawText = ref('')
  const lastReplacedText = ref('')

  return {
    settings,
    helperRunning,
    isAdmin,
    listening,
    inGameMatchAlive,
    statusText,
    statusTone,
    lastRawText,
    lastReplacedText
  }
})
