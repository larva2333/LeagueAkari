import {
  VOICE_ASSISTANT_DEFAULT_KEYWORDS,
  VOICE_ASSISTANT_MAIN_NAMESPACE
} from '@shared/shards/voice-assistant'

import type { AkariIpcMain } from '../ipc'
import type { AkariLogger } from '../logger-factory'
import type { MobxUtilsMain } from '../mobx-utils'
import type { SetterSettingService } from '../setting-factory/setter-setting-service'
import type { WindowManagerMain } from '../window-manager'
import type { VoiceAssistantSettings, VoiceAssistantState } from './state'

export {
  VOICE_ASSISTANT_DEFAULT_KEYWORDS,
  VOICE_ASSISTANT_MAIN_NAMESPACE
}

export interface VoiceAssistantMainContext {
  namespace: string
  settings: VoiceAssistantSettings
  state: VoiceAssistantState
  logger: AkariLogger
  ipc: AkariIpcMain
  mobxUtils: MobxUtilsMain
  settingService: SetterSettingService<VoiceAssistantSettings>
  windowManager: WindowManagerMain
}
