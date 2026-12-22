import { IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import { z } from 'zod'

import { AkariIpcMain } from '../ipc'
import { LoggerFactoryMain } from '../logger-factory'
import { MobxUtilsMain } from '../mobx-utils'
import { SettingFactoryMain } from '../setting-factory'
import { SetterSettingService } from '../setting-factory/setter-setting-service'
import { WindowManagerMain } from '../window-manager'
import { VOICE_ASSISTANT_MAIN_NAMESPACE, type VoiceAssistantMainContext } from './context'
import { VoiceAssistantIpcHandlers } from './ipc-handlers'
import { VoiceAssistantSettings, VoiceAssistantState } from './state'
import { VoiceAssistantController } from './voice-assistant-controller'

const replacementRuleSchema = z.object({
  a: z.string(),
  b: z.string()
})

@Shard(VoiceAssistantMain.id)
export class VoiceAssistantMain implements IAkariShardInitDispose {
  static id = VOICE_ASSISTANT_MAIN_NAMESPACE

  public readonly settings = new VoiceAssistantSettings()
  public readonly state = new VoiceAssistantState()

  private readonly _settingService: SetterSettingService<VoiceAssistantSettings>
  private readonly _context: VoiceAssistantMainContext
  private readonly _controller: VoiceAssistantController
  private readonly _ipcHandlers: VoiceAssistantIpcHandlers

  constructor(
    _ipc: AkariIpcMain,
    _mobxUtils: MobxUtilsMain,
    _settingFactory: SettingFactoryMain,
    _loggerFactory: LoggerFactoryMain,
    _windowManager: WindowManagerMain
  ) {
    this._settingService = _settingFactory.register(
      VoiceAssistantMain.id,
      {
        enabled: { default: this.settings.enabled, schema: z.boolean() },
        pushToTalkKey: { default: this.settings.pushToTalkKey, schema: z.string() },
        toggleAllChatKey: { default: this.settings.toggleAllChatKey, schema: z.string() },
        panelHotkey: { default: this.settings.panelHotkey, schema: z.string() },
        chatKey: { default: this.settings.chatKey, schema: z.string() },
        allChatKey: { default: this.settings.allChatKey, schema: z.string() },
        voiceCommitWaitMs: {
          default: this.settings.voiceCommitWaitMs,
          schema: z.number().int().min(400).max(5000)
        },
        gameWindowOnly: { default: this.settings.gameWindowOnly, schema: z.boolean() },
        sendAllChat: { default: this.settings.sendAllChat, schema: z.boolean() },
        replacements: {
          default: this.settings.replacements,
          schema: z.array(replacementRuleSchema)
        },
        gameWindowKeywords: {
          default: this.settings.gameWindowKeywords,
          schema: z.array(z.string())
        },
        panelExpanded: { default: this.settings.panelExpanded, schema: z.boolean() }
      },
      this.settings
    )

    this._context = {
      namespace: VoiceAssistantMain.id,
      settings: this.settings,
      state: this.state,
      logger: _loggerFactory.create(VoiceAssistantMain.id),
      ipc: _ipc,
      mobxUtils: _mobxUtils,
      settingService: this._settingService,
      windowManager: _windowManager
    }

    this._controller = new VoiceAssistantController(this._context)
    this._ipcHandlers = new VoiceAssistantIpcHandlers(this._context, this._controller)
  }

  async onInit() {
    await this._settingService.applyToState()

    this._context.mobxUtils.propSync(VoiceAssistantMain.id, 'settings', this.settings, [
      'enabled',
      'pushToTalkKey',
      'toggleAllChatKey',
      'panelHotkey',
      'chatKey',
      'allChatKey',
      'voiceCommitWaitMs',
      'gameWindowOnly',
      'sendAllChat',
      'replacements',
      'gameWindowKeywords',
      'panelExpanded'
    ])

    this._context.mobxUtils.propSync(VoiceAssistantMain.id, 'state', this.state, [
      'helperRunning',
      'isAdmin',
      'listening',
      'inGameMatchAlive',
      'statusText',
      'statusTone',
      'lastRawText',
      'lastReplacedText'
    ])

    this._ipcHandlers.register()
    this._controller.init()
  }

  repair(options?: { rebuildWindow?: boolean }) {
    this._controller.repair(options)
  }

  async onDispose() {
    this._controller.dispose()
  }
}
