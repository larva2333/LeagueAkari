import { supportsAdministratorRelaunch } from '@main/administrator-relaunch'
import icon from '@resources/LA_ICON.ico?asset'
import macosTrayIcon from '@resources/iconTemplate.png?asset'
import { Menu, MenuItem, Tray, app, nativeImage } from 'electron'
import i18next from 'i18next'

import { AppCommonMain } from '../app-common'
import type { TrayMainContext } from './context'
import { PendingUpdateToast } from './pending-update-toast'

export class TrayMenuController {
  private _trayIcon: Tray | null = null
  private _contextMenu: Menu | null = null
  private _localUpdatePollTimer: NodeJS.Timeout | null = null
  private _notifiedPendingUpdate = false
  private _lastPendingUpdateState: boolean | null = null
  private readonly _pendingUpdateToast = new PendingUpdateToast()

  mainWindowDevTrayItem!: MenuItem
  secondaryWindowTrayItem!: MenuItem
  secondaryWindowDevTrayItem!: MenuItem
  ongoingGameWindowDevTrayItem!: MenuItem
  cdTimerWindowDevTrayItem!: MenuItem
  restartTrayItem!: MenuItem
  restartAsAdminTrayItem: MenuItem | null = null
  restoreClientWindowTrayItem: MenuItem | null = null
  voiceAssistantMenuItem: MenuItem | null = null
  quitTrayItem!: MenuItem
  adjustAllWindowPositionsTrayItem!: MenuItem

  constructor(private readonly context: TrayMainContext) {}

  build() {
    const { appCommon, ipc, windowManager } = this.context
    this._trayIcon = new Tray(this._createTrayIcon())

    this.mainWindowDevTrayItem = new MenuItem({
      label: i18next.t('tray.dev.toggleMainWindowDevtools'),
      type: 'normal',
      click: () => windowManager.mainWindow.toggleDevtools()
    })

    this.secondaryWindowTrayItem = new MenuItem({
      label: i18next.t('tray.secondaryWindow'),
      type: 'normal',
      click: () => windowManager.secondaryWindow.showOrRestore(),
      enabled: windowManager.secondaryWindow.settings.enabled
    })

    this.secondaryWindowDevTrayItem = new MenuItem({
      label: i18next.t('tray.dev.toggleSecondaryWindowDevtools'),
      type: 'normal',
      click: () => windowManager.secondaryWindow.toggleDevtools(),
      enabled: windowManager.secondaryWindow.settings.enabled
    })

    this.ongoingGameWindowDevTrayItem = new MenuItem({
      label: i18next.t('tray.dev.toggleOngoingGameWindowDevtools'),
      type: 'normal',
      click: () => windowManager.ongoingGameWindow?.toggleDevtools(),
      enabled: windowManager.ongoingGameWindow.settings.enabled
    })

    this.cdTimerWindowDevTrayItem = new MenuItem({
      label: i18next.t('tray.dev.toggleCdTimerWindowDevtools'),
      type: 'normal',
      click: () => windowManager.cdTimerWindow.toggleDevtools(),
      enabled: windowManager.cdTimerWindow.settings.enabled
    })

    this.adjustAllWindowPositionsTrayItem = new MenuItem({
      label: i18next.t('tray.adjustAllWindowPositions'),
      type: 'normal',
      click: () => {
        windowManager.mainWindow.repositionWindowIfInvisible()
        windowManager.secondaryWindow.repositionWindowIfInvisible()
        windowManager.ongoingGameWindow.repositionWindowIfInvisible()
        windowManager.cdTimerWindow.repositionWindowIfInvisible()
      }
    })

    this.restartTrayItem = new MenuItem({
      label: i18next.t(
        appCommon.hasPendingLocalUpdate() ? 'tray.restartAndApplyUpdate' : 'tray.restart'
      ),
      type: 'normal',
      click: () => appCommon.restart()
    })

    this.restartAsAdminTrayItem = supportsAdministratorRelaunch()
      ? new MenuItem({
          label: i18next.t(
            appCommon.state.isElevated ? 'tray.restartAsAdminActive' : 'tray.restartAsAdmin'
          ),
          type: 'normal',
          enabled: !appCommon.state.isElevated,
          click: () => {
            void appCommon.relaunchAsAdministrator().catch(() => {
              // Failures and UAC cancellation are already logged by AdministratorRelaunchExecutor.
            })
          }
        })
      : null

    this.restoreClientWindowTrayItem =
      process.platform === 'win32'
        ? new MenuItem({
            label: i18next.t('tray.restoreClientWindow'),
            type: 'normal',
            click: () => {
              void windowManager.secondaryWindow.restoreClientWindow()
            }
          })
        : null

    this.voiceAssistantMenuItem =
      process.platform === 'win32'
        ? new MenuItem({
            label: i18next.t('tray.voiceAssistant.title'),
            type: 'submenu',
            submenu: Menu.buildFromTemplate([
              {
                label: i18next.t('tray.voiceAssistant.togglePanel'),
                type: 'normal',
                click: () => windowManager.voiceAssistantWindow.toggleVisibility()
              },
              {
                label: i18next.t('tray.voiceAssistant.repair'),
                type: 'normal',
                click: () => this.context.voiceAssistant.repair()
              },
              {
                label: i18next.t('tray.voiceAssistant.rebuildPanel'),
                type: 'normal',
                click: () => this.context.voiceAssistant.repair({ rebuildWindow: true })
              },
              {
                label: i18next.t('tray.voiceAssistant.resetPosition'),
                type: 'normal',
                click: () => windowManager.voiceAssistantWindow.resetPosition()
              }
            ])
          })
        : null

    this.quitTrayItem = new MenuItem({
      label: i18next.t('tray.quit'),
      type: 'normal',
      click: () => windowManager.mainWindow.close(true)
    })

    this._contextMenu = this._buildContextMenu()

    // 全局标题栏
    if (process.platform !== 'darwin') {
      this._trayIcon.setToolTip('League Akari')
    }

    this._trayIcon.addListener('click', () => windowManager.mainWindow.showOrRestore())
    this._trayIcon.addListener('balloon-click', () => {
      if (this.context.appCommon.hasPendingLocalUpdate()) {
        this.context.appCommon.restart()
      }
    })
    this._trayIcon.addListener('right-click', () => {
      this._syncPendingUpdateMenuItem()
      this._trayIcon?.popUpContextMenu(this._contextMenu!)
    })

    this._startPendingUpdateWatch()

    if (process.platform === 'darwin') {
      const template = [
        new MenuItem({
          label: app.name,
          submenu: [
            {
              label: i18next.t('tray.about'),
              accelerator: 'Cmd+i',
              click: () => {
                // 这里的名称空间借用了 app-common-main
                ipc.sendEvent(AppCommonMain.id, 'show-about-akari')
                windowManager.mainWindow.showOrRestore()
              }
            },
            { type: 'separator' },
            {
              label: i18next.t('tray.settings'),
              accelerator: 'Cmd+,',
              click: () => {
                ipc.sendEvent(AppCommonMain.id, 'show-settings')
                windowManager.mainWindow.showOrRestore()
              }
            },
            { type: 'separator' },
            { role: 'quit' }
          ]
        }),
        new MenuItem({ role: 'editMenu' }),
        new MenuItem({ role: 'windowMenu' })
      ]

      Menu.setApplicationMenu(Menu.buildFromTemplate(template))
    }
  }

