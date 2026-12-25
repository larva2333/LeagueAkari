import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataSource } from 'typeorm'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { StorageMainContext } from './context'
import {
  DATABASE_BACKUP_DIR_NAME,
  DATABASE_BACKUP_MAX_COUNT,
  StorageDatabaseBackupController,
  pruneDatabaseBackups
} from './database-backup-controller'
import { Setting } from './entities/Settings'
import { StorageState } from './state'

function createMockContext(): StorageMainContext {
  const logger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  } as unknown as StorageMainContext['logger']

  return {
    namespace: 'storage-main',
    logger,
    mobxUtils: {} as StorageMainContext['mobxUtils'],
    state: new StorageState()
  }
}

describe('StorageDatabaseBackupController', () => {
  const tempDirs: string[] = []
  const openDataSources: DataSource[] = []

  const createTempDbDir = (suffix = '') => {
    const dir = mkdtempSync(join(tmpdir(), `akari-db-backup-${suffix}`))
    tempDirs.push(dir)
    return dir
  }

  afterEach(async () => {
    while (openDataSources.length) {
      const ds = openDataSources.pop()!
      if (ds.isInitialized) {
        await ds.destroy()
      }
    }

    while (tempDirs.length) {
      const dir = tempDirs.pop()!
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('creates a valid standalone SQLite backup and rotates to the latest 10 backups', async () => {
    const tempDir = createTempDbDir('rotate ')
    const dbDir = join(tempDir, "it's a dir")
    mkdirSync(dbDir, { recursive: true })
    const dbPath = join(dbDir, 'LeagueAkari.db')
    const dataSource = new DataSource({
      type: 'better-sqlite3',
      database: dbPath,
      synchronize: true,
      entities: [Setting]
    })
    openDataSources.push(dataSource)
    await dataSource.initialize()

    const context = createMockContext()
    let tick = Date.UTC(2026, 11, 25, 10, 0, 0, 0)
    const controller = new StorageDatabaseBackupController(context, {
      now: () => new Date(tick)
    })

    const backupDir = join(dbDir, DATABASE_BACKUP_DIR_NAME)
    const unrelatedPath = join(backupDir, '20261225000000000_bk.db')
    const createdPaths: string[] = []

    for (let i = 1; i <= DATABASE_BACKUP_MAX_COUNT + 2; i++) {
      tick += 1000
      await dataSource.manager.save(Setting.create('app-common-main/theme', `theme-${i}`))
      const backupPath = await controller.backupNow(dataSource, `save-${i}`)
      expect(backupPath).not.toBeNull()
      createdPaths.push(backupPath!)

      if (i === 1) {
        writeFileSync(unrelatedPath, 'keep-me')
      }
    }

    const remainingFiles = readdirSync(backupDir).toSorted()
    const backupFiles = remainingFiles.filter((name) => name.startsWith('LeagueAkari_'))
    expect(backupFiles).toHaveLength(DATABASE_BACKUP_MAX_COUNT)
    expect(existsSync(createdPaths[0])).toBe(false)
    expect(existsSync(createdPaths[1])).toBe(false)
    expect(readFileSync(unrelatedPath, 'utf8')).toBe('keep-me')

    const latestBackupPath = createdPaths.at(-1)!
    const verifyDataSource = new DataSource({
      type: 'better-sqlite3',
      database: latestBackupPath,
      synchronize: false,
      entities: [Setting]
    })
    openDataSources.push(verifyDataSource)
    await verifyDataSource.initialize()

    const saved = await verifyDataSource.manager.findOneBy(Setting, {
      key: 'app-common-main/theme'
    })
    expect(saved?.value).toBe(`theme-${DATABASE_BACKUP_MAX_COUNT + 2}`)
  })

  it('handles same-millisecond collisions and prunes numerically by sequence', () => {
    const tempDir = createTempDbDir('seq-')
    const backupFiles = [
      'LeagueAkari_20261225120000000.db',
      ...Array.from({ length: 11 }, (_, index) => `LeagueAkari_20261225120000000-${index + 1}.db`)
    ]

    for (const filename of backupFiles) {
      writeFileSync(join(tempDir, filename), filename)
    }

    const deleted = pruneDatabaseBackups(tempDir, 10)
    expect(deleted).toHaveLength(2)
    expect(existsSync(join(tempDir, 'LeagueAkari_20261225120000000.db'))).toBe(false)
    expect(existsSync(join(tempDir, 'LeagueAkari_20261225120000000-1.db'))).toBe(false)
    expect(existsSync(join(tempDir, 'LeagueAkari_20261225120000000-2.db'))).toBe(true)
    expect(existsSync(join(tempDir, 'LeagueAkari_20261225120000000-11.db'))).toBe(true)
  })

  it('coalesces scheduled backups and flushes pending backup before dispose', async () => {
    const tempDir = createTempDbDir('debounce-')
    const dbPath = join(tempDir, 'LeagueAkari.db')
    const dataSource = new DataSource({
      type: 'better-sqlite3',
      database: dbPath,
      synchronize: true,
      entities: [Setting]
    })
    openDataSources.push(dataSource)
    await dataSource.initialize()

    const context = createMockContext()
    const controller = new StorageDatabaseBackupController(context, {
      debounceMs: 60_000
    })

    await dataSource.manager.save(Setting.create('a/b', 1))
    controller.schedule(dataSource, 'save:a/b-1')
    await dataSource.manager.save(Setting.create('a/b', 2))
    controller.schedule(dataSource, 'save:a/b-2')

    const backupDir = join(tempDir, DATABASE_BACKUP_DIR_NAME)
    expect(existsSync(backupDir)).toBe(false)

    await controller.flush(dataSource)

    const files = readdirSync(backupDir)
    expect(files).toHaveLength(1)

    // Subsequent schedules after dispose are ignored
    controller.schedule(dataSource, 'after-dispose')
    expect(readdirSync(backupDir)).toHaveLength(1)
  })

  it('cleans up temp files and preserves existing backups when backup fails', async () => {
    const tempDir = createTempDbDir('fail-')
    const dbPath = join(tempDir, 'LeagueAkari.db')
    const backupDir = join(tempDir, DATABASE_BACKUP_DIR_NAME)
    writeFileSync(dbPath, 'fake')

    const context = createMockContext()
    const controller = new StorageDatabaseBackupController(context, {
      now: () => new Date(Date.UTC(2026, 11, 25, 10, 0, 0, 0))
    })

    const failingDataSource = {
      options: { database: dbPath },
      isInitialized: true,
      query: vi.fn(async (sql: string) => {
        const match = /VACUUM INTO '([^']+)'/.exec(sql)
        if (match) {
          writeFileSync(match[1], 'partial')
        }
        throw new Error('disk full')
      })
    } as unknown as DataSource

    const result = await controller.backupNow(failingDataSource, 'test-fail')
    expect(result).toBeNull()
    expect(context.logger.warn).toHaveBeenCalledOnce()
    expect(readdirSync(backupDir)).toEqual([])
  })
})
