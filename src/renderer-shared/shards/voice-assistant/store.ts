import { defineStore } from 'pinia'
import { shallowReactive } from 'vue'

export const useVoiceAssistantStore = defineStore('shard:voice-assistant-renderer', () => {
  const settings = shallowReactive({
    executablePath: 'C:\\Users\\lixia\\cursor\\lol-voice\\LolVoice.exe'
  })

  return {
    settings
  }
})
