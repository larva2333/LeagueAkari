import { app } from 'electron'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import type { AppCommonMainContext } from './context'

export const LOCAL_DIST_READY_MARKER = '.ready'
export const LOCAL_UPDATE_HELPER_FLAG = '--apply-local-update-helper'
export const LOCAL_UPDATE_CLEANUP_DIR_ARG = '--cleanup-local-update-dir='
export const LOCAL_UPDATE_CLEANUP_PID_ARG = '--cleanup-wait-pid='

export interface LocalDistPaths {
  targetDir: string
  targetExe: string
  sourceRootDir: string
  sourceDir: string
  sourceExe: string
  markerFile: string
}

export interface LocalUpdateHelperOptions {
  parentPid: number
  sourceDir: string
  sourceRootDir: string
  targetDir: string
  targetExe: string
  markerFile: string
}

export function shouldUseLocalDistUpdate(
  platform: NodeJS.Platform = process.platform,
  isPackaged: boolean = app.isPackaged
) {
  return platform === 'win32' && isPackaged
}

export function resolveLocalDistPaths(execPath: string = process.execPath): LocalDistPaths | null {
  const targetDir = path.dirname(execPath)
  const distDir = path.dirname(targetDir)

  if (path.basename(targetDir) !== 'win-unpacked' || path.basename(distDir) !== 'dist') {
    return null
  }

  const repoRoot = path.dirname(distDir)
  const sourceRootDir = path.join(repoRoot, 'dist-latest')
  const sourceDir = path.join(sourceRootDir, 'win-unpacked')
  const executableName = path.basename(execPath)

  return {
    targetDir,
    targetExe: execPath,
    sourceRootDir,
    sourceDir,
    sourceExe: path.join(sourceDir, executableName),
    markerFile: path.join(sourceRootDir, LOCAL_DIST_READY_MARKER)
  }
}

export function buildLocalUpdateHelperArgs(paths: LocalDistPaths, parentPid: number): string[] {
  return [
    LOCAL_UPDATE_HELPER_FLAG,
    `--parent-pid=${parentPid}`,
    `--source-dir=${paths.sourceDir}`,
    `--source-root=${paths.sourceRootDir}`,
    `--target-dir=${paths.targetDir}`,
    `--target-exe=${paths.targetExe}`,
    `--marker-file=${paths.markerFile}`
  ]
}

export function parseLocalUpdateHelperArgs(argv: string[]): LocalUpdateHelperOptions | null {
  if (!argv.includes(LOCAL_UPDATE_HELPER_FLAG)) {
    return null
  }

  const readArg = (prefix: string) => {
    const match = argv.find((item) => item.startsWith(prefix))
    return match ? match.slice(prefix.length) : ''
  }

  const parentPid = Number.parseInt(readArg('--parent-pid='), 10)
  const sourceDir = readArg('--source-dir=')
  const sourceRootDir = readArg('--source-root=')
  const targetDir = readArg('--target-dir=')
  const targetExe = readArg('--target-exe=')
  const markerFile = readArg('--marker-file=')

  if (
    !Number.isFinite(parentPid) ||
    parentPid <= 0 ||
    !sourceDir ||
    !sourceRootDir ||
    !targetDir ||
    !targetExe ||
    !markerFile
  ) {
    return null
  }

  return {
    parentPid,
    sourceDir,
    sourceRootDir,
    targetDir,
    targetExe,
    markerFile
  }
}

export function parseLocalUpdateCleanupArgs(argv: string[]): {
  cleanupDir: string
  waitPid: number | null
} | null {
  const dirArg = argv.find((item) => item.startsWith(LOCAL_UPDATE_CLEANUP_DIR_ARG))
  if (!dirArg) {
    return null
  }

  const cleanupDir = dirArg.slice(LOCAL_UPDATE_CLEANUP_DIR_ARG.length)
  if (!cleanupDir || path.basename(cleanupDir) !== 'dist-latest') {
    return null
  }

  const pidArg = argv.find((item) => item.startsWith(LOCAL_UPDATE_CLEANUP_PID_ARG))
  const parsedPid = pidArg
    ? Number.parseInt(pidArg.slice(LOCAL_UPDATE_CLEANUP_PID_ARG.length), 10)
    : NaN

  return {
    cleanupDir,
    waitPid: Number.isFinite(parsedPid) && parsedPid > 0 ? parsedPid : null
  }
}

export class LocalUpdateExecutor {
  private _applying = false

  constructor(private readonly _context: AppCommonMainContext) {}

  getPaths(): LocalDistPaths | null {
    if (!shouldUseLocalDistUpdate()) {
      return null
    }

    return resolveLocalDistPaths()
  }

  hasPendingUpdate(): boolean {
    const paths = this.getPaths()
    if (!paths) {
      return false
    }

    return fs.existsSync(paths.markerFile) && fs.existsSync(paths.sourceExe)
  }

  applyAndRestart(): boolean {
    if (this._applying) {
      return true
    }

    const paths = this.getPaths()
    if (!paths || !this.hasPendingUpdate()) {
      return false
    }

    this._applying = true

    try {
      const args = buildLocalUpdateHelperArgs(paths, process.pid)

      this._context.logger.info('Launching Akari local update helper and restarting', {
        sourceExe: paths.sourceExe,
        targetDir: paths.targetDir,
        parentPid: process.pid
      })

      const child = spawn(paths.sourceExe, args, {
        cwd: paths.sourceDir,
        detached: true,
        stdio: 'ignore'
      })
      child.unref()

      setTimeout(() => {
        this._context.shared.global.quit()
      }, 250)

      return true
    } catch (error) {
      this._applying = false
      this._context.logger.warn('Failed to launch local update helper', error)
      return false
    }
  }
}
