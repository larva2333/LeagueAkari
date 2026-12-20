import type { AkariIpcMain } from '../ipc'
import type { AkariLogger } from '../logger-factory'
import type { MobxUtilsMain } from '../mobx-utils'
import type { SetterSettingService } from '../setting-factory/setter-setting-service'
import type { VoiceAssistantSettings } from './state'

export const VOICE_ASSISTANT_MAIN_NAMESPACE = 'voice-assistant-main'
export const DEFAULT_LOL_VOICE_EXECUTABLE_PATH = 'C:\\Users\\lixia\\cursor\\lol-voice\\LolVoice.exe'

export interface VoiceAssistantMainContext {
  namespace: string
  settings: VoiceAssistantSettings
  logger: AkariLogger
  ipc: AkariIpcMain
  mobxUtils: MobxUtilsMain
  settingService: SetterSettingService<VoiceAssistantSettings>
}

export function shouldRunVoiceAssistant(platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32'
}
