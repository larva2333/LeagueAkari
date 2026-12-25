import type { AutoMiscRankedStatus } from '@shared/shards/auto-misc'

import type { AutoMiscMainContext } from './context'
import type { AutoMiscLoginAutomationController } from './login-automation-controller'
import type { LuckyPoroClaimExecutor } from './lucky-poro-executor'

export class AutoMiscIpcHandlers {
  constructor(
    private readonly _context: AutoMiscMainContext,
    private readonly _loginAutomationController: AutoMiscLoginAutomationController,
    private readonly _luckyPoroExecutor: LuckyPoroClaimExecutor
  ) {}

  register() {
    const { ipc, namespace } = this._context

    ipc.onCall(namespace, 'applyStatusMessage', async (_, message?: string) => {
      await this._loginAutomationController.applyStatusMessage(message)
    })

    ipc.onCall(namespace, 'applyRankedStatus', async (_, rankedStatus?: AutoMiscRankedStatus) => {
      await this._loginAutomationController.applyRankedStatus(rankedStatus)
    })

    ipc.onCall(namespace, 'startLuckyPoroClaim', () => {
      return this._luckyPoroExecutor.start()
    })

    ipc.onCall(namespace, 'stopLuckyPoroClaim', () => {
      return this._luckyPoroExecutor.stop()
    })
  }
}
