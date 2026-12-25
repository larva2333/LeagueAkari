import { GameClientMain } from '@main/shards/game-client'
import icon from '@resources/LA_ICON.ico?asset&asarUnpack'
import {
  SECONDARY_WINDOW_AUTO_SHOW_STAGES,
  type SecondaryWindowAutoShowStage
} from '@shared/shards/window-manager'
import { resolveThemeSetting } from '@shared/types/app-theme'
import { isInActiveGame } from '@shared/types/league-client/gameflow'
import { compareShallow, computed } from 'mobx'
import { z } from 'zod'

import { BaseAkariWindow } from '../base-akari-window'
import type { WindowManagerMainContext } from '../context'
import { repositionToAlignLeagueClientUx } from '../window-position-service'
import { type OverlayMode, SecondaryClientAttachController } from './client-attach-controller'
import { SecondaryWindowSettings, SecondaryWindowState } from './state'

export class AkariSecondaryWindow extends BaseAkariWindow<
  SecondaryWindowState,
  SecondaryWindowSettings
> {
  static readonly NAMESPACE_SUFFIX = 'secondary-window'
  static readonly HTML_ENTRY = 'secondary-window.html'
  static readonly TITLE = 'League Akari - Secondary'
  static readonly BASE_WIDTH = 530
  static readonly BASE_HEIGHT = 720
  static readonly MIN_WIDTH = 530
  static readonly MIN_HEIGHT = 530

  public shortcutTargetId: string
  private readonly _attachController: SecondaryClientAttachController

  constructor(_context: WindowManagerMainContext) {
    const state = new SecondaryWindowState()
    const settings = new SecondaryWindowSettings()

    super(_context, AkariSecondaryWindow.NAMESPACE_SUFFIX, state, settings, {
      baseWidth: AkariSecondaryWindow.BASE_WIDTH,
      baseHeight: AkariSecondaryWindow.BASE_HEIGHT,
      minWidth: AkariSecondaryWindow.MIN_WIDTH,
      minHeight: AkariSecondaryWindow.MIN_HEIGHT,
      htmlEntry: AkariSecondaryWindow.HTML_ENTRY,
      rememberPosition: true,
      rememberSize: true,
      repositionWindowIfInvisible: true,
      settingSchema: {
        enabled: { default: settings.enabled, schema: z.boolean() },
        autoShowStages: {
          default: settings.autoShowStages,
          schema: z.array(z.enum(SECONDARY_WINDOW_AUTO_SHOW_STAGES))
        },
        attachToClient: { default: settings.attachToClient, schema: z.boolean() },
        showShortcut: { default: settings.showShortcut, schema: z.string().nullable() },
        showSkinSelector: { default: settings.showSkinSelector, schema: z.boolean() }
      },
      browserWindowOptions: {
        title: AkariSecondaryWindow.TITLE,
        icon: icon,
        show: false,
        fullscreenable: false,
        frame: false,
        maximizable: false,
        skipTaskbar: true,
        titleBarStyle: 'hidden',
        trafficLightPosition: { x: 8, y: 8 },
        backgroundColor:
          resolveThemeSetting(
            _context.appCommon.settings.theme,
            _context.appCommon.state.systemMode
          ).colorTheme === 'dark'
            ? '#141416'
            : '#f3f3f4'
      }
    })

    this.shortcutTargetId = `${this._namespace}/show`
    this._attachController = new SecondaryClientAttachController({
      getWindow: () => this._window,
      getTrackedBounds: () => this.state.trackedBounds,
      getOpacity: () => this.settings.opacity,
      getPinned: () => this.settings.pinned,
      normalMinWidth: AkariSecondaryWindow.MIN_WIDTH,
      normalMinHeight: AkariSecondaryWindow.MIN_HEIGHT,
      onShow: (inactive) => this.showOrRestore(inactive),
      onHide: () => this.hide(),
      onRestoreClientWindow: () => this.restoreClientWindow()
    })
  }

  private _watchSecondaryWindow() {
    const currentStage = computed<SecondaryWindowAutoShowStage | null>(() => {
      const { phase } = this._leagueClient.data.gameflow
      if (isInActiveGame(phase)) {
        return 'in-game'
      }

      switch (phase) {
        case 'Lobby':
        case 'Matchmaking':
        case 'ReadyCheck':
          return 'lobby'
        case 'ChampSelect':
          return this._leagueClient.data.champSelect.session?.isSpectating === false
            ? 'champ-select'
            : null
        default:
          return null
      }
    })

    this._context.mobxUtils.reaction(
      () => {
        if (!this.settings.enabled || !this.state.ready || !this._leagueClient.state.isConnected) {
          return null
        }

        const stage = currentStage.get()
        return stage && this.settings.autoShowStages.includes(stage) ? stage : null
      },
      (stage) => {
        if (stage && !this.settings.attachToClient) {
          this.showOrRestore()
        }
      },
      { fireImmediately: true }
    )

    this._context.mobxUtils.reaction(
      () =>
        [this.settings.enabled, this._context.windowManager.state.isManagerFinishedInit] as const,
      ([enabled, finishedInit]) => {
        if (!finishedInit) {
          return
        }

        if (enabled) {
          this.createWindow()
        } else {
          this.close(true)
        }
      },
      { fireImmediately: true, delay: 500, equals: compareShallow }
    )

    this._ipc.onCall(this._namespace, 'repositionToAlignLeagueClientUx', (_, placement) => {
      if (this._window) {
        repositionToAlignLeagueClientUx(this._window, placement)
      }
    })

    this._ipc.onCall(
      this._namespace,
      'setOverlayLayout',
      (event, mode: OverlayMode, preferredHeight: number) => {
        if (event.sender !== this._window?.webContents) {
          return
        }

        this._attachController.updateLayout(mode, preferredHeight)
      }
    )

    this._mobxUtils.reaction(
      () => [this.settings.attachToClient, this.settings.enabled, this.state.ready] as const,
      ([attachToClient, enabled, ready]) => {
        if (attachToClient && enabled && ready) {
          this._attachController.start()
        } else {
          this._attachController.stop(ready && enabled)
        }
      },
      { fireImmediately: true, equals: compareShallow }
    )

    this._mobxUtils.reaction(
      () => [this._appCommon.settings.theme, this._appCommon.state.systemMode] as const,
      ([theme, systemMode]) => {
        if (!this._window || this._window.isDestroyed()) {
          return
        }

        const isDark = resolveThemeSetting(theme, systemMode).colorTheme === 'dark'
        this._window.setBackgroundColor(isDark ? '#141416' : '#f3f3f4')
      },
      { fireImmediately: true, equals: compareShallow }
    )

    this._mobxUtils.reaction(
      () => [this.settings.attachToClient, this.settings.opacity] as const,
      ([attachToClient]) => {
        if (attachToClient) {
          this._attachController.syncOpacity()
        }
      },
      { equals: compareShallow }
    )

    this._mobxUtils.reaction(
      () => this.settings.showShortcut,
      (shortcut) => {
        if (shortcut) {
          try {
            this._keyboardShortcuts.register(
              this.shortcutTargetId,
              shortcut,
              'normal',
              async () => {
                if (!this.state.show && (await GameClientMain.isGameClientForeground())) {
                  this.setPinned(true)
                }

                if (this.state.show) {
                  this.hide()
                } else {
                  this.show()
                }
              }
            )
          } catch {
            this._logger.warn('Failed to register secondary window shortcut')
            this._settingService.set('showShortcut', null)
          }
        } else {
          this._logger.debug('Unregister secondary window shortcut')
          this._keyboardShortcuts.unregisterByTargetId(this.shortcutTargetId)
        }
      },
      { fireImmediately: true }
    )
  }

  override async onInit() {
    await super.onInit()

    this._mobxUtils.reaction(
      () => this.state.ready,
      (ready) => {
        if (ready && this._window && !this._window.isDestroyed()) {
          this._window.setSkipTaskbar(true)
        }
      },
      { fireImmediately: true }
    )

    this._watchSecondaryWindow()
  }

  override async onDispose() {
    this._attachController.stop(false)
    await super.onDispose()
  }

  protected override shouldTrackBounds(): boolean {
    return !this.settings.attachToClient
  }

  protected override shouldApplyPinnedSetting(): boolean {
    return !this.settings.attachToClient
  }

  async restoreClientWindow() {
    try {
      await this._leagueClient.fixWindowMethodA()
    } catch (error) {
      this._logger.warn('Failed to restore League client window position', error)
    }
  }

  protected override getSettingPropKeys() {
    return [
      'enabled',
      'autoShowStages',
      'attachToClient',
      'showShortcut',
      'showSkinSelector'
    ] as const
  }
}
