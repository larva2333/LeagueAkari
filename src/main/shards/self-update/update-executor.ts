import { i18next } from '@main/i18n'
import icon from '@resources/LA_ICON.ico?asset'
import updateExecutablePath from '@resources/akari-updater.exe?asset'
import type { SelfUpdateReleaseInfo } from '@shared/shards/self-update'
import { formatError } from '@shared/utils/errors'
import { AxiosResponse } from 'axios'
import { Notification, app } from 'electron'
import cp from 'node:child_process'
import { createHash } from 'node:crypto'
import ofs from 'node:original-fs'
import path from 'node:path'
import { Readable, pipeline } from 'node:stream'

import {
  DOWNLOAD_DIR_NAME,
  EXECUTABLE_NAME,
  NEW_VERSION_FLAG,
  PLATFORM_UNSUPPORTED_REASON,
  type SelfUpdateActionResult,
  type SelfUpdateMainContext,
  UPDATE_EXECUTABLE_NAME,
  UPDATE_PROGRESS_UPDATE_INTERVAL
} from './context'
import {
  shouldApplyDownloadedUpdate,
  shouldDownloadUpdateArchive,
  shouldLaunchUpdaterOnQuit
} from './platform'
import { createApplyUpdaterArguments } from './updater-command'

interface UpdateJob {
  abortController: AbortController
  canceled: boolean
}

const UPDATE_CANCELED_ERROR_NAME = 'Canceled'
const CONNECT_TIMEOUT_WITH_FALLBACK_MS = 12_000
const CONNECT_TIMEOUT_FINAL_MS = 30_000
const STALL_TIMEOUT_MS = 12_000
const SLOW_CHECK_DELAY_MS = 15_000
const MIN_AVERAGE_SPEED_BYTES_PER_SEC = 100 * 1024

export const GITHUB_DOWNLOAD_PROXY_PREFIXES = [
  'https://gh-proxy.com/',
  'https://gh-proxy.org/',
  'https://hk.gh-proxy.com/',
  'https://edgeone.gh-proxy.com/',
  'https://cdn.gh-proxy.com/',
  'https://wget.la/'
] as const

export function buildUpdateDownloadCandidates(downloadUrl: string): string[] {
  if (!/^https:\/\/github\.com\//i.test(downloadUrl)) {
    return [downloadUrl]
  }

  return [
    downloadUrl,
    ...GITHUB_DOWNLOAD_PROXY_PREFIXES.map((prefix) => `${prefix}${downloadUrl}`)
  ]
}

function createUpdateCanceledError() {
  const error = new Error('Download canceled')
  error.name = UPDATE_CANCELED_ERROR_NAME
  return error
}

function isUpdateCanceledError(error: unknown) {
  return error instanceof Error && error.name === UPDATE_CANCELED_ERROR_NAME
}

function isHtmlResponse(headers: Record<string, unknown> | undefined) {
  const contentType = headers?.['content-type']
  return typeof contentType === 'string' && contentType.toLowerCase().includes('text/html')
}

export class SelfUpdateExecutor {
  private _updateOnQuitFn: (() => Promise<void>) | null = null
  private _updateCancelFn: (() => void) | null = null
  private _currentJob: UpdateJob | null = null

  constructor(private readonly _context: SelfUpdateMainContext) {}

