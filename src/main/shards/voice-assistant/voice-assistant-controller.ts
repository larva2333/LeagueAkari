import type {
  VoiceAssistantPreviewResult,
  VoiceAssistantReplacementRule
} from '@shared/shards/voice-assistant'
import { Menu, powerMonitor } from 'electron'
import i18next from 'i18next'
import { runInAction } from 'mobx'

import type { VoiceAssistantMainContext } from './context'
import { shouldRunVoiceAssistant } from './platform'
import {
  applyReplacements,
  formatChatPayload,
  parseHotkeyToVirtualKeys,
  sanitizeChatMessage
} from './text-processor'
import { type BridgePttEvent, VoiceAssistantBridgeController } from './win32-bridge-controller'

const CLIPBOARD_POLL_INTERVAL_MS = 80
const STABLE_COMMIT_DELAY_MS = 350
const EXTEND_ON_CHANGE_MS = 450
const WATCHDOG_INTERVAL_MS = 5000
const MAX_LISTENING_DURATION_MS = 35_000
const MAX_TRANSITION_DURATION_MS = 18_000
const RENDERER_HEARTBEAT_TIMEOUT_MS = 20_000
const POWER_EVENT_HEAL_DELAY_MS = 1500
const TRANSITION_STATUS_TEXTS = new Set(['识别中', '启动中', '修复中'])

function readHwndString(handle: Buffer | null): string {
  if (!handle || handle.length === 0) {
    return '0'
  }

  if (handle.length >= 8) {
    return handle.readBigUInt64LE(0).toString()
  }

  return handle.readUInt32LE(0).toString()
}

export class VoiceAssistantController {
  private readonly _bridge: VoiceAssistantBridgeController
  private _listenGen = 0
  private _clipSeq = 0
  private _prevHwnd = '0'
  private _gameHwnd = '0'
  private _fromGame = false
  private _imeTyping = false
  private _pollTimer: NodeJS.Timeout | null = null
  private _watchdogTimer: NodeJS.Timeout | null = null
  private _powerHealTimer: NodeJS.Timeout | null = null
  private _listeningStartedAt = 0
  private _statusChangedAt = Date.now()
  private _lastRendererHeartbeatAt = Date.now()
  private _powerResumeHandler: (() => void) | null = null
  private _powerUnlockHandler: (() => void) | null = null
  private _pollDeadline = 0
  private _lastClipText = ''
  private _stableSince = 0

  constructor(private readonly _context: VoiceAssistantMainContext) {
    this._bridge = new VoiceAssistantBridgeController(_context.logger)
    this._bindBridgeEvents()
  }

  init() {
    if (!shouldRunVoiceAssistant()) {
      return
    }

    const { mobxUtils, settings, windowManager } = this._context

    mobxUtils.reaction(
      () => settings.enabled,
      (enabled) => {
        if (enabled) {
          this._startBridge()
        } else {
          this._stopBridge()
        }
      },
      { fireImmediately: true }
    )

    mobxUtils.reaction(
      () => ({
        pushToTalkKey: settings.pushToTalkKey,
        toggleAllChatKey: settings.toggleAllChatKey,
        panelHotkey: settings.panelHotkey,
        gameWindowOnly: settings.gameWindowOnly,
        keywords: [...settings.gameWindowKeywords],
        overlayReady: windowManager.voiceAssistantWindow.state.ready
      }),
      () => {
        void this._syncBridgeConfig()
      }
    )

    mobxUtils.reaction(
      () => [settings.gameWindowOnly, settings.sendAllChat] as const,
      ([gameWindowOnly, sendAllChat], previous) => {
        if (!previous || this._context.state.listening) {
          return
        }

        if (gameWindowOnly !== previous[0]) {
          this._setStatus(gameWindowOnly ? '仅游戏窗口' : '全窗口识别', 'muted')
        } else if (sendAllChat !== previous[1]) {
          this._setStatus(sendAllChat ? '所有人聊天' : '队伍聊天', 'muted')
        }
      }
    )

    this._startWatchdog()
    this._bindPowerMonitor()
  }