  rebuild() {
    this.destroyTrayIcon()
    this.build()
  }

  destroy() {
    this.destroyTrayIcon()
    Menu.setApplicationMenu(null)
  }

  destroyTrayIcon() {
    if (this._localUpdatePollTimer) {
      clearInterval(this._localUpdatePollTimer)
      this._localUpdatePollTimer = null
    }

    this._lastPendingUpdateState = null
    this._pendingUpdateToast.hide()
    this._trayIcon?.destroy()
    this._trayIcon = null
  }

  private _syncPendingUpdateMenuItem() {
    const hasPending = this.context.appCommon.hasPendingLocalUpdate()
    if (this._lastPendingUpdateState === hasPending) {
      return
    }

    this._lastPendingUpdateState = hasPending
    this.restartTrayItem.label = i18next.t(
      hasPending ? 'tray.restartAndApplyUpdate' : 'tray.restart'
    )
    if (this._trayIcon && process.platform !== 'darwin') {
      this._trayIcon.setToolTip(
        hasPending ? i18next.t('tray.pendingUpdateTooltip') : 'League Akari'
      )
    }

    if (this._contextMenu) {
      this._contextMenu = this._buildContextMenu()
    }
  }

  private _buildContextMenu() {
    return Menu.buildFromTemplate([
      {
        label: 'League Akari',
        type: 'normal',
        click: () => this.context.windowManager.mainWindow.showOrRestore()
      },
      {
        type: 'separator'
      },
      {
        label: 'Dev',
        type: 'submenu',
        submenu: Menu.buildFromTemplate([
          this.mainWindowDevTrayItem,
          this.secondaryWindowDevTrayItem,
          this.ongoingGameWindowDevTrayItem,
          this.cdTimerWindowDevTrayItem,
          {
            type: 'separator'
          },
          this.adjustAllWindowPositionsTrayItem
        ])
      },
      {
        type: 'separator'
      },
      this.secondaryWindowTrayItem,
      ...(this.voiceAssistantMenuItem ? [this.voiceAssistantMenuItem] : []),
      ...(this.restoreClientWindowTrayItem ? [this.restoreClientWindowTrayItem] : []),
      {
        type: 'separator'
      },
      this.restartTrayItem,
      ...(this.restartAsAdminTrayItem ? [this.restartAsAdminTrayItem] : []),
      this.quitTrayItem
    ])
  }

  private _startPendingUpdateWatch() {
    if (this._localUpdatePollTimer) {
      clearInterval(this._localUpdatePollTimer)
    }

    const check = () => {
      const hasPending = this.context.appCommon.hasPendingLocalUpdate()
      this._syncPendingUpdateMenuItem()

      if (hasPending && !this._notifiedPendingUpdate) {
        this._notifiedPendingUpdate = true
        this._showPendingUpdateNotification()
      } else if (!hasPending) {
        this._notifiedPendingUpdate = false
        this._pendingUpdateToast.hide()
      }
    }

    check()
    this._localUpdatePollTimer = setInterval(check, 3000)
  }

  private _showPendingUpdateNotification() {
    this._pendingUpdateToast.show({
      title: i18next.t('tray.pendingUpdateTitle'),
      body: i18next.t('tray.pendingUpdateBody'),
      actionLabel: i18next.t('tray.pendingUpdateAction'),
      dismissLabel: i18next.t('tray.pendingUpdateDismiss'),
      logger: this.context.logger,
      onApply: () => {
        if (this.context.appCommon.hasPendingLocalUpdate()) {
          this.context.appCommon.restart()
        } else {
          this.context.logger.warn('Pending update toast clicked, but no pending update was found')
        }
      }
    })
  }

  private _createTrayIcon() {
    if (process.platform !== 'darwin') {
      return icon
    }

    const originalImage = nativeImage.createFromPath(macosTrayIcon)
    const size = originalImage.getSize()
    const aspectRatio = size.width / size.height
    const trayIcon = originalImage.resize({ width: Math.round(16 * aspectRatio), height: 16 })
    trayIcon.setTemplateImage(true)
    return trayIcon
  }
}
