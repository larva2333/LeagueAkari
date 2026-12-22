import {
  VOICE_ASSISTANT_DEFAULT_KEYWORDS,
  type VoiceAssistantReplacementRule,
  type VoiceAssistantStatusTone
} from '@shared/shards/voice-assistant'
import { makeAutoObservable, observableRef } from 'mobx'

import { sanitizeReplacementRules } from './text-processor'

export class VoiceAssistantSettings {
  enabled = true
  pushToTalkKey = 'ralt'
  toggleAllChatKey = 'rshift'
  panelHotkey = 'f11'
  chatKey = 'enter'
  allChatKey = 'shift+enter'
  voiceCommitWaitMs = 1800
  gameWindowOnly = true
  sendAllChat = false
  replacements: VoiceAssistantReplacementRule[] = []
  gameWindowKeywords: string[] = [...VOICE_ASSISTANT_DEFAULT_KEYWORDS]
  panelExpanded = true

  setEnabled(value: boolean) {
    this.enabled = value
  }

  setPushToTalkKey(value: string) {
    this.pushToTalkKey = value.trim().toLowerCase() || 'ralt'
  }

  setToggleAllChatKey(value: string) {
    this.toggleAllChatKey = value.trim().toLowerCase()
  }

  setPanelHotkey(value: string) {
    this.panelHotkey = value.trim().toLowerCase()
  }

  setChatKey(value: string) {
    this.chatKey = value.trim().toLowerCase() || 'enter'
  }

  setAllChatKey(value: string) {
    this.allChatKey = value.trim().toLowerCase() || 'shift+enter'
  }

  setVoiceCommitWaitMs(value: number) {
    this.voiceCommitWaitMs = Math.max(400, Math.min(5000, Math.round(value)))
  }

  setGameWindowOnly(value: boolean) {
    this.gameWindowOnly = value
  }

  setSendAllChat(value: boolean) {
    this.sendAllChat = value
  }

  setReplacements(rules: VoiceAssistantReplacementRule[]) {
    this.replacements = sanitizeReplacementRules(rules)
  }

  setGameWindowKeywords(keywords: string[]) {
    this.gameWindowKeywords = keywords.map((item) => item.trim()).filter(Boolean)
  }

  setPanelExpanded(value: boolean) {
    this.panelExpanded = value
  }

  constructor() {
    makeAutoObservable(this, {
      replacements: observableRef,
      gameWindowKeywords: observableRef
    })
  }
}

export class VoiceAssistantState {
  helperRunning = false
  isAdmin = false
  listening = false
  inGameMatchAlive = false
  statusText = '就绪'
  statusTone: VoiceAssistantStatusTone = 'muted'
  lastRawText = ''
  lastReplacedText = ''

  setHelperRunning(value: boolean) {
    this.helperRunning = value
  }

  setIsAdmin(value: boolean) {
    this.isAdmin = value
  }

  setListening(value: boolean) {
    this.listening = value
  }

  setInGameMatchAlive(value: boolean) {
    this.inGameMatchAlive = value
  }

  setStatus(text: string, tone: VoiceAssistantStatusTone = 'muted') {
    this.statusText = text
    this.statusTone = tone
  }

  setLastTexts(raw: string, replaced: string) {
    this.lastRawText = raw
    this.lastReplacedText = replaced
  }

  constructor() {
    makeAutoObservable(this)
  }
}