  dispose() {
    this._clearPollTimer()
    this._clearWatchdogTimer()
    this._clearPowerHealTimer()
    this._unbindPowerMonitor()
    this._bridge.dispose()
  }

  recordRendererHeartbeat() {
    this._lastRendererHeartbeatAt = Date.now()
  }

  showContextMenu() {
    const { ipc, namespace, settings, settingService, windowManager } = this._context
    const overlayWindow = windowManager.voiceAssistantWindow

    const menu = Menu.buildFromTemplate([
      {
        label: i18next.t(
          settings.sendAllChat
            ? 'tray.voiceAssistant.switchTeamChat'
            : 'tray.voiceAssistant.switchAllChat'
        ),
        type: 'normal',
        click: () => {
          void settingService.set('sendAllChat', !settings.sendAllChat)
        }
      },
      { type: 'separator' },
      {
        label: i18next.t('tray.voiceAssistant.repair'),
        type: 'normal',
        click: () => this.repair()
      },
      {
        label: i18next.t('tray.voiceAssistant.rebuildPanel'),
        type: 'normal',
        click: () => this.repair({ rebuildWindow: true })
      },
      {
        label: i18next.t('tray.voiceAssistant.resetPosition'),
        type: 'normal',
        click: () => overlayWindow.resetPosition()
      },
      { type: 'separator' },
      {
        label: i18next.t('tray.voiceAssistant.settings'),
        type: 'normal',
        click: () => {
          windowManager.mainWindow.showOrRestore()
          ipc.sendEvent(namespace, 'open-settings')
        }
      },
      {
        label: i18next.t('tray.voiceAssistant.hidePanel'),
        type: 'normal',
        click: () => overlayWindow.hide()
      }
    ])

    const targetWindow = overlayWindow.window
    menu.popup({
      window: targetWindow && !targetWindow.isDestroyed() ? targetWindow : undefined
    })
  }

  setImeTyping(active: boolean) {
    this._imeTyping = Boolean(active)
    void this._syncBridgeConfig()
  }

  syncOverlayHandle() {
    void this._syncBridgeConfig()
  }

  repair(options?: { rebuildWindow?: boolean }) {
    this._clearPollTimer()
    this._listenGen += 1
    this._clipSeq = 0
    this._lastClipText = ''
    this._listeningStartedAt = 0
    this._lastRendererHeartbeatAt = Date.now()

    runInAction(() => {
      this._context.state.setListening(false)
      this._context.state.setStatus('修复中', 'gold')
    })

    if (options?.rebuildWindow) {
      this._context.windowManager.voiceAssistantWindow.rebuildWindow()
    } else {
      this._context.windowManager.voiceAssistantWindow.resetOverlayBehavior()
    }

    if (this._context.settings.enabled && shouldRunVoiceAssistant()) {
      this._bridge.restart(options?.rebuildWindow ? 'manual-rebuild' : 'manual-repair')
    } else {
      this._setStatus('已停用', 'muted')
    }
  }

  previewReplacement(
    rawText: string,
    overrideRules?: VoiceAssistantReplacementRule[]
  ): VoiceAssistantPreviewResult {
    const raw = String(rawText ?? '')
    const rules = Array.isArray(overrideRules) ? overrideRules : this._context.settings.replacements
    const replaced = applyReplacements(raw, rules)
    const sanitized = sanitizeChatMessage(replaced)
    const finalMessage = formatChatPayload(replaced, this._context.settings.sendAllChat)

    return {
      raw,
      replaced,
      sanitized,
      finalMessage
    }
  }

