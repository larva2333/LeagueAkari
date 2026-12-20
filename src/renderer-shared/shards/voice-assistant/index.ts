import { Dep, IAkariShardInitDispose, Shard } from '@shared/akari-shard'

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
  }

  setExecutablePath(value: string) {
    return this._settingUtils.set(VOICE_ASSISTANT_MAIN_NAMESPACE, 'executablePath', value)
  }

  launchExternal(): Promise<{ ok: boolean; error?: string }> {
    return this._ipc.call(VOICE_ASSISTANT_MAIN_NAMESPACE, 'launchExternal')
  }
}
