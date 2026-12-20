import { formatError } from '@shared/utils/errors'
import { compareShallow } from 'mobx'

import type { AutoGameflowActionController } from './action-controller'
import {
  AUTO_GAMEFLOW_PLAY_AGAIN_BUFFER_TIMEOUT,
  AUTO_GAMEFLOW_PLAY_AGAIN_WAIT_FOR_BALLOT_TIMEOUT,
  AUTO_GAMEFLOW_PLAY_AGAIN_WAIT_FOR_STATS_TIMEOUT,
  type AutoGameflowMainContext
} from './context'

export class AutoGameflowLobbyFlowController {
  constructor(
    private readonly _context: AutoGameflowMainContext,
    private readonly _actionController: AutoGameflowActionController
  ) {}

  watch() {
    this._watchAutoAccept()
    this._watchAutoPlayAgain()
    this._watchAutoReconnect()
    this._watchPreEndOfGame()
  }

  private _watchAutoAccept() {
    const { leagueClient, logger, mobxUtils, settings, state } = this._context

    mobxUtils.reaction(
      () => leagueClient.data.gameflow.phase,
      (phase) => {
        if (!settings.autoAcceptEnabled) {
          return
        }

        if (phase === 'ReadyCheck') {
          const delay = settings.autoAcceptDelaySeconds * 1e3
          state.setAcceptAt(Date.now() + delay)
          this._actionController.startAutoAccept(delay)

          logger.info(`ReadyCheck! Will accept in ${settings.autoAcceptDelaySeconds} seconds`)
        } else {
          if (this._actionController.isAutoAcceptStarted) {
            logger.info(`Cancelled upcoming auto-accept - not in ReadyCheck phase`)
            this._actionController.cancelAutoAcceptTask()
          }
          state.clearAutoAccept()
        }
      },
      { fireImmediately: true }
    )

    mobxUtils.reaction(
      () => settings.autoAcceptEnabled,
      (enabled) => {
        if (!enabled) {
          this._actionController.cancelAutoAccept('normal')
        }
      },
      { fireImmediately: true }
    )

    leagueClient.events.on('/lol-matchmaking/v1/ready-check', (event) => {
      if (
        event.data &&
        (event.data.playerResponse === 'Declined' || event.data.playerResponse === 'Accepted')
      ) {
        this._actionController.cancelAutoAccept(event.data.playerResponse.toLowerCase())
      }
    })
  }

  private _watchAutoPlayAgain() {
    const { leagueClient, logger, mobxUtils, settings } = this._context

    mobxUtils.reaction(
      () => [leagueClient.data.gameflow.phase, settings.playAgainEnabled] as const,
      async ([phase, enabled]) => {
        if (
          !enabled ||
          (phase !== 'WaitingForStats' && phase !== 'PreEndOfGame' && phase !== 'EndOfGame')
        ) {
          this._actionController.cancelPlayAgain()
          return
        }

        // 如果停留在结算页面时间过长，将考虑返回
        if (phase === 'WaitingForStats' && enabled) {
          logger.info(
            `In WaitingForStats, waiting for ${AUTO_GAMEFLOW_PLAY_AGAIN_WAIT_FOR_STATS_TIMEOUT} ms`
          )
          this._actionController.startPlayAgain(AUTO_GAMEFLOW_PLAY_AGAIN_WAIT_FOR_STATS_TIMEOUT)
          return
        }

        // 在某些模式中，可能会出现仅有 PreEndOfGame 的情况，需要做一个计时器
        if (phase === 'PreEndOfGame' && enabled) {
          logger.info(
            `Waiting for ballot event ${AUTO_GAMEFLOW_PLAY_AGAIN_WAIT_FOR_BALLOT_TIMEOUT} ms`
          )
          this._actionController.startPlayAgain(AUTO_GAMEFLOW_PLAY_AGAIN_WAIT_FOR_BALLOT_TIMEOUT)
          return
        }

        if (phase === 'EndOfGame' && enabled) {
          logger.info(`Will return to lobby in ${AUTO_GAMEFLOW_PLAY_AGAIN_BUFFER_TIMEOUT} ms`)
          this._actionController.startPlayAgain(AUTO_GAMEFLOW_PLAY_AGAIN_BUFFER_TIMEOUT)
          return
        }
      },
      { equals: compareShallow, fireImmediately: true }
    )
  }

  private _watchAutoReconnect() {
    const { leagueClient, logger, mobxUtils, settings } = this._context

    mobxUtils.reaction(
      () => [leagueClient.data.gameflow.phase, settings.autoReconnectEnabled] as const,
      ([phase, enabled]) => {
        if (phase === 'Reconnect' && enabled) {
          logger.info('Will attempt to reconnect in a short delay')
          this._actionController.scheduleReconnect(10000)
        } else {
          this._actionController.cancelReconnect()
        }
      }
    )
  }

  private _watchPreEndOfGame() {
    const { leagueClient, logger, mobxUtils, settings } = this._context

    const completedEvents = new Set<string>()

    const maybeCompleteSequenceEvent = async (name: string | undefined | null) => {
      if (!name) {
        return
      }

      logger.info(`PreEndOfGame currentSequenceEvent: ${name}`)

      if (!settings.playAgainEnabled) {
        return
      }

      // 仅荣誉投票本身由 HonorController 负责；其他 honor-* 奖励/升级通知应自动完成
      if (name === 'honor-vote') {
        return
      }

      if (completedEvents.has(name)) {
        return
      }

      completedEvents.add(name)
      logger.info(`PreEndOfGame currentSequenceEvent: ${name}, attempting to complete`)

      try {
        await leagueClient.api.preEndOfGame.complete(name)
      } catch (error) {
        completedEvents.delete(name)
        logger.warn(`Failed to complete ${name}: ${formatError(error)}`)
      }
    }

    leagueClient.events.on('/lol-pre-end-of-game/v1/currentSequenceEvent', async (event) => {
      await maybeCompleteSequenceEvent(event.data?.name)
    })

    // 进入结算阶段时重置去重集合，并主动查询一次当前卡住的弹窗事件
    mobxUtils.reaction(
      () => [leagueClient.data.gameflow.phase, settings.playAgainEnabled] as const,
      async ([phase, enabled]) => {
        if (phase !== 'PreEndOfGame' && phase !== 'EndOfGame') {
          completedEvents.clear()
          if (enabled && phase === 'Lobby') {
            await this._actionController.ackHonorPopups()
          }
          return
        }

        if (!enabled || phase !== 'PreEndOfGame') {
          return
        }

        try {
          const response = await leagueClient.api.preEndOfGame.getCurrentSequenceEvent()
          await maybeCompleteSequenceEvent(response.data?.name)
        } catch {
          // 当前无进行中的结算前事件时 LCU 可能返回 404，忽略即可
        }
      },
      { equals: compareShallow }
    )
  }
}
