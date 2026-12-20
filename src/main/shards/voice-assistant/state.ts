import { makeAutoObservable } from 'mobx'

import { DEFAULT_LOL_VOICE_EXECUTABLE_PATH } from './context'

export class VoiceAssistantSettings {
  executablePath = DEFAULT_LOL_VOICE_EXECUTABLE_PATH

  setExecutablePath(value: string) {
    this.executablePath = value.trim()
  }

  constructor() {
    makeAutoObservable(this)
  }
}
