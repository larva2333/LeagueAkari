import icon from '@resources/LA_ICON.ico?asset'
import { BrowserWindow, app } from 'electron'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  LOCAL_UPDATE_CLEANUP_DIR_ARG,
  LOCAL_UPDATE_CLEANUP_PID_ARG,
  type LocalUpdateHelperOptions,
  parseLocalUpdateCleanupArgs,
  parseLocalUpdateHelperArgs
} from './local-update-executor'

const UPDATE_LOG_FILE = path.join(os.tmpdir(), 'akari-apply-local-update.log')

function appendLog(line: string) {
  try {
    fs.appendFileSync(UPDATE_LOG_FILE, `[${new Date().toISOString()}] ${line}\r\n`, 'utf8')
  } catch {
    // Logging must never block update handoff.
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code === 'EPERM'
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForPidExit(pid: number, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) {
      return true
    }
    await delay(200)
  }
  return !isProcessAlive(pid)
}

function createHelperWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 300,
    height: 92,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#1b1d24',
    title: 'League Akari - 更新中',
    icon,
    webPreferences: {
      sandbox: true,
      contextIsolation: true
    }
  })

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: #1b1d24; color: #f3f4f6;
    font-family: "Microsoft YaHei UI", "Segoe UI", sans-serif;
    display: flex; align-items: center; justify-content: center;
    -webkit-app-region: drag; user-select: none; overflow: hidden;
    border: 1px solid rgba(255, 212, 59, 0.35); box-sizing: border-box;
  }
  .row { display: flex; align-items: center; gap: 12px; }
  .spinner {
    width: 20px; height: 20px; border-radius: 50%;
    border: 2.5px solid rgba(255, 212, 59, 0.2);
    border-top-color: #ffd43b;
    animation: spin 0.8s linear infinite;
  }
  .title { font-size: 13px; font-weight: 600; color: #ffe873; }
  .sub { font-size: 11px; color: rgba(243, 244, 246, 0.68); margin-top: 2px; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
</head>
<body>
  <div class="row">
    <div class="spinner"></div>
    <div>
      <div class="title">League Akari 正在更新</div>
      <div class="sub">正在替换文件并自动重启...</div>
    </div>
  </div>
</body>
</html>`

  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {})
  win.once('ready-to-show', () => win.show())
  return win
}

async function runHelper(options: LocalUpdateHelperOptions) {
  await app.whenReady()
  const win = createHelperWindow()

  appendLog(`Helper started for parent PID ${options.parentPid}`)

  const exited = await waitForPidExit(options.parentPid, 20000)
  appendLog(`Parent exit wait finished (exited=${exited})`)
  await delay(400)

  try {
    const result = spawnSync(
      'robocopy',
      [
        options.sourceDir,
        options.targetDir,
        '/MIR',
        '/IS',
        '/IT',
        '/XD',
        'logs',
        '/R:8',
        '/W:250',
        '/NFL',
        '/NDL',
        '/NJH',
        '/NJS',
        '/NC',
        '/NS'
      ],
      {
        windowsHide: true,
        encoding: 'utf8'
      }
    )

    const code = result.status ?? -1
    appendLog(`Robocopy exit code: ${code}`)
    if (code >= 0 && code < 8 && fs.existsSync(options.markerFile)) {
      fs.rmSync(options.markerFile, { force: true })
      appendLog('Removed .ready marker')
    }
  } catch (error) {
    appendLog(`Robocopy failed: ${String(error)}`)
  }

  try {
    if (fs.existsSync(options.targetExe)) {
      appendLog(`Launching ${options.targetExe}`)
      const child = spawn(
        options.targetExe,
        [
          `${LOCAL_UPDATE_CLEANUP_DIR_ARG}${options.sourceRootDir}`,
          `${LOCAL_UPDATE_CLEANUP_PID_ARG}${process.pid}`
        ],
        {
          cwd: options.targetDir,
          detached: true,
          stdio: 'ignore'
        }
      )
      child.unref()
    } else {
      appendLog(`Target exe missing: ${options.targetExe}`)
    }
  } catch (error) {
    appendLog(`Launch failed: ${String(error)}`)
  }

  if (!win.isDestroyed()) {
    win.destroy()
  }
  app.exit(0)
}

export function maybeHandleLocalUpdateHelper(argv: string[] = process.argv): boolean {
  const options = parseLocalUpdateHelperArgs(argv)
  if (!options) {
    return false
  }

  void runHelper(options)
  return true
}

export function scheduleLocalUpdateCleanup(argv: string[] = process.argv): void {
  const cleanup = parseLocalUpdateCleanupArgs(argv)
  if (!cleanup) {
    return
  }

  void (async () => {
    if (cleanup.waitPid) {
      await waitForPidExit(cleanup.waitPid, 15000)
    }
    await delay(300)

    for (let attempt = 1; attempt <= 12; attempt++) {
      if (!fs.existsSync(cleanup.cleanupDir)) {
        appendLog(`Cleanup completed (already gone) on attempt ${attempt}`)
        return
      }
      try {
        fs.rmSync(cleanup.cleanupDir, { recursive: true, force: true })
        appendLog(`Cleaned ${cleanup.cleanupDir} on attempt ${attempt}`)
        return
      } catch (error) {
        if (attempt === 12) {
          appendLog(`Failed to clean ${cleanup.cleanupDir}: ${String(error)}`)
        }
        await delay(350)
      }
    }
  })()
}
