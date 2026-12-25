import {
  NATIVE_SUPPORT,
  getLeagueClientWindowPlacement,
  getPidsByName,
  isProcessForeground
} from '@main/native'
import { type BrowserWindow, Notification, type Rectangle, screen } from 'electron'
import i18next from 'i18next'
import { compareShallow } from 'mobx'

export type OverlayMode = 'minimized' | 'collapsed' | 'expanded'

const OVERLAY_POLL_INTERVAL_MS = 16
const CLIENT_PID_REFRESH_INTERVAL_MS = 1500
const UNFOCUSED_HIDE_DELAY_MS = 120
const MODE_SWITCH_REVEAL_DELAY_MS = 48
const LEAGUE_CLIENT_UX_PROCESS_NAME = 'LeagueClientUx.exe'

const OVERLAY_MINIMIZED_SIZE = 44
const OVERLAY_COLLAPSED_HEIGHT = 36
const OVERLAY_DEFAULT_HEIGHT = 192
const OVERLAY_MIN_WIDTH = 44
const OVERLAY_MIN_HEIGHT = 44
const OVERLAY_EXPANDED_MIN_WIDTH = 620
const OVERLAY_MAX_WIDTH = 740
const OVERLAY_COLLAPSED_MAX_WIDTH = 560
const OVERLAY_DEFAULT_OPACITY = 0.94
const OVERLAY_SCREEN_MARGIN = 8
// Aligns the overlay just below the League client's bench/selectable champion row.
const OVERLAY_BELOW_BENCH_RATIO = 0.165
const OVERLAY_BOTTOM_RESERVED_PX = 56
const OFFSCREEN_MIN_VISIBLE_WIDTH = 200
const OFFSCREEN_MIN_VISIBLE_HEIGHT = 80

export interface OverlayLayoutState {
  mode: OverlayMode
  preferredHeight: number
}

export function shouldAttachSecondaryWindowToClient(platform: NodeJS.Platform = process.platform) {
  return platform === 'win32' && NATIVE_SUPPORT.getLeagueClientWindowPlacement.available
}

export function isValidClientRect(
  rect: Rectangle | null | undefined,
  isMinimized?: boolean
): rect is Rectangle {
  if (isMinimized) {
    return false
  }

  return Boolean(rect && rect.width >= 200 && rect.height >= 50)
}

export function isClientMostlyOffscreen(clientRect: Rectangle, workArea: Rectangle): boolean {
  const overlapWidth = Math.max(
    0,
    Math.min(clientRect.x + clientRect.width, workArea.x + workArea.width) -
      Math.max(clientRect.x, workArea.x)
  )
  const overlapHeight = Math.max(
    0,
    Math.min(clientRect.y + clientRect.height, workArea.y + workArea.height) -
      Math.max(clientRect.y, workArea.y)
  )

  return overlapWidth < OFFSCREEN_MIN_VISIBLE_WIDTH || overlapHeight < OFFSCREEN_MIN_VISIBLE_HEIGHT
}

export function computeAttachedOverlayBounds(
  clientRect: Rectangle,
  workArea: Rectangle,
  layout: OverlayLayoutState
): Rectangle | null {
  if (!isValidClientRect(clientRect)) {
    return null
  }

  if (layout.mode === 'minimized') {
    const size = OVERLAY_MINIMIZED_SIZE
    const minX = workArea.x + OVERLAY_SCREEN_MARGIN
    const maxX = workArea.x + workArea.width - size - OVERLAY_SCREEN_MARGIN
    const outsideRightX = clientRect.x + clientRect.width + 6
    const insideRightX = clientRect.x + clientRect.width - size - 8
    const x = Math.round(
      outsideRightX <= maxX ? outsideRightX : Math.min(Math.max(insideRightX, minX), maxX)
    )

    const minY = workArea.y + OVERLAY_SCREEN_MARGIN
    const maxY = workArea.y + workArea.height - size - OVERLAY_SCREEN_MARGIN
    const y = Math.round(Math.min(Math.max(clientRect.y + 8, minY), Math.max(minY, maxY)))

    return { x, y, width: size, height: size }
  }

  const isCollapsed = layout.mode === 'collapsed'
  const maxAvailableWidth = Math.max(320, workArea.width - OVERLAY_SCREEN_MARGIN * 2)
  const benchAlignedWidth = Math.round(clientRect.width * 0.56)
  const desiredWidth = isCollapsed
    ? Math.min(OVERLAY_COLLAPSED_MAX_WIDTH, clientRect.width - 24)
    : Math.min(OVERLAY_MAX_WIDTH, Math.max(OVERLAY_EXPANDED_MIN_WIDTH, benchAlignedWidth))
  const width = Math.round(Math.min(maxAvailableWidth, Math.max(320, desiredWidth)))

  const belowBenchY = clientRect.y + Math.round(clientRect.height * OVERLAY_BELOW_BENCH_RATIO)
  const maxClientHeight = Math.max(
    120,
    clientRect.y + clientRect.height - belowBenchY - OVERLAY_BOTTOM_RESERVED_PX
  )
  const maxWorkAreaHeight = Math.max(36, workArea.height - OVERLAY_SCREEN_MARGIN * 2)
  const rawHeight = isCollapsed
    ? OVERLAY_COLLAPSED_HEIGHT
    : Number.isFinite(layout.preferredHeight)
      ? Math.ceil(layout.preferredHeight)
      : OVERLAY_DEFAULT_HEIGHT
  const maxAllowedHeight = isCollapsed
    ? maxWorkAreaHeight
    : Math.min(maxWorkAreaHeight, maxClientHeight)
  const height = Math.round(Math.min(maxAllowedHeight, Math.max(36, rawHeight)))

  const centeredX = clientRect.x + (clientRect.width - width) / 2
  const minX = workArea.x + OVERLAY_SCREEN_MARGIN
  const maxX = workArea.x + workArea.width - width - OVERLAY_SCREEN_MARGIN
  const x = Math.round(Math.min(Math.max(centeredX, minX), Math.max(minX, maxX)))

  const minY = workArea.y + OVERLAY_SCREEN_MARGIN
  const maxY = workArea.y + workArea.height - height - OVERLAY_SCREEN_MARGIN
  const y = Math.round(Math.min(Math.max(belowBenchY, minY), Math.max(minY, maxY)))

  return { x, y, width, height }
}