  async start(release: SelfUpdateReleaseInfo): Promise<SelfUpdateActionResult> {
    if (!shouldDownloadUpdateArchive() || !shouldApplyDownloadedUpdate()) {
      this._context.logger.info('Skip self-update download and apply on unsupported platform', {
        platform: process.platform
      })
      this._context.state.setUpdateProgressInfo(null)
      return { result: 'failed', reason: PLATFORM_UNSUPPORTED_REASON }
    }

    const artifact = release.artifact
    if (!artifact) {
      this._context.logger.warn('Release has no supported Windows x64 7z artifact', {
        version: release.version
      })
      this._context.state.setUpdateProgressInfo(null)
      return { result: 'failed', reason: PLATFORM_UNSUPPORTED_REASON }
    }

    if (
      this._context.state.updateProgressInfo &&
      (this._context.state.updateProgressInfo.phase === 'downloading' ||
        this._context.state.updateProgressInfo.phase === 'waiting-for-restart')
    ) {
      return { result: 'no-op' }
    }

    const job = this._createJob()

    try {
      const downloadPath = await this._downloadUpdate(
        artifact.downloadUrl,
        artifact.fileName,
        artifact.sha256,
        job
      )
      await this._spawnUpdaterOnQuit(downloadPath, release.version, job)

      return { result: 'ok' }
    } catch (error) {
      if (this._isJobCanceled(job) || isUpdateCanceledError(error)) {
        this._context.state.setUpdateProgressInfo(null)
        return { result: 'ok' }
      }

      if (this._context.state.updateProgressInfo?.phase !== 'download-failed') {
        this._setDownloadFailed(artifact.size)
        this._context.ipc.sendEvent(
          this._context.namespace,
          'error-download-update',
          formatError(error)
        )
      }

      this._context.logger.warn('Self-update process failed', error)
      return { result: 'failed', reason: formatError(error) }
    } finally {
      if (
        this._currentJob === job &&
        this._context.state.updateProgressInfo?.phase !== 'waiting-for-restart'
      ) {
        this._currentJob = null
      }
    }
  }

  cancel(): SelfUpdateActionResult {
    if (!shouldApplyDownloadedUpdate()) {
      this._context.state.setUpdateProgressInfo(null)
      return { result: 'failed', reason: PLATFORM_UNSUPPORTED_REASON }
    }

    this._cancelCurrentJob()

    if (this._updateCancelFn) {
      try {
        this._updateCancelFn()
      } catch (error) {
        this._context.ipc.sendEvent(
          this._context.namespace,
          'error-cancel-update',
          formatError(error)
        )
        this._context.logger.warn(`Failed to cancel update task`, error)
      }
    }

    this._context.state.setUpdateProgressInfo(null)
    return { result: 'ok' }
  }

  async runUpdateOnQuit() {
    if (!shouldLaunchUpdaterOnQuit(app.isPackaged)) {
      if (this._updateOnQuitFn) {
        this._context.logger.info('Skip launching updater outside a packaged Windows build', {
          isPackaged: app.isPackaged,
          platform: process.platform
        })
      }

      this.cancel()
      return
    }

    await this._updateOnQuitFn?.()
  }

  cancelIfNotWaitingForRestart() {
    if (this._context.state.updateProgressInfo?.phase !== 'waiting-for-restart') {
      this.cancel()
    }
  }

  private _createJob(): UpdateJob {
    const job = {
      abortController: new AbortController(),
      canceled: false
    }

    this._currentJob = job
    this._updateCancelFn = null
    return job
  }

  private _cancelCurrentJob() {
    if (!this._currentJob || this._currentJob.canceled) {
      return
    }

    this._currentJob.canceled = true
    this._currentJob.abortController.abort()
  }

  private _isJobCanceled(job: UpdateJob) {
    return job.canceled || this._currentJob !== job || job.abortController.signal.aborted
  }

  private _setDownloadFailed(fileSize: number) {
    this._context.state.setUpdateProgressInfo({
      phase: 'download-failed',
      downloadingProgress: 0,
      averageDownloadSpeed: 0,
      downloadTimeLeft: -1,
      fileSize
    })
  }

