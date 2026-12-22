import type { VoiceAssistantReplacementRule } from '@shared/shards/voice-assistant'
import { clipboard } from 'electron'

import type { VoiceAssistantMainContext } from './context'
import { parseReplaceJson } from './text-processor'
import type { VoiceAssistantController } from './voice-assistant-controller'

export class VoiceAssistantIpcHandlers {
  constructor(
    private readonly _context: VoiceAssistantMainContext,
    private readonly _controller: VoiceAssistantController
  ) {}

  register() {
    const { ipc, namespace, windowManager } = this._context

    ipc.onCall(namespace, 'togglePanel', () => {
      return windowManager.voiceAssistantWindow.toggleVisibility()
    })

    ipc.onCall(namespace, 'showPanel', () => {
      windowManager.voiceAssistantWindow.showOrCreate()
      return { ok: true }
    })

    ipc.onCall(namespace, 'hidePanel', () => {
      windowManager.voiceAssistantWindow.hide()
      return { ok: true }
    })

    ipc.onCall(namespace, 'resetPanelPosition', () => {
      windowManager.voiceAssistantWindow.resetPosition()
      return { ok: true }
    })

    ipc.onCall(namespace, 'openSettings', () => {
      windowManager.mainWindow.showOrRestore()
      ipc.sendEvent(namespace, 'open-settings')
      return { ok: true }
    })

    ipc.onCall(namespace, 'setImeTyping', (_event, active: boolean) => {
      this._controller.setImeTyping(Boolean(active))
      return { ok: true }
    })

    ipc.onCall(namespace, 'parseReplaceJson', (_event, raw: string) => {
      try {
        const rules: VoiceAssistantReplacementRule[] = parseReplaceJson(raw)
        return { ok: true, rules }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    })

    ipc.onCall(
      namespace,
      'previewReplacement',
      (_event, raw: string, rules?: VoiceAssistantReplacementRule[]) => {
        return this._controller.previewReplacement(raw, rules)
      }
    )

    ipc.onCall(namespace, 'copyText', (_event, text: string) => {
      const value = String(text ?? '')
      if (!value) {
        return { ok: false }
      }

      clipboard.writeText(value)
      this._context.state.setStatus('已复制', 'gold')
      return { ok: true }
    })

    ipc.onCall(namespace, 'setPanelLayout', (_event, layout: { docked?: boolean; width?: number; height?: number; x?: number; y?: number }) => {
      windowManager.voiceAssistantWindow.applyPanelLayout(layout)
      return { ok: true }
    })

    ipc.onCall(namespace, 'startPanelDrag', () => {
      windowManager.voiceAssistantWindow.startDrag()
      return { ok: true }
    })

    ipc.onCall(namespace, 'finishPanelDrag', () => {
      windowManager.voiceAssistantWindow.finishDrag()
      return { ok: true }
    })

    ipc.onCall(namespace, 'syncOverlayHandle', () => {
      this._controller.syncOverlayHandle()
      return { ok: true }
    })

    ipc.onCall(namespace, 'repair', (_event, options?: { rebuildWindow?: boolean }) => {
      this._controller.repair(options)
      return { ok: true }
    })

    ipc.onCall(namespace, 'rebuildPanel', () => {
      this._controller.repair({ rebuildWindow: true })
      return { ok: true }
    })

    ipc.onCall(namespace, 'heartbeat', () => {
      this._controller.recordRendererHeartbeat()
      return { ok: true }
    })

    ipc.onCall(namespace, 'showContextMenu', () => {
      this._controller.showContextMenu()
      return { ok: true }
    })
  }
}
