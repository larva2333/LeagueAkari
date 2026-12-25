import { makeAutoObservable, reaction, runInAction } from 'mobx'
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AutoGameflowActionController } from './action-controller'
import type { AutoGameflowMainContext } from './context'
import { AutoGameflowLobbyFlowController } from './lobby-flow-controller'

vi.mock('@main/utils/automation-cursor-hud', () => ({
  automationCursorHud: {
    start: vi.fn(),
    update: vi.fn(),
    end: vi.fn()
  }
}))

vi.mock('node:child_process', () => {
  const spawn = vi.fn(() => {
    const child = new EventEmitter() as EventEmitter & {
      killed: boolean
      stdout: EventEmitter
      stderr: EventEmitter
      kill: () => boolean
    }
    child.killed = false
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.kill = () => {
      child.killed = true
      return true
    }

    return child
  })

  return { default: { spawn }, spawn }
})

vi.mock('node:fs', () => ({
  default: {
    writeFileSync: vi.fn(),
    promises: {
      rm: vi.fn().mockResolvedValue(undefined)
    }
  }
}))

function createTestHarness() {
  const disposers: Array<() => void> = []
  const readyCheckHandlers: Array<(event: { data?: { playerResponse?: string } }) => void> = []
  const createQueueLobby = vi.fn().mockResolvedValue({})
  const deleteSearchMatch = vi.fn().mockResolvedValue({})
  const declineMatch = vi.fn().mockResolvedValue({})
  const getPhase = vi.fn().mockResolvedValue({ data: 'Lobby' })
  const getLobby = vi.fn().mockResolvedValue({ data: { gameConfig: { queueId: 2400 } } })
  const requestLobby = vi.fn().mockResolvedValue({})
  const setSetting = vi.fn().mockResolvedValue(undefined)
  const info = vi.fn()
  const warn = vi.fn()

  const settings = makeAutoObservable({
    autoAcceptEnabled: false,
    autoAcceptDelaySeconds: 0,
    autoMatchmakingEnabled: false,
    playAgainEnabled: false,
    autoReconnectEnabled: false
  })

  const state = makeAutoObservable({
    pendingCreateLobbyQueueId: 2400 as number | null,
    setPendingCreateLobbyQueueId(queueId: number | null) {
      this.pendingCreateLobbyQueueId = queueId
    },
    setAcceptAt() {},
    clearAutoAccept() {}
  })

  const leagueClientState = makeAutoObservable({
    isConnected: true
  })

  const leagueClientData = makeAutoObservable({
    gameflow: {
      phase: 'None' as string | null
    },
    lobby: {
      lobby: null as { gameConfig?: { queueId?: number } } | null
    }
  })

  const context = {
    leagueClient: {
      state: leagueClientState,
      data: leagueClientData,
      events: {
        on: vi.fn(
          (uri: string, handler: (event: { data?: { playerResponse?: string } }) => void) => {
            if (uri === '/lol-matchmaking/v1/ready-check') {
              readyCheckHandlers.push(handler)
            }
          }
        )
      },
      api: {
        lobby: {
          createQueueLobby,
          deleteSearchMatch,
          getLobby
        },
        gameflow: {
          getPhase,
          requestLobby
        },
        matchmaking: {
          decline: declineMatch
        },
        preEndOfGame: {
          complete: vi.fn(),
          getCurrentSequenceEvent: vi.fn()
        }
      }
    },
    logger: {
      info,
      warn
    },
    mobxUtils: {
      reaction: (
        expression: () => unknown,
        effect: (value: unknown, previous?: unknown) => void,
        options?: Parameters<typeof reaction>[2]
      ) => {
        const dispose = reaction(expression, effect, options)
        disposers.push(dispose)

        return dispose
      }
    },
    settings,
    settingService: {
      set: setSetting
    },
    state
  } as unknown as AutoGameflowMainContext

  const actionController = {
    isAutoAcceptStarted: false,
    startAutoAccept: vi.fn(),
    cancelAutoAcceptTask: vi.fn(),
    cancelAutoAccept: vi.fn(),
    startPlayAgain: vi.fn(),
    cancelPlayAgain: vi.fn(),
    scheduleReconnect: vi.fn(),
    cancelReconnect: vi.fn(),
    ackHonorPopups: vi.fn().mockResolvedValue(undefined),
    ackChampionMasteryPopups: vi.fn().mockResolvedValue(undefined)
  } as unknown as AutoGameflowActionController

  const controller = new AutoGameflowLobbyFlowController(context, actionController)

  return {
    controller,
    settings,
    state,
    leagueClientData,
    createQueueLobby,
    deleteSearchMatch,
    declineMatch,
    setSetting,
    emitReadyCheck: (playerResponse: string) => {
      for (const handler of readyCheckHandlers) {
        handler({ data: { playerResponse } })
      }
    },
    getPhase,
    getLobby,
    requestLobby,
    info,
    warn,
    dispose: () => {
      controller.dispose()
      for (const dispose of disposers) {
        dispose()
      }
    }
  }
}

async function flushAsync() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve()
  }
}

