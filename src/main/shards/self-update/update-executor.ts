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
  preservePartial: boolean
}

const UPDATE_CANCELED_ERROR_NAME = 'Canceled'
const PARTIAL_FILE_SUFFIX = '.part'
const CONNECT_TIMEOUT_WITH_FALLBACK_MS = 12_000
const CONNECT_TIMEOUT_FINAL_MS = 30_000
const STALL_TIMEOUT_MS = 12_000
const SLOW_CHECK_DELAY_MS = 15_000
const MIN_AVERAGE_SPEED_BYTES_PER_SEC = 100 * 1024

export const GITHUB_DOWNLOAD_PROXY_PREFIXES = [
  'https://gh-proxy.org/',
  'https://gh-proxy.com/',
  'https://edgeone.gh-proxy.com/',
  'https://hk.gh-proxy.com/',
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

function getPartialPath(archivePath: string) {
  return `${archivePath}${PARTIAL_FILE_SUFFIX}`
}

async function getExistingFileSize(filePath: string): Promise<number> {
  try {
    const stat = await ofs.promises.stat(filePath)
    return stat.isFile() ? stat.size : 0
  } catch {
    return 0
  }
}

async function computeFileSha256(filePath: string): Promise<string> {
  const hash = createHash('sha256')
  const stream = ofs.createReadStream(filePath)

  return new Promise<string>((resolve, reject) => {
    stream.on('data', (chunk) => {
      hash.update(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    })
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()))
  })
}

function parseContentRange(header: unknown): { start: number; end: number; total: number } | null {
  if (typeof header !== 'string') {
    return null
  }

  const match = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(header.trim())
  if (!match) {
    return null
  }

  const start = Number(match[1])
  const end = Number(match[2])
  const total = match[3] === '*' ? -1 : Number(match[3])
  if (!Number.isFinite(start) || !Number.isFinite(end) || (total !== -1 && !Number.isFinite(total))) {
    return null
  }

  return { start, end, total }
}

