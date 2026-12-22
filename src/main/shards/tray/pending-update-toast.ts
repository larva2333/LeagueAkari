import icon from '@resources/LA_ICON.ico?asset'
import { BrowserWindow, nativeImage, screen } from 'electron'

import type { AkariLogger } from '../logger-factory'

export interface PendingUpdateToastOptions {
  title: string
  body: string
  actionLabel: string
  dismissLabel: string
  logger: AkariLogger
  onApply: () => void
  onDismiss?: () => void
}

const TOAST_WIDTH = 348
const TOAST_HEIGHT = 104
const TOAST_MARGIN = 16
const ACTION_APPLY_URL = 'https://akari-update-toast.invalid/apply'
const ACTION_DISMISS_URL = 'https://akari-update-toast.invalid/dismiss'

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/**
 * In-process bottom-right toast window for local update handoff.
 * Elevated portable builds on Windows 11 drop Notification/displayBalloon click callbacks
 * across UIPI/Action Center, whereas an in-process BrowserWindow delivers clicks reliably.
 */
export class PendingUpdateToast {
  private _window: BrowserWindow | null = null
  private _handlingAction = false

  show(options: PendingUpdateToastOptions) {
    this.hide()
    this._handlingAction = false

    const workArea = screen.getPrimaryDisplay().workArea
    const x = Math.round(workArea.x + workArea.width - TOAST_WIDTH - TOAST_MARGIN)
    const y = Math.round(workArea.y + workArea.height - TOAST_HEIGHT - TOAST_MARGIN)

    const win = new BrowserWindow({
      width: TOAST_WIDTH,
      height: TOAST_HEIGHT,
      x,
      y,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      show: false,
      hasShadow: false,
      title: options.title,
      webPreferences: {
        sandbox: true,
        contextIsolation: true
      }
    })

    this._window = win
    win.setAlwaysOnTop(true, 'screen-saver')

    const handleAction = (url: string) => {
      if (this._handlingAction) {
        return
      }
      if (url === ACTION_APPLY_URL) {
        this._handlingAction = true
        options.logger.info('Pending update toast clicked: applying update and restarting')
        this.hide()
        options.onApply()
      } else if (url === ACTION_DISMISS_URL) {
        this._handlingAction = true
        options.logger.info('Pending update toast dismissed by user')
        this.hide()
        options.onDismiss?.()
      }
    }

    win.webContents.on('will-navigate', (event, url) => {
      event.preventDefault()
      handleAction(url)
    })

    win.webContents.setWindowOpenHandler(({ url }) => {
      handleAction(url)
      return { action: 'deny' }
    })

    win.on('closed', () => {
      if (this._window === win) {
        this._window = null
      }
    })

    const iconDataUrl = this._getIconDataUrl()
    const html = this._buildHtml(options, iconDataUrl)

    win.once('ready-to-show', () => {
      if (!win.isDestroyed()) {
        win.showInactive()
        win.setAlwaysOnTop(true, 'screen-saver')
        options.logger.info('Pending update toast shown', { x, y })
      }
    })

    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch((error) => {
      options.logger.warn('Failed to load pending update toast HTML', error)
    })
  }

  hide() {
    const win = this._window
    this._window = null
    if (win && !win.isDestroyed()) {
      win.destroy()
    }
  }

  private _getIconDataUrl(): string {
    try {
      return nativeImage.createFromPath(icon).resize({ width: 32, height: 32 }).toDataURL()
    } catch {
      return ''
    }
  }

  private _buildHtml(options: PendingUpdateToastOptions, iconDataUrl: string): string {
    const iconMarkup = iconDataUrl
      ? `<img class="icon" src="${iconDataUrl}" alt="" />`
      : '<div class="icon icon-fallback">LA</div>'

    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent;
    font-family: "Microsoft YaHei UI", "Segoe UI", sans-serif;
    user-select: none;
  }
  .wrap {
    width: 100%;
    height: 100%;
    padding: 4px;
  }
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 100%;
    height: 100%;
    padding: 12px 14px 10px;
    border-radius: 10px;
    background: rgba(24, 29, 39, 0.96);
    border: 1px solid rgba(255, 212, 59, 0.42);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.42);
    color: #f3f4f6;
    cursor: pointer;
    overflow: hidden;
  }
  .card:hover {
    background: rgba(30, 36, 48, 0.98);
    border-color: rgba(255, 212, 59, 0.65);
  }
  .top {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .icon {
    width: 30px;
    height: 30px;
    border-radius: 6px;
    flex-shrink: 0;
    display: block;
  }
  .icon-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    background: #2f3848;
    color: #ffe873;
    font-size: 11px;
    font-weight: 700;
  }
  .meta {
    flex: 1;
    min-width: 0;
  }
  .title {
    font-size: 13px;
    font-weight: 600;
    color: #ffe873;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .body {
    margin-top: 2px;
    font-size: 11px;
    color: rgba(243, 244, 246, 0.78);
    line-height: 1.35;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .close {
    align-self: flex-start;
    width: 22px;
    height: 22px;
    margin: -2px -4px 0 0;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: rgba(243, 244, 246, 0.56);
    font-size: 15px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
  }
  .close:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #ffffff;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .btn {
    border: 0;
    border-radius: 6px;
    padding: 4px 12px;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.4;
    cursor: pointer;
  }
  .btn-dismiss {
    background: rgba(255, 255, 255, 0.08);
    color: rgba(243, 244, 246, 0.8);
  }
  .btn-dismiss:hover {
    background: rgba(255, 255, 255, 0.15);
    color: #ffffff;
  }
  .btn-apply {
    background: #ffd43b;
    color: #181a20;
  }
  .btn-apply:hover {
    background: #ffe066;
  }
</style>
</head>
<body>
  <div class="wrap">
    <div id="card" class="card" role="alert">
      <div class="top">
        ${iconMarkup}
        <div class="meta">
          <div class="title">${escapeHtml(options.title)}</div>
          <div class="body">${escapeHtml(options.body)}</div>
        </div>
        <button id="close-btn" class="close" type="button" aria-label="${escapeHtml(options.dismissLabel)}">×</button>
      </div>
      <div class="actions">
        <button id="dismiss-btn" class="btn btn-dismiss" type="button">${escapeHtml(options.dismissLabel)}</button>
        <button id="apply-btn" class="btn btn-apply" type="button">${escapeHtml(options.actionLabel)}</button>
      </div>
    </div>
  </div>
  <script>
    const trigger = (url) => {
      window.location.href = url
    }
    document.getElementById('card').addEventListener('click', () => trigger('${ACTION_APPLY_URL}'))
    document.getElementById('apply-btn').addEventListener('click', (event) => {
      event.stopPropagation()
      trigger('${ACTION_APPLY_URL}')
    })
    document.getElementById('dismiss-btn').addEventListener('click', (event) => {
      event.stopPropagation()
      trigger('${ACTION_DISMISS_URL}')
    })
    document.getElementById('close-btn').addEventListener('click', (event) => {
      event.stopPropagation()
      trigger('${ACTION_DISMISS_URL}')
    })
  </script>
</body>
</html>`
  }
}
