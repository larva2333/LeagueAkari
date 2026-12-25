import { automationCursorHud } from '@main/utils/automation-cursor-hud'
import { formatError } from '@shared/utils/errors'
import { compareShallow } from 'mobx'
import cp from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type { AutoGameflowActionController } from './action-controller'
import {
  AUTO_GAMEFLOW_PLAY_AGAIN_BUFFER_TIMEOUT,
  AUTO_GAMEFLOW_PLAY_AGAIN_WAIT_FOR_BALLOT_TIMEOUT,
  AUTO_GAMEFLOW_PLAY_AGAIN_WAIT_FOR_STATS_TIMEOUT,
  type AutoGameflowMainContext
} from './context'

export class AutoGameflowLobbyFlowController {
  private _pendingLobbyRetryTimer: NodeJS.Timeout | null = null
  private _pendingLobbyConfirmTimer: NodeJS.Timeout | null = null
  private _enterLobbyUiProcess: cp.ChildProcess | null = null
  private _enterLobbyUiScriptPath: string | null = null
  private _stopMatchmakingAfterDecline = false

  constructor(
    private readonly _context: AutoGameflowMainContext,
    private readonly _actionController: AutoGameflowActionController
  ) {}

  watch() {
    this._watchAutoAccept()
    this._watchAutoPlayAgain()
    this._watchAutoReconnect()
    this._watchPreEndOfGame()
    this._watchPendingCreateLobby()
  }

  dispose() {
    if (this._pendingLobbyRetryTimer) {
      clearTimeout(this._pendingLobbyRetryTimer)
      this._pendingLobbyRetryTimer = null
    }

    if (this._pendingLobbyConfirmTimer) {
      clearTimeout(this._pendingLobbyConfirmTimer)
      this._pendingLobbyConfirmTimer = null
    }

    automationCursorHud.end('pending-create-lobby')
    this._cleanupEnterLobbyUiHelper()
  }