  private async _downloadUpdate(
    downloadUrl: string,
    filename: string,
    expectedSha256: string | null | undefined,
    job: UpdateJob
  ) {
    if (!shouldDownloadUpdateArchive()) {
      this._context.logger.info('Skip update archive download on unsupported platform', {
        platform: process.platform
      })
      this._context.state.setUpdateProgressInfo(null)
      throw new Error(PLATFORM_UNSUPPORTED_REASON)
    }

    const { state, logger, ipc, namespace } = this._context
    const candidates = buildUpdateDownloadCandidates(downloadUrl)
    let lastError: unknown = null
    let lastKnownTotalLength = 0

    for (let index = 0; index < candidates.length; index++) {
      const candidateUrl = candidates[index]
      const hasFallback = index < candidates.length - 1

      try {
        return await this._downloadUpdateFromUrl(
          candidateUrl,
          filename,
          expectedSha256,
          job,
          hasFallback,
          (totalLength) => {
            if (totalLength > 0) {
              lastKnownTotalLength = totalLength
            }
          }
        )
      } catch (error) {
        if (this._isJobCanceled(job) || isUpdateCanceledError(error)) {
          state.setUpdateProgressInfo(null)
          ipc.sendEvent(namespace, 'cancel-download-update')
          throw createUpdateCanceledError()
        }

        lastError = error
        if (hasFallback) {
          logger.warn(
            `Update download failed or too slow from ${candidateUrl}, trying fallback source (${index + 2}/${candidates.length})`,
            error
          )
        }
      }
    }

    this._setDownloadFailed(lastKnownTotalLength)
    logger.warn('Failed to download update from all candidate sources', lastError)
    ipc.sendEvent(namespace, 'error-download-update', formatError(lastError))
    throw lastError instanceof Error ? lastError : new Error(formatError(lastError))
  }

