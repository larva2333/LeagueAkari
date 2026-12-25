import { BrowserWindow, app, globalShortcut, screen } from 'electron'

export interface AutomationCursorTask {
  id: string
  label: string
  onAbort: () => void
}

const HUD_WIDTH = 360
const HUD_HEIGHT = 44
const CURSOR_OFFSET_X = 22
const CURSOR_OFFSET_Y = 24
const CURSOR_POLL_INTERVAL_MS = 28
const ABORT_BANNER_DURATION_MS = 1400

function canUseElectronHud() {
  return (
    process.platform === 'win32' && typeof process.versions?.electron === 'string' && app.isReady()
  )
}

function buildHudHtml() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent;
    font-family: 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif;
    user-select: none;
  }
  .wrap {
    display: flex;
    align-items: center;
    height: 100%;
    padding: 2px;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: ${HUD_WIDTH - 6}px;
    height: 32px;
    padding: 0 10px;
    border-radius: 999px;
    background: rgba(18, 22, 30, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: rgba(248, 250, 252, 0.96);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.32);
    font-size: 12px;
    line-height: 1;
    white-space: nowrap;
  }
  .pill.aborted {
    background: rgba(68, 22, 28, 0.94);
    border-color: rgba(248, 113, 113, 0.45);
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #38bdf8;
    flex-shrink: 0;
    animation: pulse 1.2s ease-in-out infinite;
  }
  .pill.aborted .dot {
    background: #f87171;
    animation: none;
  }
  .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 252px;
  }
  .kbd {
    flex-shrink: 0;
    padding: 3px 6px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.14);
    color: rgba(226, 232, 240, 0.95);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.02em;
  }
  .pill.aborted .kbd {
    display: none;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.82); }
  }
</style>
</head>
<body>
  <div class="wrap">
    <div id="pill" class="pill">
      <span class="dot"></span>
      <span id="text" class="text">正在执行脚本…</span>
      <span class="kbd">F1 中断</span>
    </div>
  </div>
