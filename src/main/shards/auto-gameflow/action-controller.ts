import { TimeoutTask } from '@main/utils/timer'
import { formatError } from '@shared/utils/errors'

import type { AutoGameflowMainContext } from './context'

export class AutoGameflowActionController {
  private readonly _autoAcceptTask = new TimeoutTask(this._acceptMatch.bind(this))
  private readonly _playAgainTask = new TimeoutTask(this._playAgain.bind(this))
  private readonly _reconnectTask = new TimeoutTask(this._reconnect.bind(this))

  constructor(private readonly _context: AutoGameflowMainContext) {}

  get isAutoAcceptStarted() {
    return this._autoAcceptTask.isStarted
  }

  startAutoAccept(delay: number) {
    this._autoAcceptTask.start({ delay })
  }

  cancelAutoAcceptTask() {
    this._autoAcceptTask.cancel()
  }

  cancelAutoAccept(reason?: string) {
    const { logger, state } = this._context

    if (state.willAcceptAt > 0) {
      if (this._autoAcceptTask.isStarted) {
        this._autoAcceptTask.cancel()
        if (reason === 'accepted') {
          logger.info(`Already accepted match`)
        } else if (reason === 'declined') {
          logger.info(`Already declined match`)
        } else {
          logger.info(`Auto-accept cancelled - ${reason || 'unknown reason'}`)
        }
      }
      state.clearAutoAccept()
    }
  }

  startPlayAgain(delay: number) {
    this._playAgainTask.start({ delay })
  }

  cancelPlayAgain() {
    this._playAgainTask.cancel()
  }

  scheduleReconnect(delay: number) {
    const { state } = this._context

    state.setReconnectAt(Date.now() + delay)
    this._reconnectTask.start({ delay })
  }

  cancelReconnect() {
    const { state } = this._context

    state.setReconnectAt(-1)
    this._reconnectTask.cancel()
  }

  private async _acceptMatch() {
    const { ipc, leagueClient, logger, namespace, state } = this._context

    try {
      await leagueClient.api.matchmaking.accept()
    } catch (error) {
      ipc.sendEvent(namespace, 'error-accept-match', formatError(error))

      logger.warn(`Failed to accept match`, error)
    }
    state.clearAutoAccept()
  }

  async ackHonorPopups() {
    const { leagueClient } = this._context

    // 确认荣誉等级变动/奖励发放等弹窗（如 5 级荣誉「GG <3」），无待确认项时忽略失败
    await Promise.allSettled([
      leagueClient.api.honor.ackRewardGranted(),
      leagueClient.api.honor.ackLevelChange(),
      leagueClient.api.honor.ackLateRecognition(),
      leagueClient.api.honor.ackMutualHonor()
    ])
  }

  async ackChampionMasteryPopups() {
    const { leagueClient, logger } = this._context

    // 确认英雄成就升级通知弹窗，无待确认项时忽略失败
    const [ackResult, rmsUpdatesResult] = await Promise.allSettled([
      leagueClient.api.championMastery.ackNotifications(),
      leagueClient.api.championMastery.getRmsLevelUpUpdates()
    ])

    if (ackResult.status === 'fulfilled') {
      logger.info('Acknowledged champion mastery notifications')
    }

    if (rmsUpdatesResult.status !== 'fulfilled') {
      return
    }

    const updates = Array.isArray(rmsUpdatesResult.value.data) ? rmsUpdatesResult.value.data : []
    const ids = updates
      .map((item) => item?.id)
      .filter((id): id is number | string => id !== undefined && id !== null)

    if (ids.length === 0) {
      return
    }

    await Promise.allSettled(
      ids.map((id) => leagueClient.api.championMastery.dismissRmsLevelUpUpdate(id))
    )
    logger.info(`Dismissed ${ids.length} champion mastery level-up updates: ${ids.join(', ')}`)
  }

  private async _playAgain() {
    const { leagueClient, logger } = this._context

    try {
      logger.info('Play again, returning to lobby')
      await leagueClient.api.lobby.playAgain()
    } catch (error) {
      logger.warn(`Failed to play again`, error)
    }

    // 额外关闭客户端结算统计页，避免后端已回到 Lobby 但前端界面仍停留在结算/弹出层
    try {
      await leagueClient.api.endOfGame.dismissStats()
      logger.info('Dismissed end-of-game stats screen')
    } catch (error) {
      logger.warn(`Failed to dismiss end-of-game stats: ${formatError(error)}`)
    }

    await Promise.allSettled([this.ackHonorPopups(), this.ackChampionMasteryPopups()])
  }

  private async _reconnect() {
    const { leagueClient, logger, state } = this._context

    try {
      logger.info('Reconnect! Attempting to reconnect')
      await leagueClient.api.gameflow.reconnect()
    } catch (error) {
      logger.warn(`Failed to reconnect`, error)
    } finally {
      state.setReconnectAt(-1)
    }
  }
}