  private async _downloadUpdateFromUrl(
    downloadUrl: string,
    filename: string,
    expectedSha256: string | null | undefined,
    job: UpdateJob,
    hasFallback: boolean,
    onTotalLength: (length: number) => void
  ) {
    const { state, logger, httpClient } = this._context

    state.setUpdateProgressInfo({
      phase: 'downloading',
      downloadingProgress: 0,
      averageDownloadSpeed: 0,
      downloadTimeLeft: -1,
      fileSize: 0
    })

    const attemptAbortController = new AbortController()
    const abortAttempt = () => attemptAbortController.abort()
    job.abortController.signal.addEventListener('abort', abortAttempt, { once: true })

    let connectTimeoutId: NodeJS.Timeout | null = setTimeout(
      () => {
        attemptAbortController.abort()
      },
      hasFallback ? CONNECT_TIMEOUT_WITH_FALLBACK_MS : CONNECT_TIMEOUT_FINAL_MS
    )

    let resp: AxiosResponse<Readable>
    try {
      resp = await httpClient.get<Readable>(downloadUrl, {
        responseType: 'stream',
        signal: attemptAbortController.signal
      })

      if (isHtmlResponse(resp.headers as Record<string, unknown>)) {
        resp.data.destroy(new Error('Unexpected HTML response from download mirror'))
        throw new Error('Unexpected HTML response from download mirror')
      }

      logger.info(`Connected, downloading update from: ${downloadUrl}, filename: ${filename}`)
    } catch (error) {
      if (connectTimeoutId) {
        clearTimeout(connectTimeoutId)
        connectTimeoutId = null
      }
      job.abortController.signal.removeEventListener('abort', abortAttempt)

      if (this._isJobCanceled(job)) {
        throw createUpdateCanceledError()
      }

      throw error
    } finally {
      if (connectTimeoutId) {
        clearTimeout(connectTimeoutId)
        connectTimeoutId = null
      }
    }

    const totalLength = Number(resp.headers['content-length']) || -1
    onTotalLength(totalLength)

    state.setUpdateProgressInfo({
      phase: 'downloading',
      downloadingProgress: 0,
      averageDownloadSpeed: 0,
      downloadTimeLeft: -1,
      fileSize: totalLength
    })

    const appDir = app.getPath('userData')
    const downloadDir = path.join(appDir, DOWNLOAD_DIR_NAME)
    const downloadPath = path.join(downloadDir, filename)

    await ofs.promises.mkdir(downloadDir, { recursive: true })

    const now = Date.now()
    const hash = expectedSha256 ? createHash('sha256') : null

    let totalDownloaded = 0
    const downloadStartTime = now
    let lastUpdateProgressTime = now
    let lastDataTime = now
    let fallbackCheckTimer: NodeJS.Timeout | null = null

    const clearWatchTimers = () => {
      if (fallbackCheckTimer) {
        clearInterval(fallbackCheckTimer)
        fallbackCheckTimer = null
      }
    }

    const asyncTask = new Promise<string>((resolve, reject) => {
      const writer = ofs.createWriteStream(downloadPath)

      this._updateCancelFn = () => {
        job.canceled = true
        job.abortController.abort()
        attemptAbortController.abort()
        clearWatchTimers()
        const error = createUpdateCanceledError()
        resp.data.destroy(error)
        writer.close()
        logger.info(`Cancelled downloading update ${downloadPath}`)
      }

      if (hasFallback) {
        fallbackCheckTimer = setInterval(() => {
          if (this._isJobCanceled(job)) {
            return
          }

          const current = Date.now()
          const stalledMs = current - lastDataTime
          const elapsedMs = current - downloadStartTime
          const averageSpeed = (totalDownloaded / Math.max(1, elapsedMs)) * 1e3

          if (stalledMs >= STALL_TIMEOUT_MS) {
            resp.data.destroy(new Error(`Download stalled for ${Math.round(stalledMs / 1000)}s`))
            return
          }

          if (elapsedMs >= SLOW_CHECK_DELAY_MS && averageSpeed < MIN_AVERAGE_SPEED_BYTES_PER_SEC) {
            resp.data.destroy(
              new Error(`Download too slow (${Math.round(averageSpeed / 1024)} KB/s)`)
            )
          }
        }, 2000)
      }

      const updateProgress = (nowTime: number, completed = false) => {
        const elapsedMs = Math.max(1, nowTime - downloadStartTime)
        const averageSpeed = (totalDownloaded / elapsedMs) * 1e3
        const hasKnownTotalLength = totalLength > 0
        const progress = hasKnownTotalLength
          ? Math.min(1, totalDownloaded / totalLength)
          : completed
            ? 1
            : 0
        const timeSecondsLeft =
          hasKnownTotalLength && averageSpeed > 0
            ? Math.max(0, (totalLength - totalDownloaded) / averageSpeed)
            : -1

        state.setUpdateProgressInfo({
          phase: 'downloading',
          downloadingProgress: progress,
          averageDownloadSpeed: averageSpeed,
          downloadTimeLeft: timeSecondsLeft,
          fileSize: totalLength
        })
      }

      resp.data.on('data', (chunk) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
        totalDownloaded += buffer.length
        lastDataTime = Date.now()
        hash?.update(buffer)

        if (lastDataTime - lastUpdateProgressTime >= UPDATE_PROGRESS_UPDATE_INTERVAL) {
          lastUpdateProgressTime = lastDataTime
          updateProgress(lastDataTime)
        }
      })

      resp.data.on('end', () => {
        updateProgress(Date.now(), true)
      })

      pipeline(resp.data, writer, (error) => {
        clearWatchTimers()
        job.abortController.signal.removeEventListener('abort', abortAttempt)
        this._updateCancelFn = null

        const removeArchiveAndReject = (finalError: Error) => {
          ofs.promises
            .rm(downloadPath, { force: true })
            .catch((rmError) =>
              logger.warn(`Failed to remove update archive ${downloadPath}`, rmError)
            )
            .finally(() => reject(finalError))
        }

        if (error || this._isJobCanceled(job)) {
          const finalError = this._isJobCanceled(job)
            ? createUpdateCanceledError()
            : error || createUpdateCanceledError()

          removeArchiveAndReject(finalError)
          return
        }

        if (hash && expectedSha256) {
          const actualSha256 = hash.digest('hex').toLowerCase()
          if (actualSha256 !== expectedSha256.toLowerCase()) {
            removeArchiveAndReject(
              new Error(`SHA-256 mismatch: expected ${expectedSha256}, got ${actualSha256}`)
            )
            return
          }
        }

        logger.info(`Downloaded and wrote to: ${downloadPath}`)
        resolve(downloadPath)
      })
    })

