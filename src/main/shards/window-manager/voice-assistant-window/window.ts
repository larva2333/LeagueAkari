import icon from '@resources/LA_ICON.ico?asset&asarUnpack'
import { screen } from 'electron'
import { runInAction } from 'mobx'
import { z } from 'zod'

import { BaseAkariWindow } from '../base-akari-window'
import type { WindowManagerMainContext } from '../context'
import { VoiceAssistantWindowSettings, VoiceAssistantWindowState } from './state'

const DOCK_EDGE_SLACK = 14
const PANEL_WIDTH = 224
const PANEL_HEIGHT_EXPANDED = 132
const PANEL_HEIGHT_COLLAPSED = 64
const PANEL_WIDTH_DOCKED = 116
const PANEL_HEIGHT_DOCKED = 34
const UNRESPONSIVE_REBUILD_DELAY_MS = 4000
const CRASH_REBUILD_DELAY_MS = 800
const AUTO_REBUILD_WINDOW_MS = 120_000
const MAX_AUTO_REBUILDS_IN_WINDOW = 3

export class AkariVoiceAssistantWindow extends BaseAkariWindow<
  VoiceAssistantWindowState,
  VoiceAssistantWindowSettings
> {
  static readonly NAMESPACE_SUFFIX = 'voice-assistant-window'
  static readonly HTML_ENTRY = 'voice-assistant-window.html'
  static readonly TITLE = 'Voice Assistant'
  static readonly BASE_WIDTH = PANEL_WIDTH
  static readonly BASE_HEIGHT = PANEL_HEIGHT_EXPANDED
  static readonly MIN_WIDTH = PANEL_WIDTH_DOCKED
  static readonly MIN_HEIGHT = PANEL_HEIGHT_DOCKED

  private _pendingShow = false
  private _unresponsiveTimer: NodeJS.Timeout | null = null
  private _crashRebuildTimer: NodeJS.Timeout | null = null
  private _autoRebuildTimestamps: number[] = []
  private _boundWindowId: number | null = null
  private _dragTimer: NodeJS.Timeout | null = null
  private _dragStartedAt = 0
  private _dragCursorStart: Electron.Point | null = null
  private _dragWindowStart: [number, number] | null = null
  private _dragLastApplied: [number, number] | null = null
  private _dragMoved = false

  constructor(context: WindowManagerMainContext) {
    const state = new VoiceAssistantWindowState()
    const settings = new VoiceAssistantWindowSettings()

    super(context, AkariVoiceAssistantWindow.NAMESPACE_SUFFIX, state, settings, {
      baseWidth: AkariVoiceAssistantWindow.BASE_WIDTH,
      baseHeight: AkariVoiceAssistantWindow.BASE_HEIGHT,
      minWidth: AkariVoiceAssistantWindow.MIN_WIDTH,
      minHeight: AkariVoiceAssistantWindow.MIN_HEIGHT,
      htmlEntry: AkariVoiceAssistantWindow.HTML_ENTRY,
      rememberPosition: true,
      rememberSize: false,
      repositionWindowIfInvisible: true,
      settingSchema: {
        docked: { default: settings.docked, schema: z.boolean() },
        dockEdge: {
          default: settings.dockEdge,
          schema: z.enum(['', 'left', 'right', 'top', 'bottom'])
        },
        visible: { default: settings.visible, schema: z.boolean() }
      },
      browserWindowOptions: {
        title: AkariVoiceAssistantWindow.TITLE,
        icon,
        show: false,
        frame: false,
        resizable: false,
        focusable: false,
        type: 'panel',
        alwaysOnTop: true,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        transparent: true,
        skipTaskbar: true,
        roundedCorners: false,
        hasShadow: false,
        autoHideMenuBar: true,
        backgroundColor: '#00000000',
        webPreferences: {
          backgroundThrottling: false
        }
      }
    })
  }

  protected override getSettingPropKeys() {
    return ['docked', 'dockEdge', 'visible'] as const
  }

  protected override shouldTrackBounds(): boolean {
    return this._dragTimer === null
  }

  override async onInit() {
    await super.onInit()
    if (process.platform !== 'win32') {
      return
    }

    this._mobxUtils.reaction(
      () => this.state.ready,
      (ready) => {
        if (!ready) {
          return
        }

        this._applyOverlayBehavior()
        this._restoreDockedBoundsIfNeeded()
        this._bindWindowHealthWatchers()

        if (this._pendingShow) {
          this._pendingShow = false
          this.show(true)
        }
      }
    )

    if (this.settings.visible) {
      this.showOrCreate()
    }
  }

  getNativeWindowHandle(): Buffer | null {
    if (!this._window || this._window.isDestroyed()) {
      return null
    }

    return this._window.getNativeWindowHandle()
  }

  showOrCreate() {
    if (process.platform !== 'win32') {
      return
    }

    if (!this.settings.visible) {
      void this._settingService.set('visible', true)
    }

    if (!this._window || this._window.isDestroyed()) {
      this._pendingShow = true
      this.createWindow()
      return
    }

    if (!this.state.ready) {
      this._pendingShow = true
      return
    }

    this._restoreDockedBoundsIfNeeded()
    this.show(true)
    this._applyOverlayBehavior()
  }

  toggleVisibility(): { visible: boolean } {
    if (this._window && !this._window.isDestroyed() && this._window.isVisible()) {
      this.hide()
      return { visible: false }
    }

    this.showOrCreate()
    return { visible: true }
  }

  isVisible(): boolean {
    return this._window !== null && !this._window.isDestroyed() && this._window.isVisible()
  }

  tryAutoRebuild(reason: string): boolean {
    if (process.platform !== 'win32') {
      return false
    }

    const now = Date.now()
    this._autoRebuildTimestamps = this._autoRebuildTimestamps.filter(
      (ts) => now - ts < AUTO_REBUILD_WINDOW_MS
    )

    if (this._autoRebuildTimestamps.length >= MAX_AUTO_REBUILDS_IN_WINDOW) {
      this._logger.warn('Skipped voice assistant auto-rebuild due to rate limit', { reason })
      return false
    }

    this._autoRebuildTimestamps.push(now)
    this._logger.warn('Auto-rebuilding voice assistant overlay window', { reason })
    this.rebuildWindow()
    return true
  }

  rebuildWindow() {
    if (process.platform !== 'win32') {
      return
    }

    this._clearHealthTimers()
    this._stopDragTimer()
    this._boundWindowId = null
    this._pendingShow = true

    if (this._window && !this._window.isDestroyed()) {
      this._window.destroy()
      this._window = null
    }

    this.createWindow()
  }

  resetOverlayBehavior() {
    this._stopDragTimer()
    this._applyOverlayBehavior()
  }

  private _bindWindowHealthWatchers() {
    const win = this._window
    if (!win || win.isDestroyed() || this._boundWindowId === win.id) {
      return
    }

    this._boundWindowId = win.id

    win.on('show', () => this._applyOverlayBehavior())

    win.on('unresponsive', () => {
      this._logger.warn('Voice assistant window became unresponsive')
      this._clearUnresponsiveTimer()
      this._unresponsiveTimer = setTimeout(() => {
        this._unresponsiveTimer = null
        if (this._window === win && !win.isDestroyed()) {
          this.tryAutoRebuild('unresponsive')
        }
      }, UNRESPONSIVE_REBUILD_DELAY_MS)
    })

    win.on('responsive', () => {
      this._clearUnresponsiveTimer()
    })

    win.webContents.on('render-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit') {
        return
      }

      this._logger.warn('Voice assistant renderer process gone', details)
      this._clearCrashRebuildTimer()
      this._crashRebuildTimer = setTimeout(() => {
        this._crashRebuildTimer = null
        if (this._window === win && !win.isDestroyed()) {
          this.tryAutoRebuild(`render-process-gone:${details.reason}`)
        }
      }, CRASH_REBUILD_DELAY_MS)
    })
  }

  private _clearUnresponsiveTimer() {
    if (this._unresponsiveTimer) {
      clearTimeout(this._unresponsiveTimer)
      this._unresponsiveTimer = null
    }
  }

  private _clearCrashRebuildTimer() {
    if (this._crashRebuildTimer) {
      clearTimeout(this._crashRebuildTimer)
      this._crashRebuildTimer = null
    }
  }

  private _clearHealthTimers() {
    this._clearUnresponsiveTimer()
    this._clearCrashRebuildTimer()
  }

  applyPanelLayout(layout: {
    docked?: boolean
    width?: number
    height?: number
    x?: number
    y?: number
  }) {
    if (!this._window || this._window.isDestroyed()) {
      return
    }

    const bounds = this._window.getBounds()
    const nextWidth = Math.max(
      PANEL_WIDTH_DOCKED,
      Math.round(
        layout.width ?? (layout.docked ? PANEL_WIDTH_DOCKED : PANEL_WIDTH)
      )
    )
    const nextHeight = Math.max(
      PANEL_HEIGHT_DOCKED,
      Math.round(
        layout.height ??
          (layout.docked ? PANEL_HEIGHT_DOCKED : PANEL_HEIGHT_EXPANDED)
      )
    )

    const targetX = Math.round(layout.x ?? bounds.x)
    const targetY = Math.round(layout.y ?? bounds.y)
    if (
      bounds.x === targetX &&
      bounds.y === targetY &&
      bounds.width === nextWidth &&
      bounds.height === nextHeight
    ) {
      return
    }

    this._window?.setBounds({
      x: targetX,
      y: targetY,
      width: nextWidth,
      height: nextHeight
    })
  }

  startDrag() {
    this._stopDragTimer()
    if (!this._window || this._window.isDestroyed()) {
      return
    }
    const cursor = screen.getCursorScreenPoint()
    const [winX, winY] = this._window.getPosition()
    this._dragCursorStart = cursor
    this._dragWindowStart = [winX, winY]
    this._dragLastApplied = [winX, winY]
    this._dragMoved = false
    this._dragStartedAt = Date.now()
    this._logger.info('Voice assistant drag started', { cursor, winX, winY })

    this._dragTimer = setInterval(() => {
      if (
        !this._window ||
        this._window.isDestroyed() ||
        !this._dragCursorStart ||
        !this._dragWindowStart
      ) {
        this._stopDragTimer()
        return
      }
      if (Date.now() - this._dragStartedAt > 15_000) {
        this.finishDrag()
        return
      }
      const current = screen.getCursorScreenPoint()
      const dx = current.x - this._dragCursorStart.x
      const dy = current.y - this._dragCursorStart.y
      if (!this._dragMoved && Math.abs(dx) < 3 && Math.abs(dy) < 3) {
        return
      }
      const nextX = Math.round(this._dragWindowStart[0] + dx)
      const nextY = Math.round(this._dragWindowStart[1] + dy)
      if (
        this._dragLastApplied &&
        this._dragLastApplied[0] === nextX &&
        this._dragLastApplied[1] === nextY
      ) {
        return
      }
      this._dragMoved = true
      this._dragLastApplied = [nextX, nextY]
      this._window.setPosition(nextX, nextY, false)
    }, 16)
  }

  finishDrag() {
    const didMove = this._dragMoved
    this._stopDragTimer()
    if (didMove) {
      this._snapToEdgeIfNeeded()
      this._persistCurrentBoundsNow()
      this._logger.info('Voice assistant drag finished')
    }
  }

  private _stopDragTimer() {
    if (this._dragTimer) {
      clearInterval(this._dragTimer)
      this._dragTimer = null
    }
    this._dragCursorStart = null
    this._dragWindowStart = null
    this._dragLastApplied = null
    this._dragMoved = false
    this._dragStartedAt = 0
  }

  override hide() {
    this._stopDragTimer()
    if (this.settings.visible) {
      void this._settingService.set('visible', false)
    }
    super.hide()
  }

  override resetPosition() {
    this._stopDragTimer()

    if (this._window && !this._window.isDestroyed()) {
      const display = screen.getPrimaryDisplay()
      const area = display.workArea
      const nextX = Math.round(area.x + (area.width - PANEL_WIDTH) / 2)
      const nextY = Math.round(area.y + (area.height - PANEL_HEIGHT_EXPANDED) / 2)

      this._window.setBounds({
        x: nextX,
        y: nextY,
        width: PANEL_WIDTH,
        height: PANEL_HEIGHT_EXPANDED
      })
      this._applyOverlayBehavior()
      this._persistCurrentBoundsNow()
    }

    void this._settingService.set('docked', false)
    void this._settingService.set('dockEdge', '')
  }

  private _persistCurrentBoundsNow() {
    if (!this._window || this._window.isDestroyed()) {
      return
    }

    const bounds = this._window.getContentBounds()
    runInAction(() => {
      this.state.trackedBounds = bounds
    })
    void this._settingService._saveToStorage('trackedBounds', bounds, { delay: 0 })
  }

  private _restoreDockedBoundsIfNeeded() {
    if (!this._window || this._window.isDestroyed() || !this.settings.docked) {
      return
    }

    const saved = this.state.trackedBounds ?? this._window.getBounds()
    const display = screen.getDisplayMatching(saved)
    const area = display.workArea
    const nextWidth = PANEL_WIDTH_DOCKED
    const nextHeight = PANEL_HEIGHT_DOCKED

    let nextX = Math.min(Math.max(saved.x, area.x), area.x + area.width - nextWidth)
    let nextY = Math.min(Math.max(saved.y, area.y), area.y + area.height - nextHeight)

    if (this.settings.dockEdge === 'left') {
      nextX = area.x
    } else if (this.settings.dockEdge === 'right') {
      nextX = area.x + area.width - nextWidth
    }

    if (this.settings.dockEdge === 'top') {
      nextY = area.y
    } else if (this.settings.dockEdge === 'bottom') {
      nextY = area.y + area.height - nextHeight
    }

    this._window.setBounds({
      x: Math.round(nextX),
      y: Math.round(nextY),
      width: nextWidth,
      height: nextHeight
    })
  }

  private _applyOverlayBehavior() {
    if (!this._window || this._window.isDestroyed()) {
      return
    }

    this._window.setSkipTaskbar(true)
    this._window.setAlwaysOnTop(true, 'screen-saver', 1)
    this._window.setIgnoreMouseEvents(false)
  }

  private _snapToEdgeIfNeeded() {
    if (!this._window || this._window.isDestroyed()) {
      return
    }

    const bounds = this._window.getBounds()
    const display = screen.getDisplayMatching(bounds)
    const area = display.workArea

    const hits: Array<{ edge: 'left' | 'right' | 'top' | 'bottom'; distance: number }> = []
    if (bounds.x <= area.x + DOCK_EDGE_SLACK) {
      hits.push({ edge: 'left', distance: Math.abs(bounds.x - area.x) })
    }
    if (bounds.x + bounds.width >= area.x + area.width - DOCK_EDGE_SLACK) {
      hits.push({ edge: 'right', distance: Math.abs(bounds.x + bounds.width - (area.x + area.width)) })
    }
    if (bounds.y <= area.y + DOCK_EDGE_SLACK) {
      hits.push({ edge: 'top', distance: Math.abs(bounds.y - area.y) })
    }
    if (bounds.y + bounds.height >= area.y + area.height - DOCK_EDGE_SLACK) {
      hits.push({
        edge: 'bottom',
        distance: Math.abs(bounds.y + bounds.height - (area.y + area.height))
      })
    }

    if (hits.length === 0) {
      if (this.settings.docked) {
        const clampedX = Math.min(Math.max(bounds.x, area.x), area.x + area.width - PANEL_WIDTH)
        const clampedY = Math.min(
          Math.max(bounds.y, area.y),
          area.y + area.height - PANEL_HEIGHT_EXPANDED
        )
        // Enlarge the window BEFORE switching docked=false so the expanded controls never wrap inside the narrow docked frame.
        this._window.setBounds({
          x: Math.round(clampedX),
          y: Math.round(clampedY),
          width: PANEL_WIDTH,
          height: PANEL_HEIGHT_EXPANDED
        })
        void this._settingService.set('docked', false)
        void this._settingService.set('dockEdge', '')
      }
      return
    }

    hits.sort((left, right) => left.distance - right.distance)
    const edge = hits[0].edge

    const nextWidth = PANEL_WIDTH_DOCKED
    const nextHeight = PANEL_HEIGHT_DOCKED
    let nextX = bounds.x
    let nextY = bounds.y

    if (edge === 'left') {
      nextX = area.x
    } else if (edge === 'right') {
      nextX = area.x + area.width - nextWidth
    }

    if (edge === 'top') {
      nextY = area.y
    } else if (edge === 'bottom') {
      nextY = area.y + area.height - nextHeight
    }

    void this._settingService.set('docked', true)
    void this._settingService.set('dockEdge', edge)

    if (this._window && !this._window.isDestroyed()) {
      this._window.setBounds({
        x: Math.round(nextX),
        y: Math.round(nextY),
        width: nextWidth,
        height: nextHeight
      })
    }
  }

  override async onDispose() {
    this._clearHealthTimers()
    this._stopDragTimer()
    await super.onDispose()
  }
}

export { PANEL_HEIGHT_COLLAPSED, PANEL_HEIGHT_DOCKED, PANEL_HEIGHT_EXPANDED, PANEL_WIDTH, PANEL_WIDTH_DOCKED }
