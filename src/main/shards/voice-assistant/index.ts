import { IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

import { AkariIpcMain } from '../ipc'
import { LoggerFactoryMain } from '../logger-factory'
import { MobxUtilsMain } from '../mobx-utils'
import { SettingFactoryMain } from '../setting-factory'
import { SetterSettingService } from '../setting-factory/setter-setting-service'
import {
  VOICE_ASSISTANT_MAIN_NAMESPACE,
  type VoiceAssistantMainContext,
  shouldRunVoiceAssistant
} from './context'
import { VoiceAssistantIpcHandlers } from './ipc-handlers'
import { VoiceAssistantSettings } from './state'

@Shard(VoiceAssistantMain.id)
export class VoiceAssistantMain implements IAkariShardInitDispose {
  static id = VOICE_ASSISTANT_MAIN_NAMESPACE

  public readonly settings = new VoiceAssistantSettings()

  private readonly _settingService: SetterSettingService<VoiceAssistantSettings>
  private readonly _context: VoiceAssistantMainContext
  private readonly _ipcHandlers: VoiceAssistantIpcHandlers

  constructor(
    _ipc: AkariIpcMain,
    _mobxUtils: MobxUtilsMain,
    _settingFactory: SettingFactoryMain,
    _loggerFactory: LoggerFactoryMain
  ) {
    this._settingService = _settingFactory.register(
      VoiceAssistantMain.id,
      {
        executablePath: { default: this.settings.executablePath, schema: z.string() }
      },
      this.settings
    )

    this._context = {
      namespace: VoiceAssistantMain.id,
      settings: this.settings,
      logger: _loggerFactory.create(VoiceAssistantMain.id),
      ipc: _ipc,
      mobxUtils: _mobxUtils,
      settingService: this._settingService
    }

    this._ipcHandlers = new VoiceAssistantIpcHandlers(this._context, () => this.launchExternal())
  }

  launchExternal(): { ok: boolean; error?: string } {
    if (!shouldRunVoiceAssistant()) {
      return { ok: false, error: 'Only supported on Windows' }
    }

    const exePath = this.settings.executablePath.trim()
    if (!exePath || !fs.existsSync(exePath)) {
      this._context.logger.warn('LolVoice executable not found', exePath)
      return { ok: false, error: `找不到语音助手程序：${exePath || '(未配置路径)'}` }
    }

    try {
      const child = spawn(exePath, [], {
        cwd: path.dirname(exePath),
        detached: true,
        stdio: 'ignore'
      })
      child.unref()
      this._context.logger.info('Launched external LolVoice assistant', exePath)
      return { ok: true }
    } catch (error) {
      this._context.logger.warn('Failed to launch LolVoice assistant', error)
      return { ok: false, error: String(error) }
    }
  }

  async onInit() {
    await this._settingService.applyToState()

    this._context.mobxUtils.propSync(VoiceAssistantMain.id, 'settings', this.settings, [
      'executablePath'
    ])

    this._ipcHandlers.register()
  }

  async onDispose() {}
}