function getHttpStatus(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as { response?: { status?: unknown } }).response
    if (typeof response?.status === 'number') {
      return response.status
    }
  }

  return undefined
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
      this._currentJob ||
      (this._context.state.updateProgressInfo &&
        (this._context.state.updateProgressInfo.phase === 'downloading' ||
          this._context.state.updateProgressInfo.phase === 'waiting-for-restart'))
    ) {
      return { result: 'no-op' }
    }

    const job = this._createJob()
    this._context.state.setUpdateProgressInfo({
      phase: 'downloading',
      downloadingProgress: 0,
      averageDownloadSpeed: 0,
      downloadTimeLeft: -1,
      fileSize: artifact.size > 0 ? artifact.size : 0
    })

    try {
      const existingArchivePath = await this._findVerifiedArchive(
        artifact.fileName,
        artifact.size,
        artifact.sha256
      )
      const downloadPath =
        existingArchivePath ??
        (await this._downloadUpdate(
          artifact.downloadUrl,
          artifact.fileName,
          artifact.size,
          artifact.sha256,
          job
        ))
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

  cancel(removeFiles = true): SelfUpdateActionResult {
    if (!shouldApplyDownloadedUpdate()) {
      this._context.state.setUpdateProgressInfo(null)
      return { result: 'failed', reason: PLATFORM_UNSUPPORTED_REASON }
    }

    this._cancelCurrentJob(!removeFiles)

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
      // 退出或关机中止下载时保留 .part 临时文件，方便下次启动断点续传
      this.cancel(false)
    }
  }

  private _createJob(): UpdateJob {
    const job = {
      abortController: new AbortController(),
      canceled: false,
      preservePartial: false
    }

    this._currentJob = job
    this._updateCancelFn = null
    return job
  }

  private _cancelCurrentJob(preservePartial = false) {
    if (!this._currentJob || this._currentJob.canceled) {
      return
    }

    this._currentJob.preservePartial = preservePartial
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

  private async _verifyArchiveFile(
    filePath: string,
    expectedSize: number,
    expectedSha256: string | null | undefined
  ): Promise<'valid' | 'missing' | 'invalid'> {
    const size = await getExistingFileSize(filePath)
    if (size <= 0) {
      return 'missing'
    }

    if (expectedSize > 0 && size !== expectedSize) {
      return 'invalid'
    }

    if (!expectedSha256) {
      return 'valid'
    }

    try {
      const actualSha256 = await computeFileSha256(filePath)
      return actualSha256 === expectedSha256.toLowerCase() ? 'valid' : 'invalid'
    } catch {
      return 'invalid'
    }
  }

  private async _findVerifiedArchive(
    filename: string,
    expectedSize: number,
    expectedSha256: string | null | undefined
  ): Promise<string | null> {
    const { logger } = this._context
    const downloadDir = path.join(app.getPath('userData'), DOWNLOAD_DIR_NAME)
    const archivePath = path.join(downloadDir, filename)
    const partialPath = getPartialPath(archivePath)

    const archiveCheck = await this._verifyArchiveFile(archivePath, expectedSize, expectedSha256)
    if (archiveCheck === 'valid') {
      logger.info(`Reusing verified downloaded update archive: ${archivePath}`)
      return archivePath
    }

    if (archiveCheck === 'invalid') {
      await ofs.promises.rm(archivePath, { force: true }).catch(() => undefined)
    }

    // 如果上次刚好把 .part 下载完整但没来得及 rename，直接校验并转正，不重新下载
    const partialSize = await getExistingFileSize(partialPath)
    if (expectedSize > 0 && partialSize === expectedSize) {
      const partialCheck = await this._verifyArchiveFile(partialPath, expectedSize, expectedSha256)
      if (partialCheck === 'valid') {
        await ofs.promises.rename(partialPath, archivePath)
        logger.info(`Promoted completed partial update archive: ${archivePath}`)
        return archivePath
      }

      await ofs.promises.rm(partialPath, { force: true }).catch(() => undefined)
    }

    return null
  }

  private async _downloadUpdate(
    downloadUrl: string,
    filename: string,
    expectedSize: number,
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
    let lastKnownTotalLength = expectedSize > 0 ? expectedSize : 0

    for (let index = 0; index < candidates.length; index++) {
      const candidateUrl = candidates[index]
      const hasFallback = index < candidates.length - 1

      try {
        return await this._downloadUpdateFromUrl(
          candidateUrl,
          filename,
          expectedSize,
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
    expectedSize: number,
    expectedSha256: string | null | undefined,
    job: UpdateJob,
    hasFallback: boolean,
    onTotalLength: (length: number) => void
  ) {
    const { state, logger, httpClient } = this._context
    const appDir = app.getPath('userData')
    const downloadDir = path.join(appDir, DOWNLOAD_DIR_NAME)
    const archivePath = path.join(downloadDir, filename)
    const partialPath = getPartialPath(archivePath)

    await ofs.promises.mkdir(downloadDir, { recursive: true })

    let existingBytes = await getExistingFileSize(partialPath)
    if (expectedSize > 0 && existingBytes > expectedSize) {
      await ofs.promises.rm(partialPath, { force: true }).catch(() => undefined)
      existingBytes = 0
    }

    state.setUpdateProgressInfo({
      phase: 'downloading',
      downloadingProgress: expectedSize > 0 ? Math.min(1, existingBytes / expectedSize) : 0,
      averageDownloadSpeed: 0,
      downloadTimeLeft: -1,
      fileSize: expectedSize > 0 ? expectedSize : 0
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
    let resumeOffset = existingBytes
    try {
      resp = await httpClient.get<Readable>(downloadUrl, {
        responseType: 'stream',
        signal: attemptAbortController.signal,
        headers: existingBytes > 0 ? { Range: `bytes=${existingBytes}-` } : undefined
      })

      if (isHtmlResponse(resp.headers as Record<string, unknown>)) {
        resp.data.destroy(new Error('Unexpected HTML response from download mirror'))
        throw new Error('Unexpected HTML response from download mirror')
      }

      const statusCode = resp.status ?? 200
      if (statusCode !== 206) {
        resumeOffset = 0
      } else if (existingBytes > 0) {
        const range = parseContentRange(resp.headers['content-range'])
        if (range && range.start !== existingBytes) {
          resumeOffset = 0
          await ofs.promises.rm(partialPath, { force: true }).catch(() => undefined)
          resp.data.destroy(new Error('Invalid Content-Range offset from download mirror'))
          throw new Error('Invalid Content-Range offset from download mirror')
        }
      }

      logger.info(
        `Connected, ${resumeOffset > 0 ? `resuming from ${resumeOffset} bytes` : 'downloading'} update from: ${downloadUrl}, filename: ${filename}`
      )
    } catch (error) {
      if (connectTimeoutId) {
        clearTimeout(connectTimeoutId)
        connectTimeoutId = null
      }
      job.abortController.signal.removeEventListener('abort', abortAttempt)

      if (getHttpStatus(error) === 416) {
        await ofs.promises.rm(partialPath, { force: true }).catch(() => undefined)
      }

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

    const contentRange = resumeOffset > 0 ? parseContentRange(resp.headers['content-range']) : null
    const contentLength = Number(resp.headers['content-length']) || 0
    const totalLength =
      contentRange && contentRange.total > 0
        ? contentRange.total
        : resumeOffset > 0 && contentLength > 0
          ? resumeOffset + contentLength
          : contentLength > 0
            ? contentLength
            : expectedSize > 0
              ? expectedSize
              : -1
    onTotalLength(totalLength)

    state.setUpdateProgressInfo({
      phase: 'downloading',
      downloadingProgress: totalLength > 0 ? Math.min(1, resumeOffset / totalLength) : 0,
      averageDownloadSpeed: 0,
      downloadTimeLeft: -1,
      fileSize: totalLength
    })

    const now = Date.now()

    let sessionDownloaded = 0
    let totalDownloaded = resumeOffset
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
      const writer = ofs.createWriteStream(partialPath, {
        flags: resumeOffset > 0 ? 'a' : 'w'
      })

      this._updateCancelFn = () => {
        job.canceled = true
        job.abortController.abort()
        attemptAbortController.abort()
        clearWatchTimers()
        const error = createUpdateCanceledError()
        resp.data.destroy(error)
        writer.close()
        if (job.preservePartial) {
          logger.info(`Paused downloading update, keeping partial file ${partialPath}`)
        } else {
          logger.info(`Cancelled downloading update ${partialPath}`)
        }
      }

      if (hasFallback) {
        fallbackCheckTimer = setInterval(() => {
          if (this._isJobCanceled(job)) {
            return
          }

          const current = Date.now()
          const stalledMs = current - lastDataTime
          const elapsedMs = current - downloadStartTime
          const averageSpeed = (sessionDownloaded / Math.max(1, elapsedMs)) * 1e3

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
        const averageSpeed = (sessionDownloaded / elapsedMs) * 1e3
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
        sessionDownloaded += buffer.length
        totalDownloaded += buffer.length
        lastDataTime = Date.now()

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

        const removePartialAndReject = (finalError: Error) => {
          ofs.promises
            .rm(partialPath, { force: true })
            .catch((rmError) =>
              logger.warn(`Failed to remove update archive ${partialPath}`, rmError)
            )
            .finally(() => reject(finalError))
        }

        if (error || this._isJobCanceled(job)) {
          const canceled = this._isJobCanceled(job)
          const finalError = canceled
            ? createUpdateCanceledError()
            : error || createUpdateCanceledError()

          if (canceled && !job.preservePartial) {
            removePartialAndReject(finalError)
          } else {
            // 中断、失败、慢速切换或退出时保留 .part 文件，供下次断点续传
            reject(finalError)
          }
          return
        }

        void (async () => {
          const targetSize = totalLength > 0 ? totalLength : expectedSize
          const downloadedSize = await getExistingFileSize(partialPath)
          if (targetSize > 0 && downloadedSize < targetSize) {
            reject(
              new Error(`Incomplete update download: got ${downloadedSize} of ${targetSize} bytes`)
            )
            return
          }

          if (targetSize > 0 && downloadedSize > targetSize) {
            removePartialAndReject(
              new Error(`Unexpected update file size: got ${downloadedSize}, expected ${targetSize}`)
            )
            return
          }

          if (expectedSha256) {
            const actualSha256 = await computeFileSha256(partialPath)
            if (actualSha256 !== expectedSha256.toLowerCase()) {
              removePartialAndReject(
                new Error(`SHA-256 mismatch: expected ${expectedSha256}, got ${actualSha256}`)
              )
              return
            }
          }

          await ofs.promises.rename(partialPath, archivePath)
          logger.info(`Downloaded and verified update archive: ${archivePath}`)
          resolve(archivePath)
        })().catch((finalizeError) => {
          reject(finalizeError instanceof Error ? finalizeError : new Error(formatError(finalizeError)))
        })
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