  private _bindBridgeEvents() {
    this._bridge.on('ready', (event) => {
      runInAction(() => {
        this._context.state.setHelperRunning(true)
        this._context.state.setIsAdmin(event.isAdmin)
      })

      if (!event.isAdmin) {
        this._setStatus('请用管理员启动', 'muted')
      } else if (this._context.settings.gameWindowOnly) {
        this._setStatus('仅游戏窗口', 'muted')
      } else {
        this._setStatus('就绪', 'muted')
      }

      void this._syncBridgeConfig()
      this._context.logger.info('Voice assistant Win32 bridge ready', {
        isAdmin: event.isAdmin
      })
    })

    this._bridge.on('exit', () => {
      runInAction(() => {
        this._context.state.setHelperRunning(false)
        this._context.state.setListening(false)
      })
    })

    this._bridge.on('matchStatus', (event) => {
      runInAction(() => {
        this._context.state.setInGameMatchAlive(event.alive)
      })
    })

    this._bridge.on('toggleAllChat', () => {
      const next = !this._context.settings.sendAllChat
      void this._context.settingService.set('sendAllChat', next)
    })

    this._bridge.on('togglePanel', () => {
      this._context.windowManager.voiceAssistantWindow.toggleVisibility()
    })

    this._bridge.on('ptt', (event) => {
      this._handlePttEvent(event)
    })
  }

  private _startBridge() {
    this._setStatus('启动中', 'gold')
    this._bridge.start()
  }

  private _stopBridge() {
    this._clearPollTimer()
    this._listenGen += 1
    this._bridge.stop()
    runInAction(() => {
      this._context.state.setHelperRunning(false)
      this._context.state.setListening(false)
      this._context.state.setStatus('已停用', 'muted')
    })
  }

  private _overlayHwnd(): string {
    return readHwndString(this._context.windowManager.voiceAssistantWindow.getNativeWindowHandle())
  }

  private async _syncBridgeConfig() {
    if (!this._bridge.isRunning) {
      return
    }

    const { settings } = this._context
    let pttVk = 0xa5
    let toggleAllVk = 0xa1
    let panelVk = 0

    try {
      const pttKeys = parseHotkeyToVirtualKeys(settings.pushToTalkKey)
      if (pttKeys.length === 1) {
        pttVk = pttKeys[0]
      }
    } catch {
      this._context.logger.warn('Invalid push-to-talk hotkey', settings.pushToTalkKey)
    }

    if (settings.toggleAllChatKey.trim()) {
      try {
        const toggleKeys = parseHotkeyToVirtualKeys(settings.toggleAllChatKey)
        if (toggleKeys.length === 1) {
          toggleAllVk = toggleKeys[0]
        }
      } catch {
        toggleAllVk = 0
        this._context.logger.warn('Invalid toggle-all-chat hotkey', settings.toggleAllChatKey)
      }
    } else {
      toggleAllVk = 0
    }

    if (settings.panelHotkey.trim()) {
      try {
        const panelKeys = parseHotkeyToVirtualKeys(settings.panelHotkey)
        if (panelKeys.length === 1) {
          panelVk = panelKeys[0]
        }
      } catch {
        this._context.logger.warn('Invalid panel hotkey', settings.panelHotkey)
      }
    }

    try {
      await this._bridge.sendCommand('configure', {
        pttVk,
        toggleAllVk,
        panelVk,
        gameOnly: settings.gameWindowOnly,
        keywords: [...settings.gameWindowKeywords],
        overlayHwnd: this._overlayHwnd(),
        imeTyping: this._imeTyping
      })
    } catch (error) {
      this._context.logger.warn('Failed to configure voice assistant bridge', error)
    }
  }

  private _handlePttEvent(event: BridgePttEvent) {
    if (event.dropped) {
      if (this._context.settings.gameWindowOnly) {
        this._setStatus('请切到游戏', 'gold')
      }
      return
    }

    if (event.down) {
      this._startListen(event)
    } else if (this._context.state.listening) {
      this._stopListen()
    }
  }

