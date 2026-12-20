import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  buildLocalUpdateHelperArgs,
  parseLocalUpdateCleanupArgs,
  parseLocalUpdateHelperArgs,
  resolveLocalDistPaths,
  shouldUseLocalDistUpdate
} from './local-update-executor'

describe('local dist-latest update handoff', () => {
  it('enables only for packaged Windows builds', () => {
    expect(shouldUseLocalDistUpdate('win32', true)).toBe(true)
    expect(shouldUseLocalDistUpdate('win32', false)).toBe(false)
    expect(shouldUseLocalDistUpdate('darwin', true)).toBe(false)
  })

  it('resolves dist-latest paths only when running from dist/win-unpacked', () => {
    const valid = path.join('C:', 'Repo', 'dist', 'win-unpacked', 'LeagueAkari.exe')
    expect(resolveLocalDistPaths(valid)).toEqual({
      targetDir: path.join('C:', 'Repo', 'dist', 'win-unpacked'),
      targetExe: valid,
      sourceRootDir: path.join('C:', 'Repo', 'dist-latest'),
      sourceDir: path.join('C:', 'Repo', 'dist-latest', 'win-unpacked'),
      sourceExe: path.join('C:', 'Repo', 'dist-latest', 'win-unpacked', 'LeagueAkari.exe'),
      markerFile: path.join('C:', 'Repo', 'dist-latest', '.ready')
    })

    const unrelated = path.join('C:', 'Program Files', 'League Akari', 'LeagueAkari.exe')
    expect(resolveLocalDistPaths(unrelated)).toBeNull()
  })

  it('round-trips helper arguments for the Akari updater process', () => {
    const paths = resolveLocalDistPaths(
      path.join('C:', 'Repo', 'dist', 'win-unpacked', 'LeagueAkari.exe')
    )!
    const args = buildLocalUpdateHelperArgs(paths, 4321)

    expect(parseLocalUpdateHelperArgs(args)).toEqual({
      parentPid: 4321,
      sourceDir: paths.sourceDir,
      sourceRootDir: paths.sourceRootDir,
      targetDir: paths.targetDir,
      targetExe: paths.targetExe,
      markerFile: paths.markerFile
    })
    expect(parseLocalUpdateHelperArgs(['--other-flag'])).toBeNull()
  })

  it('parses cleanup arguments and rejects directories other than dist-latest', () => {
    const validDir = path.join('C:', 'Repo', 'dist-latest')
    expect(
      parseLocalUpdateCleanupArgs([
        `--cleanup-local-update-dir=${validDir}`,
        '--cleanup-wait-pid=9876'
      ])
    ).toEqual({
      cleanupDir: validDir,
      waitPid: 9876
    })

    expect(
      parseLocalUpdateCleanupArgs([`--cleanup-local-update-dir=${path.join('C:', 'Repo', 'dist')}`])
    ).toBeNull()
  })
})