describe('AutoGameflowLobbyFlowController pending create lobby', () => {
  const cleanups: Array<() => void> = []

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    while (cleanups.length) {
      cleanups.pop()?.()
    }
    vi.useRealTimers()
  })

  it('retries and skips requestLobby when lobby drops back to None after creation', async () => {
    const harness = createTestHarness()
    cleanups.push(harness.dispose)

    harness.getPhase
      .mockResolvedValueOnce({ data: 'None' })
      .mockResolvedValueOnce({ data: 'Lobby' })
    harness.getLobby
      .mockRejectedValueOnce(new Error('Request failed with status code 404'))
      .mockResolvedValueOnce({ data: { gameConfig: { queueId: 2400 } } })

    harness.controller.watch()
    await flushAsync()

    // 首次请求返回成功，但必须等待稳定性确认，不能立刻清空或调用 requestLobby
    expect(harness.createQueueLobby).toHaveBeenCalledTimes(1)
    expect(harness.state.pendingCreateLobbyQueueId).toBe(2400)
    expect(harness.requestLobby).not.toHaveBeenCalled()

    // 确认窗口到期：房间已掉回 None，不得调用 requestLobby，并立即触发重试
    await vi.advanceTimersByTimeAsync(1800)
    await flushAsync()
    await vi.advanceTimersByTimeAsync(1)
    await flushAsync()

    expect(harness.requestLobby).not.toHaveBeenCalled()
    expect(harness.warn).toHaveBeenCalledTimes(1)
    expect(harness.createQueueLobby).toHaveBeenCalledTimes(2)
    expect(harness.state.pendingCreateLobbyQueueId).toBe(2400)

    // 模拟第二次创建后客户端稳定留在 Lobby
    runInAction(() => {
      harness.leagueClientData.gameflow.phase = 'Lobby'
      harness.leagueClientData.lobby.lobby = { gameConfig: { queueId: 2400 } }
    })

    await vi.advanceTimersByTimeAsync(1800)
    await flushAsync()

    expect(harness.state.pendingCreateLobbyQueueId).toBeNull()
    expect(harness.requestLobby).toHaveBeenCalledTimes(1)
  })

  it('does not call requestLobby when settling into Lobby fails before confirmation', async () => {
    const harness = createTestHarness()
    cleanups.push(harness.dispose)

    harness.getPhase.mockResolvedValue({ data: 'None' })
    harness.getLobby.mockRejectedValue(new Error('404'))

    harness.controller.watch()
    await flushAsync()

    for (let i = 0; i < 20; i += 1) {
      await vi.advanceTimersByTimeAsync(1800)
      await flushAsync()
      await vi.advanceTimersByTimeAsync(1)
      await flushAsync()
    }

    expect(harness.requestLobby).not.toHaveBeenCalled()
    expect(harness.state.pendingCreateLobbyQueueId).toBeNull()
    expect(harness.createQueueLobby).toHaveBeenCalledTimes(20)
  })

  it('stops matchmaking and disables auto-matchmaking after declining a ready check', async () => {
    const harness = createTestHarness()
    cleanups.push(harness.dispose)

    harness.state.setPendingCreateLobbyQueueId(null)
    harness.settings.autoMatchmakingEnabled = true
    harness.leagueClientData.gameflow.phase = 'ReadyCheck'

    harness.controller.watch()
    await flushAsync()

    harness.emitReadyCheck('Declined')
    await flushAsync()

    runInAction(() => {
      harness.leagueClientData.gameflow.phase = 'Matchmaking'
    })
    await flushAsync()

    expect(harness.deleteSearchMatch).toHaveBeenCalledTimes(1)
    expect(harness.setSetting).toHaveBeenCalledWith('autoMatchmakingEnabled', false)
  })

  it('keeps stop flag and auto-declines when a re-queued ReadyCheck causes 400 on deleteSearchMatch', async () => {
    const harness = createTestHarness()
    cleanups.push(harness.dispose)

    harness.state.setPendingCreateLobbyQueueId(null)
    harness.settings.autoAcceptEnabled = true
    harness.settings.autoMatchmakingEnabled = true
    harness.leagueClientData.gameflow.phase = 'ReadyCheck'
    harness.deleteSearchMatch
      .mockRejectedValueOnce(new Error('Request failed with status code 400'))
      .mockResolvedValueOnce({})

    harness.controller.watch()
    await flushAsync()

    harness.emitReadyCheck('Declined')
    await flushAsync()

    // 首次进入 Matchmaking，deleteSearchMatch 因秒进 ReadyCheck 失败返回 400
    runInAction(() => {
      harness.leagueClientData.gameflow.phase = 'Matchmaking'
    })
    await flushAsync()

    // 再次秒进 ReadyCheck：不得重新触发 auto-accept，而应自动补发 decline
    runInAction(() => {
      harness.leagueClientData.gameflow.phase = 'ReadyCheck'
    })
    await flushAsync()

    expect(harness.declineMatch).toHaveBeenCalledTimes(1)

    // 回到 Matchmaking 后自动重试 deleteSearchMatch 直至成功
    runInAction(() => {
      harness.leagueClientData.gameflow.phase = 'Matchmaking'
    })
    await flushAsync()

    expect(harness.deleteSearchMatch).toHaveBeenCalledTimes(2)
  })
})