  private _startListen(event: BridgePttEvent) {
    if (this._context.settings.gameWindowOnly && !event.inGameContext) {
      this._setStatus('请切到游戏', 'gold')
      return
    }

    this._clearPollTimer()
    this._listenGen += 1
    this._clipSeq = event.clipSeq
    this._prevHwnd = event.fgHwnd || '0'
    this._fromGame = event.inGameContext
    this._gameHwnd = event.inGameContext ? event.gameHwnd || '0' : '0'
    this._lastClipText = ''
    this._listeningStartedAt = Date.now()

    runInAction(() => {
      this._context.state.setListening(true)
      this._context.state.setStatus(this._fromGame ? '对局识别中' : '非游戏识别中', 'green')
    })

    const overlayHwnd = this._overlayHwnd()
    if (overlayHwnd !== '0') {
      void this._bridge
        .sendCommand('armFocus', {
          overlayHwnd,
          stealFocus: !this._fromGame
        })
        .catch(() => {})
    }

    this._context.logger.info('Voice assistant listening started', {
      inGame: this._fromGame,
      clipSeq: this._clipSeq,
      prevHwnd: this._prevHwnd,
      gameHwnd: this._gameHwnd
    })
  }

  private _stopListen() {
    const gen = this._listenGen
    this._listeningStartedAt = 0
    runInAction(() => {
      this._context.state.setListening(false)
      this._context.state.setStatus('识别中', 'gold')
    })
    this._statusChangedAt = Date.now()

    void this._bridge.sendCommand('releaseModifiers').catch(() => {})

    const waitMs = Math.max(400, this._context.settings.voiceCommitWaitMs)
    this._pollDeadline = Date.now() + waitMs
    this._lastClipText = ''
    this._stableSince = Date.now()

    this._schedulePoll(gen)
  }

  private _schedulePoll(gen: number) {
    this._clearPollTimer()
    this._pollTimer = setTimeout(() => {
      void this._pollClipboard(gen)
    }, CLIPBOARD_POLL_INTERVAL_MS)
  }

  private async _pollClipboard(gen: number) {
    if (gen !== this._listenGen) {
      return
    }

    let current = ''
    try {
      const result = await this._bridge.sendCommand<{ seq: number; text: string }>('readClipboard')
      if (this._clipSeq && result.seq !== this._clipSeq && result.text) {
        current = result.text.trim()
      }
    } catch {
      // Ignore transient clipboard read errors while polling.
    }

    if (gen !== this._listenGen) {
      return
    }

    const now = Date.now()
    if (current && current !== this._lastClipText) {
      this._lastClipText = current
      this._stableSince = now
      this._pollDeadline = Math.max(this._pollDeadline, now + EXTEND_ON_CHANGE_MS)
    }

    if (
      (this._lastClipText && now - this._stableSince > STABLE_COMMIT_DELAY_MS) ||
      now >= this._pollDeadline
    ) {
      await this._finishListen(this._lastClipText.trim(), gen)
      return
    }

    this._schedulePoll(gen)
  }

  private async _finishListen(rawText: string, gen: number) {
    if (gen !== this._listenGen) {
      return
    }

    let text = rawText
    if (text) {
      try {
        const result = await this._bridge.sendCommand<{ titles?: string[] }>('getWindowTitles', {
          prevHwnd: this._prevHwnd,
          gameHwnd: this._gameHwnd
        })
        if (Array.isArray(result.titles) && result.titles.includes(text)) {
          this._context.logger.info('Dropped window title captured from clipboard', text)
          text = ''
        }
      } catch {
        // Ignore title verification error.
      }
    }

    if (!text) {
      this._setStatus('未识别到', 'red')
      await this._cleanupListen()
      return
    }

    if (this._context.settings.gameWindowOnly && !this._fromGame) {
      this._setStatus('请切到游戏', 'gold')
      await this._cleanupListen()
      return
    }

    const replaced = applyReplacements(text, this._context.settings.replacements)
    runInAction(() => {
      this._context.state.setLastTexts(text, replaced)
    })

    this._context.logger.info('Voice assistant recognized text', {
      inGame: this._fromGame,
      rawLength: text.length,
      replacedLength: replaced.length
    })

    try {
      if (this._fromGame) {
        await this._finishGameChat(replaced)
      } else {
        await this._finishDesktopPaste(replaced)
      }
    } finally {
      await this._cleanupListen()
    }
  }