export interface SecondaryClientAttachControllerOptions {
  getWindow: () => BrowserWindow | null
  getTrackedBounds: () => Rectangle | null
  getOpacity: () => number
  getPinned: () => boolean
  normalMinWidth: number
  normalMinHeight: number
  onShow: (inactive: boolean) => void
  onHide: () => void
  onRestoreClientWindow?: () => Promise<void> | void
}

export class SecondaryClientAttachController {
  private _pollTimer: NodeJS.Timeout | null = null
  private _resizeRevealTimer: NodeJS.Timeout | null = null
  private _active = false
  private _savedNormalBounds: Rectangle | null = null
  private _lastAppliedBounds: Rectangle | null = null
  private _isOnTop = false
  private _clientPids: number[] = []
  private _lastPidRefreshAt = 0
  private _refreshingPids = false
  private _unfocusedSince: number | null = null
  private _notifiedOffscreen = false
  private _layout: OverlayLayoutState = {
    mode: 'minimized',
    preferredHeight: OVERLAY_DEFAULT_HEIGHT
  }

  constructor(private readonly _options: SecondaryClientAttachControllerOptions) {}

  get active() {
    return this._active
  }

  start() {
    if (!shouldAttachSecondaryWindowToClient() || this._active) {
      return
    }

    const win = this._options.getWindow()
    if (!win || win.isDestroyed()) {
      return
    }

    this._active = true
    this._lastAppliedBounds = null
    this._isOnTop = false
    this._unfocusedSince = null
    this._notifiedOffscreen = false
    this._savedNormalBounds = this._options.getTrackedBounds() ?? win.getContentBounds()

    win.setMinimumSize(OVERLAY_MIN_WIDTH, OVERLAY_MIN_HEIGHT)
    win.setMovable(false)
    win.setResizable(false)
    this.syncOpacity()

    void this._refreshClientPids(true)
    this._sync()
    this._pollTimer = setInterval(() => this._sync(), OVERLAY_POLL_INTERVAL_MS)
  }

  stop(restoreWindow = true) {
    if (this._pollTimer) {
      clearInterval(this._pollTimer)
      this._pollTimer = null
    }
    this._clearResizeRevealTimer()

    if (!this._active) {
      return
    }

    this._active = false
    this._lastAppliedBounds = null
    this._isOnTop = false
    this._unfocusedSince = null
    this._notifiedOffscreen = false
    this._clientPids = []

    const win = this._options.getWindow()
    const savedBounds = this._savedNormalBounds
    this._savedNormalBounds = null

    if (!restoreWindow || !win || win.isDestroyed()) {
      return
    }

    win.setMinimumSize(this._options.normalMinWidth, this._options.normalMinHeight)
    win.setMovable(true)
    win.setResizable(true)
    win.setAlwaysOnTop(this._options.getPinned(), 'screen-saver')
    win.setOpacity(this._options.getOpacity())

    if (savedBounds) {
      win.setContentBounds(savedBounds)
    }

    this._options.onShow(true)
  }

  updateLayout(mode: OverlayMode, preferredHeight: number) {
    const nextMode: OverlayMode =
      mode === 'minimized' || mode === 'collapsed' || mode === 'expanded' ? mode : 'minimized'
    const nextHeight = Number.isFinite(preferredHeight) ? preferredHeight : OVERLAY_DEFAULT_HEIGHT

    if (this._layout.mode === nextMode && Math.abs(this._layout.preferredHeight - nextHeight) < 2) {
      return
    }

    const previousMode = this._layout.mode
    this._layout = { mode: nextMode, preferredHeight: nextHeight }
    if (!this._active) {
      return
    }

    const win = this._options.getWindow()
    if (previousMode !== nextMode && win && !win.isDestroyed() && win.isVisible()) {
      // 展开与最小化图标之间切换尺寸时，先隐去旧帧再缩窗，等渲染进程提交新帧后恢复透明度，避免 DWM 闪白或撕裂。
      this._clearResizeRevealTimer()
      win.setOpacity(0)
      this._sync()
      this._resizeRevealTimer = setTimeout(() => {
        this._resizeRevealTimer = null
        this.syncOpacity()
      }, MODE_SWITCH_REVEAL_DELAY_MS)
      return
    }

    this._sync()
  }