  private _watchAutoAccept() {
    const { leagueClient, logger, mobxUtils, settingService, settings, state } = this._context
    let isStoppingSearchAfterDecline = false

    const stopMatchmakingAfterDecline = async (phase: string | null) => {
      if (!this._stopMatchmakingAfterDecline) {
        return
      }

      if (phase === 'Matchmaking') {
        if (isStoppingSearchAfterDecline) {
          return
        }

        isStoppingSearchAfterDecline = true
        try {
          await leagueClient.api.lobby.deleteSearchMatch()
          this._stopMatchmakingAfterDecline = false
          logger.info('Stopped matchmaking after declining ready check')
        } catch (error) {
          // 拒绝后服务器可能毫秒级再次弹出 ReadyCheck，此时 DELETE /search 会返回 400；
          // 保留标志位，待回到 Matchmaking 或自动再次拒绝后再重试。
          logger.warn(`Failed to stop matchmaking after declining: ${formatError(error)}`)
        } finally {
          isStoppingSearchAfterDecline = false
        }
        if (settings.autoMatchmakingEnabled) {
          await settingService.set('autoMatchmakingEnabled', false)
        }
        return
      }

      if (phase === 'Lobby') {
        this._stopMatchmakingAfterDecline = false
        if (settings.autoMatchmakingEnabled) {
          await settingService.set('autoMatchmakingEnabled', false)
          logger.info('Disabled auto-matchmaking after declining ready check')
        }
        return
      }

      if (
        phase === 'ChampSelect' ||
        phase === 'GameStart' ||
        phase === 'InProgress' ||
        phase === 'None' ||
        !leagueClient.state.isConnected
      ) {
        this._stopMatchmakingAfterDecline = false
      }
    }

    const declineRequeuedReadyCheck = async () => {
      try {
        await leagueClient.api.matchmaking.decline()
        logger.info('Auto-declined re-queued ready check after previous decline')
      } catch (error) {
        logger.warn(`Failed to auto-decline re-queued ready check: ${formatError(error)}`)
      }
    }

    mobxUtils.reaction(
      () => [leagueClient.data.gameflow.phase, leagueClient.state.isConnected] as const,
      ([phase]) => {
        void stopMatchmakingAfterDecline(phase)
      },
      { equals: compareShallow }
    )

    mobxUtils.reaction(
      () => leagueClient.data.gameflow.phase,
      (phase) => {
        if (phase === 'ReadyCheck' && this._stopMatchmakingAfterDecline) {
          this._actionController.cancelAutoAccept('declined')
          void declineRequeuedReadyCheck()
          return
        }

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
      if (event.data?.playerResponse === 'Declined') {
        this._stopMatchmakingAfterDecline = true
        this._actionController.cancelAutoAccept('declined')
        if (settings.autoMatchmakingEnabled) {
          void settingService.set('autoMatchmakingEnabled', false)
        }
        void stopMatchmakingAfterDecline(leagueClient.data.gameflow.phase)
      } else if (event.data?.playerResponse === 'Accepted') {
        this._actionController.cancelAutoAccept('accepted')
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

    let isAckingMasteryPopup = false

    const maybeAckChampionMasteryPopup = async () => {
      const phase = leagueClient.data.gameflow.phase
      if (
        isAckingMasteryPopup ||
        !settings.playAgainEnabled ||
        (phase !== 'PreEndOfGame' && phase !== 'EndOfGame' && phase !== 'Lobby')
      ) {
        return
      }

      isAckingMasteryPopup = true
      try {
        await this._actionController.ackChampionMasteryPopups()
      } finally {
        isAckingMasteryPopup = false
      }
    }

    leagueClient.events.on('/lol-champion-mastery/v1/notifications', async (event) => {
      if (event.eventType === 'Delete') {
        return
      }

      await maybeAckChampionMasteryPopup()
    })

    leagueClient.events.on('/lol-rms/v1/champion-mastery-leaveup-update', async (event) => {
      if (event.eventType === 'Delete') {
        return
      }

      await maybeAckChampionMasteryPopup()
    })

    // 进入结算阶段时重置去重集合，并主动查询一次当前卡住的弹窗事件
    mobxUtils.reaction(
      () => [leagueClient.data.gameflow.phase, settings.playAgainEnabled] as const,
      async ([phase, enabled], previous) => {
        if (phase !== 'Lobby' && this._enterLobbyUiProcess) {
          this._cleanupEnterLobbyUiHelper()
        }

        if (phase !== 'PreEndOfGame' && phase !== 'EndOfGame') {
          completedEvents.clear()
          if (enabled && phase === 'Lobby') {
            const prevPhase = previous?.[0]
            await Promise.allSettled([
              this._actionController.ackHonorPopups(),
              this._actionController.ackChampionMasteryPopups()
            ])
            if (
              prevPhase === 'WaitingForStats' ||
              prevPhase === 'PreEndOfGame' ||
              prevPhase === 'EndOfGame'
            ) {
              try {
                const lobbyResponse = await leagueClient.api.lobby.getLobby()
                logger.info(
                  `Returned to lobby after game (queueId=${lobbyResponse.data?.gameConfig?.queueId ?? 'none'}, members=${lobbyResponse.data?.members?.length ?? 0})`
                )
              } catch (error) {
                logger.warn(
                  `Entered Lobby phase after game, but failed to read lobby state: ${formatError(error)}`
                )
              }
              void this._enterLobbyUi(undefined, false, true)
            }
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

  private _watchPendingCreateLobby() {
    const { leagueClient, logger, mobxUtils, state } = this._context
    const hudTaskId = 'pending-create-lobby'
    const maxRetries = 20
    const retryDelayMs = 1500
    const confirmDelayMs = 1800
    let retries = 0
    let isCreating = false
    let isConfirming = false
    let hudStarted = false

    const startHud = (label: string) => {
      if (!hudStarted) {
        hudStarted = true
        automationCursorHud.start({
          id: hudTaskId,
          label,
          onAbort: () => {
            logger.info('Pending create lobby aborted via F1')
            clearRetryTimer()
            clearConfirmTimer()
            this._cleanupEnterLobbyUiHelper()
            state.setPendingCreateLobbyQueueId(null)
          }
        })
      } else {
        automationCursorHud.update(hudTaskId, label)
      }
    }

    const endHud = () => {
      if (hudStarted) {
        hudStarted = false
        automationCursorHud.end(hudTaskId)
      }
    }

    const clearRetryTimer = () => {
      if (this._pendingLobbyRetryTimer) {
        clearTimeout(this._pendingLobbyRetryTimer)
        this._pendingLobbyRetryTimer = null
      }
    }

    const clearConfirmTimer = () => {
      if (this._pendingLobbyConfirmTimer) {
        clearTimeout(this._pendingLobbyConfirmTimer)
        this._pendingLobbyConfirmTimer = null
      }
    }

    const scheduleRetry = (
      queueId: number,
      errorMessage?: string,
      delayMs = retryDelayMs,
      reasonLabel = '客户端未就绪'
    ) => {
      retries += 1
      if (retries >= maxRetries) {
        logger.warn(
          `Failed to auto-create lobby for queue ${queueId} after ${maxRetries} attempts${
            errorMessage ? `: ${errorMessage}` : ''
          }`
        )
        endHud()
        if (state.pendingCreateLobbyQueueId === queueId) {
          state.setPendingCreateLobbyQueueId(null)
        }
        return
      }

      startHud(`自动建房：${reasonLabel}，等待第 ${retries + 1} 次重试…`)
      clearRetryTimer()
      this._pendingLobbyRetryTimer = setTimeout(() => {
        this._pendingLobbyRetryTimer = null
        void tryCreateLobby()
      }, delayMs)
    }

    const handoffToEnterLobbyUi = async (queueId: number, verifiedByApi = false) => {
      automationCursorHud.start({
        id: 'enter-lobby-ui',
        label: '进入房间：正在定位客户端窗口…',
        onAbort: () => {
          logger.info('Enter lobby UI helper aborted via F1')
          clearRetryTimer()
          clearConfirmTimer()
          this._cleanupEnterLobbyUiHelper()
        }
      })
      state.setPendingCreateLobbyQueueId(null)
      endHud()
      await this._enterLobbyUi(queueId, verifiedByApi)
    }

    const confirmLobbyCreated = async (queueId: number) => {
      if (state.pendingCreateLobbyQueueId !== queueId || !leagueClient.state.isConnected) {
        return
      }

      const cachedPhase = leagueClient.data.gameflow.phase
      if (
        cachedPhase === 'ChampSelect' ||
        cachedPhase === 'GameStart' ||
        cachedPhase === 'InProgress'
      ) {
        logger.info(`Clear pending create lobby (${queueId}) because phase is ${cachedPhase}`)
        endHud()
        state.setPendingCreateLobbyQueueId(null)
        return
      }

      isConfirming = true
      try {
        const [phaseResponse, lobbyResponse] = await Promise.all([
          leagueClient.api.gameflow.getPhase(),
          leagueClient.api.lobby.getLobby()
        ])

        if (state.pendingCreateLobbyQueueId !== queueId) {
          return
        }

        const actualPhase = phaseResponse.data
        const actualQueueId = lobbyResponse.data?.gameConfig?.queueId

        if (actualPhase === 'Lobby' && actualQueueId === queueId) {
          logger.info(`Auto-created lobby for queue ${queueId} confirmed after client launch`)
          await handoffToEnterLobbyUi(queueId, true)
          return
        }

        logger.warn(
          `Auto-created lobby for queue ${queueId} did not persist (phase=${actualPhase}, actualQueueId=${actualQueueId ?? 'none'}), retrying`
        )
        scheduleRetry(queueId, undefined, 0, '房间被重置')
      } catch (error) {
        if (state.pendingCreateLobbyQueueId !== queueId) {
          return
        }

        const errorMessage = formatError(error)
        logger.warn(
          `Auto-created lobby for queue ${queueId} was lost after creation (phase=${leagueClient.data.gameflow.phase}): ${errorMessage}`
        )
        scheduleRetry(queueId, errorMessage, 0, '房间被重置')
      } finally {
        isConfirming = false
      }
    }

    const tryCreateLobby = async () => {
      const queueId = state.pendingCreateLobbyQueueId
      if (
        queueId === null ||
        isCreating ||
        isConfirming ||
        this._pendingLobbyConfirmTimer !== null
      ) {
        return
      }

      if (!leagueClient.state.isConnected) {
        startHud('自动建房：等待英雄联盟客户端启动…')
        return
      }

      const phase = leagueClient.data.gameflow.phase
      if (phase === 'ChampSelect' || phase === 'GameStart' || phase === 'InProgress') {
        logger.info(`Clear pending create lobby (${queueId}) because phase is ${phase}`)
        endHud()
        state.setPendingCreateLobbyQueueId(null)
        return
      }

      if (phase !== 'None' && phase !== 'Lobby') {
        startHud('自动建房：客户端已连接，等待就绪…')
        return
      }

      if (phase === 'Lobby' && leagueClient.data.lobby.lobby?.gameConfig?.queueId === queueId) {
        logger.info(`Already in lobby for queue ${queueId}, ensuring lobby UI is visible`)
        await handoffToEnterLobbyUi(queueId)
        return
      }

      isCreating = true
      startHud(`自动建房：正在创建房间（队列 ${queueId}）…`)
      try {
        await leagueClient.api.lobby.createQueueLobby(queueId)
        if (state.pendingCreateLobbyQueueId !== queueId) {
          return
        }

        // 客户端刚启动时可能先返回 200 进入 Lobby，随后因状态同步被踢回 None（NO_QUEUE_SELECTED / KICKED）
        // 延迟确认真实房间状态后再清空待创建队列并发起 requestLobby，避免误判成功或卡在 LobbyRequested
        logger.info(
          `Requested lobby creation for queue ${queueId}, waiting ${confirmDelayMs}ms to confirm stability`
        )
        startHud(`自动建房：正在确认房间状态（队列 ${queueId}）…`)
        clearRetryTimer()
        clearConfirmTimer()
        this._pendingLobbyConfirmTimer = setTimeout(() => {
          this._pendingLobbyConfirmTimer = null
          void confirmLobbyCreated(queueId)
        }, confirmDelayMs)
      } catch (error) {
        scheduleRetry(queueId, formatError(error))
      } finally {
        isCreating = false
      }
    }

    mobxUtils.reaction(
      () =>
        [
          state.pendingCreateLobbyQueueId,
          leagueClient.state.isConnected,
          leagueClient.data.gameflow.phase
        ] as const,
      ([queueId]) => {
        if (queueId === null) {
          retries = 0
          clearRetryTimer()
          clearConfirmTimer()
          endHud()
          return
        }

        void tryCreateLobby()
      },
      { equals: compareShallow, fireImmediately: true }
    )
  }

  private async _enterLobbyUi(
    expectedQueueId?: number,
    verifiedByApi = false,
    skipRequestLobby = false
  ) {
    const { leagueClient, logger } = this._context

    const isExpectedLobbyReady = () => {
      if (!leagueClient.state.isConnected || leagueClient.data.gameflow.phase !== 'Lobby') {
        return false
      }

      const currentQueueId = leagueClient.data.lobby.lobby?.gameConfig?.queueId
      if (
        expectedQueueId !== undefined &&
        currentQueueId !== undefined &&
        currentQueueId !== expectedQueueId
      ) {
        return false
      }

      return true
    }

    if (!verifiedByApi && !isExpectedLobbyReady()) {
      logger.info(
        `Skip entering lobby UI because client is not in expected lobby (phase=${leagueClient.data.gameflow.phase}, expectedQueueId=${expectedQueueId ?? 'any'})`
      )
      automationCursorHud.end('enter-lobby-ui')
      return
    }

    if (!skipRequestLobby) {
      try {
        await leagueClient.api.gameflow.requestLobby()
      } catch {
        // Some client phases or regions return non-2xx here; fallback to UI helper below
      }
    }

    if (!isExpectedLobbyReady()) {
      logger.info(
        `Skip enter-lobby UI helper because client left expected lobby (phase=${leagueClient.data.gameflow.phase}, expectedQueueId=${expectedQueueId ?? 'any'})`
      )
      automationCursorHud.end('enter-lobby-ui')
      return
    }

    if (process.platform !== 'win32') {
      automationCursorHud.end('enter-lobby-ui')
      return
    }

    this._cleanupEnterLobbyUiHelper(false)

    const script = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      '$OutputEncoding = [System.Text.Encoding]::UTF8',
      "$ErrorActionPreference = 'SilentlyContinue'",
      'Add-Type -AssemblyName System.Drawing',
      'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
      '$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]',
      '$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]',
      '$null = [Windows.Storage.StorageFile, Windows.Foundation, ContentType = WindowsRuntime]',
      '$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]',
      '',
      'Add-Type @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public static class LolLobbyWin32 {',
      '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }',
      '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }',
      '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
      '  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);',
      '  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);',
      '  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
      '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
      '  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);',
      '  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);',
      '}',
      '"@',
      '[void][LolLobbyWin32]::SetProcessDPIAware()',
      '',
      '$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {',
      "  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'",
      '})[0]',
      'function Await($op, $type) {',
      '  $m = $asTaskGeneric.MakeGenericMethod($type)',
      '  $t = $m.Invoke($null, @($op))',
      '  $t.Wait()',
      '  return $t.Result',
      '}',
      '',
      '$ocrEngine = $null',
      'try {',
      "  $lang = New-Object Windows.Globalization.Language('zh-Hans-CN')",
      '  $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)',
      '} catch {}',
      '',
      'function Read-RegionText($x, $y, $w, $h, $scale) {',
      "  if (-not $ocrEngine -or $w -le 8 -or $h -le 8) { return '' }",
      '  $bmp = New-Object System.Drawing.Bitmap($w, $h)',
      '  $g = [System.Drawing.Graphics]::FromImage($bmp)',
      '  $g.CopyFromScreen($x, $y, 0, 0, $bmp.Size)',
      '  $g.Dispose()',
      '  $scaled = New-Object System.Drawing.Bitmap([int]($w * $scale), [int]($h * $scale))',
      '  $sg = [System.Drawing.Graphics]::FromImage($scaled)',
      '  $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
      '  $sg.DrawImage($bmp, (New-Object System.Drawing.Rectangle(0, 0, $scaled.Width, $scaled.Height)), (New-Object System.Drawing.Rectangle(0, 0, $w, $h)), [System.Drawing.GraphicsUnit]::Pixel)',
      '  $sg.Dispose()',
      '  $bmp.Dispose()',
      "  $tmp = [System.IO.Path]::GetTempFileName() + '.png'",
      '  $scaled.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)',
      '  $scaled.Dispose()',
      '  try {',
      '    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($tmp)) ([Windows.Storage.StorageFile])',
      '    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])',
      '    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])',
      '    $softwareBmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])',
      '    $result = Await ($ocrEngine.RecognizeAsync($softwareBmp)) ([Windows.Media.Ocr.OcrResult])',
      '    $stream.Dispose()',
      "    return ($result.Text -replace '\\s+', '')",
      '  } finally {',
      '    Remove-Item $tmp -Force -ErrorAction SilentlyContinue',
      '  }',
      '}',
      '',
      'Start-Sleep -Milliseconds 1200',
      '$focusAttempts = 0',
      '$clicked = $false',
      '$lastBottomText = ""',
      '$lastTopLeftText = ""',
      '$lastLobbyHintText = ""',
      '$deadline = (Get-Date).AddSeconds(10)',
      'while ((Get-Date) -lt $deadline) {',
      "  $win = Get-Process -Name 'LeagueClientUx' -ErrorAction SilentlyContinue |",
      '    Where-Object { $_.MainWindowHandle -ne 0 } |',
      '    Select-Object -First 1',
      '  if (-not $win) {',
      '    Start-Sleep -Milliseconds 500',
      '    continue',
      '  }',
      '  $hwnd = $win.MainWindowHandle',
      '  if (-not [LolLobbyWin32]::IsWindowVisible($hwnd)) {',
      '    Start-Sleep -Milliseconds 500',
      '    continue',
      '  }',
      '  if ([LolLobbyWin32]::GetForegroundWindow() -ne $hwnd) {',
      '    if ($focusAttempts -lt 2) {',
      '      $focusAttempts++',
      '      if ([LolLobbyWin32]::IsIconic($hwnd)) {',
      '        [void][LolLobbyWin32]::ShowWindow($hwnd, 9)',
      '        Start-Sleep -Milliseconds 250',
      '      }',
      '      [void][LolLobbyWin32]::SetForegroundWindow($hwnd)',
      '      Start-Sleep -Milliseconds 250',
      '    } else {',
      "      Write-Output 'SKIP_NOT_FOREGROUND'",
      '      exit 0',
      '    }',
      '    if ([LolLobbyWin32]::GetForegroundWindow() -ne $hwnd) {',
      '      Start-Sleep -Milliseconds 450',
      '      continue',
      '    }',
      '  }',
      '  $r = New-Object LolLobbyWin32+RECT',
      '  [void][LolLobbyWin32]::GetClientRect($hwnd, [ref]$r)',
      '  $w = $r.Right - $r.Left',
      '  $h = $r.Bottom - $r.Top',
      '  if ($w -lt 800 -or $h -lt 450) {',
      '    Start-Sleep -Milliseconds 500',
      '    continue',
      '  }',
      '  $pt = New-Object LolLobbyWin32+POINT',
      '  [void][LolLobbyWin32]::ClientToScreen($hwnd, [ref]$pt)',
      '',
      '  $bottomText = Read-RegionText ([int]($pt.X + $w * 0.28)) ([int]($pt.Y + $h * 0.89)) ([int]($w * 0.30)) ([int]($h * 0.10)) 2.0',
      '  $lastBottomText = $bottomText',
      "  if ($bottomText -match '寻找对局|开始|排队|匹配|取消') {",
      "    if ($clicked) { Write-Output 'ENTERED_LOBBY_UI' } else { Write-Output 'ALREADY_IN_LOBBY_UI' }",
      '    exit 0',
      '  }',
      '',
      '  # 底部按钮偶发漏识时，补充识别房间独有特征（模式名/随机地图/聊天输入框）避免误挂提示',
      '  $lobbyHintText = Read-RegionText ([int]($pt.X + $w * 0.08)) ([int]($pt.Y + $h * 0.08)) ([int]($w * 0.44)) ([int]($h * 0.14)) 2.0',
      '  $lastLobbyHintText = $lobbyHintText',
      "  if ($lobbyHintText -match '随机地图|大乱斗|召唤师峡谷|斗魂竞技场') {",
      "    if ($clicked) { Write-Output 'ENTERED_LOBBY_UI' } else { Write-Output 'ALREADY_IN_LOBBY_UI' }",
      '    exit 0',
      '  }',
      '  $chatHintText = Read-RegionText ([int]($pt.X + $w * 0.02)) ([int]($pt.Y + $h * 0.88)) ([int]($w * 0.22)) ([int]($h * 0.10)) 2.0',
      "  if ($chatHintText -match '在这里输|在泫里') {",
      "    if ($clicked) { Write-Output 'ENTERED_LOBBY_UI' } else { Write-Output 'ALREADY_IN_LOBBY_UI' }",
      '    exit 0',
      '  }',
      '',
      '  $modalBtnX = [int]($pt.X + $w * 0.42)',
      '  $modalBtnY = [int]($pt.Y + $h * 0.90)',
      '  $modalBtnW = [int]($w * 0.16)',
      '  $modalBtnH = [int]($h * 0.08)',
      '  $modalBtnText = Read-RegionText $modalBtnX $modalBtnY $modalBtnW $modalBtnH 2.0',
      "  if ($modalBtnText -match '好的|确定|继续|跳过|再玩一局|再来一局') {",
      '    if ([LolLobbyWin32]::GetForegroundWindow() -ne $hwnd) { continue }',
      '    $cx = [int]($pt.X + $w * 0.50)',
      '    $cy = [int]($pt.Y + $h * 0.945)',
      '    [void][LolLobbyWin32]::SetCursorPos($cx, $cy)',
      '    Start-Sleep -Milliseconds 80',
      '    [LolLobbyWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)',
      '    Start-Sleep -Milliseconds 90',
      '    [LolLobbyWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)',
      '    $clicked = $true',
      '    Write-Output "CLICKED_MODAL_BTN $cx,$cy text=$modalBtnText"',
      '    Start-Sleep -Milliseconds 700',
      '    continue',
      '  }',
      '',
      '  $topLeftX = [int]($pt.X + $w * 0.045)',
      '  $topLeftY = [int]($pt.Y + $h * 0.025)',
      '  $topLeftW = [int]($w * 0.115)',
      '  $topLeftH = [int]($h * 0.065)',
      '  $topLeftText = Read-RegionText $topLeftX $topLeftY $topLeftW $topLeftH 2.0',
      '  if (-not $topLeftText) {',
      '    $topLeftText = Read-RegionText $topLeftX $topLeftY $topLeftW $topLeftH 3.0',
      '  }',
      '  $lastTopLeftText = $topLeftText',
      "  if ($topLeftText.Contains('房间')) {",
      '    if ([LolLobbyWin32]::GetForegroundWindow() -ne $hwnd) { continue }',
      '    $cx = [int]($topLeftX + $topLeftW * 0.5)',
      '    $cy = [int]($topLeftY + $topLeftH * 0.5)',
      '    [void][LolLobbyWin32]::SetCursorPos($cx, $cy)',
      '    Start-Sleep -Milliseconds 80',
      '    [LolLobbyWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)',
      '    Start-Sleep -Milliseconds 90',
      '    [LolLobbyWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)',
      '    $clicked = $true',
      '    Write-Output "CLICKED_LOBBY_TAB $cx,$cy text=$topLeftText"',
      '    Start-Sleep -Milliseconds 900',
      '    continue',
      '  }',
      '  Start-Sleep -Milliseconds 600',
      '}',
      'Write-Output "ENTER_LOBBY_UI_TIMEOUT bottom=[$lastBottomText] hint=[$lastLobbyHintText] topLeft=[$lastTopLeftText]"',
      'exit 0'
    ].join('\r\n')

    const scriptPath = path.join(os.tmpdir(), `league-akari-enter-lobby-${Date.now()}.ps1`)
    try {
      fs.writeFileSync(scriptPath, `\uFEFF${script}`, 'utf8')
    } catch (error) {
      logger.warn('Failed to write enter-lobby helper script', error)
      automationCursorHud.end('enter-lobby-ui')
      return
    }

    this._enterLobbyUiScriptPath = scriptPath
    automationCursorHud.start({
      id: 'enter-lobby-ui',
      label: '进入房间：正在定位客户端窗口…',
      onAbort: () => {
        logger.info('Enter lobby UI helper aborted via F1')
        if (this._pendingLobbyRetryTimer) {
          clearTimeout(this._pendingLobbyRetryTimer)
          this._pendingLobbyRetryTimer = null
        }
        if (this._pendingLobbyConfirmTimer) {
          clearTimeout(this._pendingLobbyConfirmTimer)
          this._pendingLobbyConfirmTimer = null
        }
        this._cleanupEnterLobbyUiHelper()
      }
    })
    const child = cp.spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
    )
    this._enterLobbyUiProcess = child

    child.on('error', (error) => {
      logger.warn('Failed to spawn enter-lobby helper', error)
    })
    child.stdout?.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim()
      if (text) {
        logger.info(`Enter lobby UI helper: ${text}`)
        if (text.startsWith('CLICKED_MODAL_BTN')) {
          automationCursorHud.update('enter-lobby-ui', '进入房间：已点击确认弹窗…')
        } else if (text.startsWith('CLICKED_LOBBY_TAB')) {
          automationCursorHud.update('enter-lobby-ui', '进入房间：已点击「房间」标签…')
        } else if (text.includes('ALREADY_IN_LOBBY_UI') || text.includes('ENTERED_LOBBY_UI')) {
          automationCursorHud.end('enter-lobby-ui')
        }
      }
    })
    child.stderr?.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim()
      if (text) {
        logger.warn(`Enter lobby UI helper stderr: ${text}`)
      }
    })
    child.on('exit', () => {
      if (this._enterLobbyUiProcess === child) {
        this._enterLobbyUiProcess = null
        automationCursorHud.end('enter-lobby-ui')
      }
      if (this._enterLobbyUiScriptPath === scriptPath) {
        this._enterLobbyUiScriptPath = null
      }
      fs.promises.rm(scriptPath, { force: true }).catch(() => undefined)
    })
  }

  private _cleanupEnterLobbyUiHelper(endHud = true) {
    if (endHud) {
      automationCursorHud.end('enter-lobby-ui')
    }
    if (this._enterLobbyUiProcess && !this._enterLobbyUiProcess.killed) {
      try {
        this._enterLobbyUiProcess.kill()
      } catch {}
      this._enterLobbyUiProcess = null
    }
    if (this._enterLobbyUiScriptPath) {
      const scriptPath = this._enterLobbyUiScriptPath
      this._enterLobbyUiScriptPath = null
      fs.promises.rm(scriptPath, { force: true }).catch(() => undefined)
    }
  }
}
