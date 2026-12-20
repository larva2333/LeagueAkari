import type { VoiceAssistantMainContext } from './context'

export class VoiceAssistantIpcHandlers {
  constructor(
    private readonly _context: VoiceAssistantMainContext,
    private readonly _launchExternal: () => { ok: boolean; error?: string }
  ) {}

  register() {
    const { ipc, namespace } = this._context

    ipc.onCall(namespace, 'launchExternal', () => {
      return this._launchExternal()
    })
  }
}
