import dayjs from 'dayjs'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { DataSource } from 'typeorm'

import type { StorageMainContext } from './context'

export const DATABASE_BACKUP_DIR_NAME = 'backups'
export const DATABASE_BACKUP_MAX_COUNT = 10
export const DATABASE_BACKUP_DEBOUNCE_MS = 500

const DATABASE_BACKUP_FILE_PREFIX = 'LeagueAkari_'
const DATABASE_BACKUP_FILE_PATTERN = /^LeagueAkari_(\d{17})(?:-(\d+))?\.db$/

interface ParsedBackupFile {
  filename: string
  timestamp: string
  sequence: number
}

export interface StorageDatabaseBackupOptions {
  maxCount?: number
  debounceMs?: number
  now?: () => Date
}

function parseBackupFilename(filename: string): ParsedBackupFile | null {
  const match = DATABASE_BACKUP_FILE_PATTERN.exec(filename)
  if (!match) {
    return null
  }

  return {
    filename,
    timestamp: match[1],
    sequence: match[2] ? Number.parseInt(match[2], 10) : 0
  }
}

function compareParsedBackupFiles(a: ParsedBackupFile, b: ParsedBackupFile) {
  if (a.timestamp !== b.timestamp) {
    return a.timestamp.localeCompare(b.timestamp)
  }

  return a.sequence - b.sequence
}

function escapeSqliteStringLiteral(value: string) {
  return value.replaceAll("'", "''")
}

export function resolveNextBackupPath(backupDir: string, timestamp: string) {
  const basePath = join(backupDir, `${DATABASE_BACKUP_FILE_PREFIX}${timestamp}.db`)
  if (!existsSync(basePath)) {
    return basePath
  }

  let sequence = 1
  while (true) {
    const candidatePath = join(
      backupDir,
      `${DATABASE_BACKUP_FILE_PREFIX}${timestamp}-${sequence}.db`
    )
    if (!existsSync(candidatePath)) {
      return candidatePath
    }
    sequence++
  }
}

export function pruneDatabaseBackups(backupDir: string, maxCount = DATABASE_BACKUP_MAX_COUNT) {
  if (!existsSync(backupDir)) {
    return []
  }

  const parsedFiles = readdirSync(backupDir)
    .map((filename) => parseBackupFilename(filename))
    .filter((entry): entry is ParsedBackupFile => entry !== null)
    .toSorted(compareParsedBackupFiles)

  const deleteCount = parsedFiles.length - Math.max(0, maxCount)
  if (deleteCount <= 0) {
    return []
  }

  const deletedPaths: string[] = []
  for (const entry of parsedFiles.slice(0, deleteCount)) {
    const filePath = join(backupDir, entry.filename)
    rmSync(filePath, { force: true })
    deletedPaths.push(filePath)
  }

  return deletedPaths
}

function resolveDatabaseFilePath(dataSource: DataSource) {
  const dbPath = dataSource.options.database
  if (typeof dbPath !== 'string' || !dbPath || dbPath === ':memory:') {
    return null
  }

  return dbPath
}

export class StorageDatabaseBackupController {
  private readonly _maxCount: number
  private readonly _debounceMs: number
  private readonly _now: () => Date

  private _timer: ReturnType<typeof setTimeout> | null = null
  private _pendingReason: string | null = null
  private _activeBackup: Promise<string | null> | null = null
  private _disposed = false

  constructor(
    private readonly _context: StorageMainContext,
    options: StorageDatabaseBackupOptions = {}
  ) {
    this._maxCount = options.maxCount ?? DATABASE_BACKUP_MAX_COUNT
    this._debounceMs = options.debounceMs ?? DATABASE_BACKUP_DEBOUNCE_MS
    this._now = options.now ?? (() => new Date())
  }

  schedule(dataSource: DataSource, reason = 'settings-change') {
    if (this._disposed) {
      return
    }

    this._pendingReason = reason
    this._clearTimer()

    this._timer = setTimeout(() => {
      this._timer = null
      const pendingReason = this._pendingReason ?? reason
      this._pendingReason = null
      void this._enqueueBackup(dataSource, pendingReason)
    }, this._debounceMs)
  }

  async backupNow(dataSource: DataSource, reason = 'manual') {
    if (this._disposed) {
      return null
    }

    this._clearTimer()
    this._pendingReason = null

    return this._enqueueBackup(dataSource, reason)
  }

  async flush(dataSource: DataSource) {
    this._disposed = true
    this._clearTimer()

    if (this._activeBackup) {
      await this._activeBackup
    }

    if (this._pendingReason !== null) {
      const pendingReason = this._pendingReason
      this._pendingReason = null
      await this._enqueueBackup(dataSource, pendingReason)
    }
  }

  private _clearTimer() {
    if (this._timer) {
      clearTimeout(this._timer)
      this._timer = null
    }
  }

  private _enqueueBackup(dataSource: DataSource, reason: string): Promise<string | null> {
    const previousBackup = this._activeBackup ?? Promise.resolve(null)
    const nextBackup = previousBackup
      .catch(() => null)
      .then(() => this._performBackup(dataSource, reason))

    this._activeBackup = nextBackup
    void nextBackup.finally(() => {
      if (this._activeBackup === nextBackup) {
        this._activeBackup = null
      }
    })

    return nextBackup
  }

  private async _performBackup(dataSource: DataSource, reason: string): Promise<string | null> {
    const dbPath = resolveDatabaseFilePath(dataSource)
    if (!dbPath || !dataSource.isInitialized || !existsSync(dbPath)) {
      return null
    }

    const backupDir = join(dirname(dbPath), DATABASE_BACKUP_DIR_NAME)
    let tempPath: string | null = null

    try {
      mkdirSync(backupDir, { recursive: true })

      const timestamp = dayjs(this._now()).format('YYYYMMDDHHmmssSSS')
      const targetPath = resolveNextBackupPath(backupDir, timestamp)
      tempPath = `${targetPath}.tmp`

      rmSync(tempPath, { force: true })
      await dataSource.query(`VACUUM INTO '${escapeSqliteStringLiteral(tempPath)}'`)
      renameSync(tempPath, targetPath)
      tempPath = null

      const deletedPaths = pruneDatabaseBackups(backupDir, this._maxCount)
      this._context.logger.info(
        `Backed up database (${reason}) to ${targetPath}` +
          (deletedPaths.length ? `, removed ${deletedPaths.length} old backup(s)` : '')
      )

      return targetPath
    } catch (error) {
      if (tempPath) {
        try {
          rmSync(tempPath, { force: true })
        } catch {
          // Ignore cleanup errors after backup failure
        }
      }

      this._context.logger.warn(`Failed to back up database (${reason})`, error)
      return null
    }
  }
}