  private async _finishGameChat(replaced: string) {
    if (!this._gameHwnd || this._gameHwnd === '0') {
      this._setStatus('已识别未发送', 'gold')
      return
    }

    const message = formatChatPayload(replaced, this._context.settings.sendAllChat)
    if (!message) {
      this._setStatus('未匹配', 'red')
      return
    }

    let openKeys: number[] = [0x0d]
    try {
      openKeys = parseHotkeyToVirtualKeys(this._context.settings.chatKey)
    } catch {
      openKeys = [0x0d]
    }

    try {
      const result = await this._bridge.sendCommand<{ ok: boolean; focused?: boolean }>(
        'sendGameChat',
        {
          hwnd: this._gameHwnd,
          openKeys,
          text: message
        },
        6000
      )

      if (result.ok) {
        this._setStatus(result.focused === false ? '未切回游戏' : '已发送', 'gold')
      } else {
        this._setStatus(result.focused === false ? '未切回游戏' : '发送失败', 'red')
      }
    } catch (error) {
      this._context.logger.warn('Failed to send game chat from voice assistant', error)
      this._setStatus('发送失败', 'red')
    }
  }

  private async _finishDesktopPaste(replaced: string) {
    try {
      const result = await this._bridge.sendCommand<{ ok: boolean; pasted?: boolean }>(
        'pasteDesktop',
        {
          hwnd: this._prevHwnd,
          text: replaced
        }
      )

      this._setStatus(result.pasted ? '已替换' : '已到剪贴板', 'gold')
    } catch (error) {
      this._context.logger.warn('Failed to paste desktop text from voice assistant', error)
      this._setStatus('已到剪贴板', 'gold')
    }
  }

  private async _cleanupListen() {
    this._clipSeq = 0
    const overlayHwnd = this._overlayHwnd()
    const cleanupTimeoutMs = 1500
    const tasks: Array<Promise<unknown>> = []

    if (overlayHwnd !== '0') {
      tasks.push(
        this._bridge.sendCommand('disarmFocus', { overlayHwnd }, cleanupTimeoutMs).catch(() => {})
      )
    }

    tasks.push(this._bridge.sendCommand('dismissImePopups', {}, cleanupTimeoutMs).catch(() => {}))

    if (this._gameHwnd && this._gameHwnd !== '0') {
      tasks.push(
        this._bridge
          .sendCommand('dropTopmost', { hwnd: this._gameHwnd }, cleanupTimeoutMs)
          .catch(() => {})
      )
    }

    if (overlayHwnd !== '0') {
      tasks.push(
        this._bridge
          .sendCommand('pinTopmost', { hwnd: overlayHwnd }, cleanupTimeoutMs)
          .catch(() => {})
      )
    }

    tasks.push(this._bridge.sendCommand('releaseModifiers', {}, cleanupTimeoutMs).catch(() => {}))

    await Promise.allSettled(tasks)
  }

  private _setStatus(text: string, tone: 'muted' | 'gold' | 'green' | 'red') {
    this._statusChangedAt = Date.now()
    runInAction(() => {
      this._context.state.setStatus(text, tone)
    })
  }