  private _clearResizeRevealTimer() {
    if (this._resizeRevealTimer) {
      clearTimeout(this._resizeRevealTimer)
      this._resizeRevealTimer = null
    }
  }

  syncOpacity() {
    if (!this._active || this._resizeRevealTimer) {
      return
    }

    const win = this._options.getWindow()
    if (!win || win.isDestroyed()) {
      return
    }

    if (this._layout.mode === 'minimized') {
      win.setOpacity(1)
      return
    }

    const configured = this._options.getOpacity()
    win.setOpacity(configured >= 0.99 ? OVERLAY_DEFAULT_OPACITY : configured)
  }

  private async _refreshClientPids(force = false) {
    const now = Date.now()
    if (
      this._refreshingPids ||
      (!force && now - this._lastPidRefreshAt < CLIENT_PID_REFRESH_INTERVAL_MS)
    ) {
      return
    }

    this._refreshingPids = true
    this._lastPidRefreshAt = now

    try {
      const pids = await getPidsByName(LEAGUE_CLIENT_UX_PROCESS_NAME)
      if (this._active) {
        this._clientPids = pids
      }
    } catch {
      // Keep the previous PID cache if enumeration temporarily fails.
    } finally {
      this._refreshingPids = false
    }
  }

  private _isClientOrSelfForeground(win: BrowserWindow): boolean {
    if (win.isFocused()) {
      return true
    }

    if (!this._clientPids.length) {
      return true
    }

    try {
      return this._clientPids.some((pid) => isProcessForeground(pid))
    } catch {
      return false
    }
  }

  private _maybeNotifyOffscreen(clientRect: Rectangle, workArea: Rectangle) {
    if (!isClientMostlyOffscreen(clientRect, workArea)) {
      this._notifiedOffscreen = false
      return
    }

    if (this._notifiedOffscreen) {
      return
    }

    this._notifiedOffscreen = true
    if (
      NATIVE_SUPPORT.adjustLeagueClientWindowSize.available &&
      this._options.onRestoreClientWindow &&
      Notification.isSupported()
    ) {
      const notification = new Notification({
        title: i18next.t('tray.clientOffscreenTitle'),
        body: i18next.t('tray.clientOffscreenBody')
      })
      notification.on('click', () => {
        void this._options.onRestoreClientWindow?.()
      })
      notification.show()
    }
  }

  private _hideOverlay(win: BrowserWindow) {
    if (this._isOnTop) {
      win.setAlwaysOnTop(false)
      this._isOnTop = false
    }

    if (win.isVisible()) {
      this._options.onHide()
    }
  }

  private _showOverlayAboveClient(win: BrowserWindow) {
    if (!win.isVisible()) {
      this._options.onShow(true)
    }

    if (!this._isOnTop) {
      win.setAlwaysOnTop(true, 'floating')
      this._isOnTop = true
    }
  }

  private _sync() {
    const win = this._options.getWindow()
    if (!win || win.isDestroyed()) {
      this.stop(false)
      return
    }

    const info = getLeagueClientWindowPlacement()
    const clientRect = info
      ? { x: info.left, y: info.top, width: info.width, height: info.height }
      : null

    if (!isValidClientRect(clientRect, info?.isMinimized)) {
      this._unfocusedSince = null
      this._hideOverlay(win)
      return
    }

    const display = screen.getDisplayMatching(clientRect)
    this._maybeNotifyOffscreen(clientRect, display.workArea)

    void this._refreshClientPids(this._clientPids.length === 0)

    const shouldBeVisible = this._isClientOrSelfForeground(win)
    if (!shouldBeVisible) {
      const now = Date.now()
      if (this._unfocusedSince === null) {
        this._unfocusedSince = now
      } else if (now - this._unfocusedSince >= UNFOCUSED_HIDE_DELAY_MS) {
        this._hideOverlay(win)
      }

      return
    }

    this._unfocusedSince = null

    const target = computeAttachedOverlayBounds(clientRect, display.workArea, this._layout)
    if (!target) {
      return
    }

    const previous = this._lastAppliedBounds
    if (!previous || !compareShallow(previous, target)) {
      this._lastAppliedBounds = target
      if (previous && previous.width === target.width && previous.height === target.height) {
        win.setPosition(target.x, target.y)
      } else {
        win.setBounds(target)
      }
    }

    this.syncOpacity()
    this._showOverlayAboveClient(win)
  }
}