</body>
</html>`
}

class AutomationCursorHudManager {
  private readonly _tasks = new Map<string, AutomationCursorTask>()
  private _window: BrowserWindow | null = null
  private _ready = false
  private _cursorTimer: NodeJS.Timeout | null = null
  private _hideTimer: NodeJS.Timeout | null = null
  private _shortcutRegistered = false
  private _quitHooked = false
  private _latestText = ''
  private _latestAborted = false
  private _isAborting = false

  start(task: AutomationCursorTask) {
    if (!canUseElectronHud()) {
      return
    }

    this._ensureQuitHook()
    this._clearHideTimer()
    this._latestAborted = false
    this._tasks.set(task.id, task)
    this._latestText = task.label

    this._ensureShortcut()
    this._ensureWindow()
    this._startCursorTracking()
    this._renderState()
  }

  update(taskId: string, label: string) {
    const existing = this._tasks.get(taskId)
    if (!existing || !label) {
      return
    }

    existing.label = label
    this._latestText = label
    this._latestAborted = false
    this._renderState()
  }

  end(taskId: string) {
    if (!this._tasks.delete(taskId)) {
      return
    }

    if (this._tasks.size > 0) {
      const remaining = [...this._tasks.values()]
      this._latestText = remaining[remaining.length - 1].label
      this._latestAborted = false
      this._renderState()
      return
    }

    this._releaseShortcut()
    if (!this._isAborting && !this._hideTimer) {
      this._hideAndStopTracking()
    }
  }

  private _abortAll() {
    if (this._tasks.size === 0 || this._isAborting) {
      return
    }

    this._isAborting = true
    this._releaseShortcut()
    const snapshot = [...this._tasks.values()]
    this._tasks.clear()

    this._latestText = '已按 F1 中断脚本执行'
    this._latestAborted = true
    this._renderState()

    for (const task of snapshot) {
      try {
        task.onAbort()
      } catch {
        // Ignore individual abort errors so every active task gets terminated
      }
    }

    this._isAborting = false
    this._clearHideTimer()
    this._hideTimer = setTimeout(() => {
      this._hideTimer = null
      if (this._tasks.size === 0) {
        this._hideAndStopTracking()
      }
    }, ABORT_BANNER_DURATION_MS)
  }

  private _ensureQuitHook() {
    if (this._quitHooked) {
      return
    }

    this._quitHooked = true
    app.on('will-quit', () => {
      this._releaseShortcut()
      this._clearHideTimer()
      this._stopCursorTracking()
      if (this._window && !this._window.isDestroyed()) {
        this._window.destroy()
      }
      this._window = null
      this._ready = false
    })
  }

  private _ensureShortcut() {
    if (this._shortcutRegistered) {
      return
    }

    try {
      this._shortcutRegistered = globalShortcut.register('F1', () => {
        this._abortAll()
      })
    } catch {
      this._shortcutRegistered = false
    }
  }

  private _releaseShortcut() {
    if (!this._shortcutRegistered) {
      return
    }

    this._shortcutRegistered = false
    try {
      globalShortcut.unregister('F1')
    } catch {
      // Ignore unregister errors during shutdown
    }
  }

  private _ensureWindow() {
    if (this._window && !this._window.isDestroyed()) {
      this._positionNearCursor()
      if (!this._window.isVisible()) {
        this._window.showInactive()
      }
      return
    }

    const pos = this._computeCursorPosition()
    const win = new BrowserWindow({
      width: HUD_WIDTH,
      height: HUD_HEIGHT,
      x: pos.x,
      y: pos.y,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true
      }
    })

    win.setIgnoreMouseEvents(true)
    // Prevent Windows OCR / CopyFromScreen helpers from capturing the cursor HUD overlay
    win.setContentProtection(true)
    win.setAlwaysOnTop(true, 'screen-saver')

    this._window = win
    this._ready = false

    win.on('closed', () => {
      if (this._window === win) {
        this._window = null
        this._ready = false
      }
    })

    win.webContents.once('did-finish-load', () => {
      if (this._window !== win || win.isDestroyed()) {
        return
      }
      this._ready = true
      this._renderState()
      this._positionNearCursor()
      if (this._tasks.size > 0 || this._hideTimer !== null) {
        win.showInactive()
      }
    })

    const html = buildHudHtml()
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  }

  private _renderState() {
    if (!this._window || this._window.isDestroyed() || !this._ready) {
      return
    }

    const textJson = JSON.stringify(this._latestText)
    const abortedJson = JSON.stringify(this._latestAborted)
    void this._window.webContents
      .executeJavaScript(
        `(() => {
          const pill = document.getElementById('pill');
          const text = document.getElementById('text');
          if (text) text.textContent = ${textJson};
          if (pill) pill.classList.toggle('aborted', ${abortedJson});
        })();`
      )
      .catch(() => undefined)
  }

  private _computeCursorPosition() {
    const cursor = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(cursor)
    const bounds = display.bounds

    let x = cursor.x + CURSOR_OFFSET_X
    let y = cursor.y + CURSOR_OFFSET_Y

    if (x + HUD_WIDTH > bounds.x + bounds.width) {
      x = Math.max(bounds.x, cursor.x - HUD_WIDTH - 10)
    }

    if (y + HUD_HEIGHT > bounds.y + bounds.height) {
      y = Math.max(bounds.y, cursor.y - HUD_HEIGHT - 10)
    }

    return { x: Math.round(x), y: Math.round(y) }
  }

  private _positionNearCursor() {
    if (!this._window || this._window.isDestroyed()) {
      return
    }

    const { x, y } = this._computeCursorPosition()
    this._window.setPosition(x, y, false)
  }

  private _startCursorTracking() {
    if (this._cursorTimer) {
      return
    }

    this._cursorTimer = setInterval(() => {
      this._positionNearCursor()
    }, CURSOR_POLL_INTERVAL_MS)
  }

  private _stopCursorTracking() {
    if (this._cursorTimer) {
      clearInterval(this._cursorTimer)
      this._cursorTimer = null
    }
  }

  private _clearHideTimer() {
    if (this._hideTimer) {
      clearTimeout(this._hideTimer)
      this._hideTimer = null
    }
  }

  private _hideAndStopTracking() {
    this._stopCursorTracking()
    if (this._window && !this._window.isDestroyed() && this._window.isVisible()) {
      this._window.hide()
    }
  }
}

export const automationCursorHud = new AutomationCursorHudManager()