    return asyncTask
  }

  private async _spawnUpdaterOnQuit(archivePath: string, newVersion: string, job: UpdateJob) {
    if (!shouldApplyDownloadedUpdate()) {
      this._context.logger.info('Skip update archive apply on unsupported platform', {
        platform: process.platform
      })
      this._context.state.setUpdateProgressInfo(null)
      throw new Error(PLATFORM_UNSUPPORTED_REASON)
    }

    if (this._isJobCanceled(job)) {
      throw createUpdateCanceledError()
    }

    const { logger, appCommon, state } = this._context
    const copiedExecutablePath = path.join(app.getPath('temp'), UPDATE_EXECUTABLE_NAME)

    logger.info(
      'Writing update executable',
      updateExecutablePath.replace('app.asar', 'app.asar.unpacked'),
      copiedExecutablePath
    )

    await ofs.promises.copyFile(
      updateExecutablePath.replace('app.asar', 'app.asar.unpacked'),
      copiedExecutablePath
    )

    if (this._isJobCanceled(job)) {
      await ofs.promises.rm(copiedExecutablePath, { force: true, recursive: true })
      throw createUpdateCanceledError()
    }

    const appExePath = app.getPath('exe')
    const appDir = path.dirname(appExePath)

    if (this._updateOnQuitFn) {
      logger.info(`Previous update task exists, removing previous task`)
    }

    logger.info(
      `Adding exit task: update process ${copiedExecutablePath}: ${archivePath} -> ${appDir}, executable: ${EXECUTABLE_NAME}`
    )

    this._createNotification(
      i18next.t('appName', { ns: 'common' }),
      i18next.t('self-update-main.updateOnQuit')
    )

    const updateOnQuitFn = async () => {
      const c = cp.spawn(
        copiedExecutablePath,
        createApplyUpdaterArguments({
          locale: appCommon.settings.locale,
          archivePath,
          targetPath: appDir
        }),
        {
          detached: true,
          stdio: 'ignore',
          cwd: app.getPath('temp')
        }
      )

      logger.info(`Command: ${c.spawnargs.join(' ')}`)

      c.unref()

      await ofs.promises.writeFile(
        path.join(app.getPath('userData'), NEW_VERSION_FLAG),
        JSON.stringify(newVersion)
      )
    }

    this._updateOnQuitFn = updateOnQuitFn

    state.setUpdateProgressInfo({
      phase: 'waiting-for-restart',
      downloadingProgress: 1,
      averageDownloadSpeed: 0,
      downloadTimeLeft: 0,
      fileSize: 0
    })

    this._updateCancelFn = () => {
      job.canceled = true
      job.abortController.abort()

      ofs.promises.rm(copiedExecutablePath, { force: true, recursive: true }).catch((error) => {
        logger.warn(`Failed to remove update script ${copiedExecutablePath}`, error)
      })

      ofs.promises.rm(archivePath, { recursive: true, force: true }).catch((error) => {
        logger.warn(`Failed to remove update archive ${archivePath}`, error)
      })

      this._updateCancelFn = null
      this._updateOnQuitFn = null
      if (this._currentJob === job) {
        this._currentJob = null
      }
      state.setUpdateProgressInfo(null)

      logger.info(
        `Cancelling exit update task`,
        `Deleting update script ${copiedExecutablePath}`,
        `Deleting update archive ${archivePath}`
      )
    }
  }

  private _createNotification(title = 'League Akari', text: string) {
    const notification = new Notification({
      title,
      body: text,
      icon
    })

    notification.show()
  }
}