  private _startWatchdog() {
    this._clearWatchdogTimer()
    this._watchdogTimer = setInterval(() => {
      const now = Date.now()
      const { settings, state, windowManager, logger } = this._context
      const overlayWindow = windowManager.voiceAssistantWindow

      // 1) Self-heal renderer if visible overlay stopped sending heartbeats.
      if (
        overlayWindow.state.ready &&
        overlayWindow.isVisible() &&
        now - this._lastRendererHeartbeatAt > RENDERER_HEARTBEAT_TIMEOUT_MS
      ) {
        logger.warn('Voice assistant renderer heartbeat lost, auto-rebuilding overlay')
        this._lastRendererHeartbeatAt = now
        overlayWindow.tryAutoRebuild('renderer-heartbeat-timeout')
      }

      if (!settings.enabled) {
        return
      }

      // 2) Self-heal stuck listening state (e.g. missed key-up).
      if (
        state.listening &&
        this._listeningStartedAt > 0 &&
        now - this._listeningStartedAt > MAX_LISTENING_DURATION_MS
      ) {
        logger.warn('Voice assistant listening state stuck, auto-recovering')
        this._clearPollTimer()
        this._listenGen += 1
        this._clipSeq = 0
        this._listeningStartedAt = 0
        runInAction(() => {
          state.setListening(false)
        })
        this._setStatus('已自动恢复', 'gold')
        overlayWindow.resetOverlayBehavior()
        this._bridge.restart('listening-stuck')
        return
      }

      // 3) Self-heal stuck transitional statuses.
      if (
        !state.listening &&
        TRANSITION_STATUS_TEXTS.has(state.statusText) &&
        now - this._statusChangedAt > MAX_TRANSITION_DURATION_MS
      ) {
        logger.warn('Voice assistant stuck in transition status, auto-recovering', {
          statusText: state.statusText
        })
        this._clearPollTimer()
        this._listenGen += 1
        this._clipSeq = 0
        if (!this._bridge.isReady) {
          this._setStatus('自动重连中', 'gold')
          this._bridge.restart('transition-stuck')
        } else {
          this._setStatus(settings.gameWindowOnly ? '仅游戏窗口' : '就绪', 'muted')
        }
      }
    }, WATCHDOG_INTERVAL_MS)
  }

  private _bindPowerMonitor() {
    this._unbindPowerMonitor()

    const schedulePowerHeal = (event: string) => {
      this._clearPowerHealTimer()
      this._powerHealTimer = setTimeout(() => {
        this._powerHealTimer = null
        this._context.logger.info('Voice assistant auto-healing after system power event', {
          event
        })
        this._lastRendererHeartbeatAt = Date.now()
        this._context.windowManager.voiceAssistantWindow.resetOverlayBehavior()

        if (this._context.settings.enabled && shouldRunVoiceAssistant()) {
          this._clearPollTimer()
          this._listenGen += 1
          this._clipSeq = 0
          this._listeningStartedAt = 0
          runInAction(() => {
            this._context.state.setListening(false)
          })
          this._bridge.restart(`power:${event}`)
        }
      }, POWER_EVENT_HEAL_DELAY_MS)
    }

    this._powerResumeHandler = () => schedulePowerHeal('resume')
    this._powerUnlockHandler = () => schedulePowerHeal('unlock-screen')

    powerMonitor.on('resume', this._powerResumeHandler)
    powerMonitor.on('unlock-screen', this._powerUnlockHandler)
  }

  private _unbindPowerMonitor() {
    if (this._powerResumeHandler) {
      powerMonitor.off('resume', this._powerResumeHandler)
      this._powerResumeHandler = null
    }

    if (this._powerUnlockHandler) {
      powerMonitor.off('unlock-screen', this._powerUnlockHandler)
      this._powerUnlockHandler = null
    }
  }

  private _clearWatchdogTimer() {
    if (this._watchdogTimer) {
      clearInterval(this._watchdogTimer)
      this._watchdogTimer = null
    }
  }

  private _clearPowerHealTimer() {
    if (this._powerHealTimer) {
      clearTimeout(this._powerHealTimer)
      this._powerHealTimer = null
    }
  }

  private _clearPollTimer() {
    if (this._pollTimer) {
      clearTimeout(this._pollTimer)
      this._pollTimer = null
    }
  }
}
