import { Dep, IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import type {
  VoiceAssistantActionResult,
  VoiceAssistantPreviewResult,
  VoiceAssistantReplacementRule
} from '@shared/shards/voice-assistant'

import { AkariIpcRenderer } from '../ipc'
import { PiniaMobxUtilsRenderer } from '../pinia-mobx-utils'
import { SettingUtilsRenderer } from '../setting-utils'
import { VOICE_ASSISTANT_MAIN_NAMESPACE, VOICE_ASSISTANT_RENDERER_NAMESPACE } from './context'
import { useVoiceAssistantStore } from './store'

@Shard(VoiceAssistantRenderer.id)
export class VoiceAssistantRenderer implements IAkariShardInitDispose {
  static id = VOICE_ASSISTANT_RENDERER_NAMESPACE

  constructor(
    @Dep(AkariIpcRenderer) private readonly _ipc: AkariIpcRenderer,
    @Dep(PiniaMobxUtilsRenderer) private readonly _piniaMobxUtils: PiniaMobxUtilsRenderer,
    @Dep(SettingUtilsRenderer) private readonly _settingUtils: SettingUtilsRenderer
  ) {}

  async onInit() {
    const store = useVoiceAssistantStore()
    await this._piniaMobxUtils.sync(VOICE_ASSISTANT_MAIN_NAMESPACE, 'settings', store.settings)
    await this._piniaMobxUtils.sync(VOICE_ASSISTANT_MAIN_NAMESPACE, 'state', store)
  }

  setEnabled(value: boolean) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'enabled', value)
  }

  setPushToTalkKey(value: string) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'pushToTalkKey', value)
  }

  setToggleAllChatKey(value: string) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'toggleAllChatKey', value)
  }

  setPanelHotkey(value: string) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'panelHotkey', value)
  }

  setChatKey(value: string) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'chatKey', value)
  }

  setAllChatKey(value: string) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'allChatKey', value)
  }

  setVoiceCommitWaitMs(value: number) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'voiceCommitWaitMs', value)
  }

  setGameWindowOnly(value: boolean) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'gameWindowOnly', value)
  }

  setSendAllChat(value: boolean) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'sendAllChat', value)
  }

  setReplacements(rules: VoiceAssistantReplacementRule[]) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'replacements', rules)
  }

  setGameWindowKeywords(keywords: string[]) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'gameWindowKeywords', keywords)
  }

  setPanelExpanded(value: boolean) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'panelExpanded', value)
  }

  togglePanel(): Promise<{ visible: boolean }> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'togglePanel')
  }

  showPanel(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'showPanel')
  }

  hidePanel(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'hidePanel')
  }

  resetPanelPosition(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'resetPanelPosition')
  }

  openSettings(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'openSettings')
  }

  setImeTyping(active: boolean): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'setImeTyping', active)
  }

  parseReplaceJson(
    raw: string
  ): Promise<{ ok: boolean; rules?: VoiceAssistantReplacementRule[]; error?: string }> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'parseReplaceJson', raw)
  }

  previewReplacement(
    raw: string,
    rules?: VoiceAssistantReplacementRule[]
  ): Promise<VoiceAssistantPreviewResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'previewReplacement', raw, rules)
  }

  copyText(text: string): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'copyText', text)
  }

  setPanelLayout(layout: {
    docked?: boolean
    width?: number
    height?: number
    x?: number
    y?: number
  }): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'setPanelLayout', layout)
  }

  startPanelDrag(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'startPanelDrag')
  }

  finishPanelDrag(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'finishPanelDrag')
  }

  syncOverlayHandle(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'syncOverlayHandle')
  }

  repair(options?: { rebuildWindow?: boolean }): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'repair', options)
  }

  rebuildPanel(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'rebuildPanel')
  }

  sendHeartbeat(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'heartbeat')
  }

  showContextMenu(): Promise<VoiceAssistantActionResult> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'showContextMenu')
  }

  onOpenSettings(fn: () => void) {
    return this._ipc.onEventVue(VOICE_ASSISTANT_MAIN_NAMESPACE, 'open-settings', fn)
  }
}
