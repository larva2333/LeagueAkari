import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import EventEmitter from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type { AkariLogger } from '../logger-factory'
import { shouldRunVoiceAssistant } from './platform'
import { buildVoiceAssistantBridgeScript } from './win32-bridge-script'

export interface BridgePttEvent {
  event: 'ptt'
  down: boolean
  dropped: boolean
  inGameContext: boolean
  fgHwnd: string
  gameHwnd: string
  matchAlive: boolean
  clipSeq: number
}

export interface BridgeMatchStatusEvent {
  event: 'matchStatus'
  alive: boolean
  gameHwnd: string
}

export interface BridgeReadyEvent {
  event: 'ready'
  isAdmin: boolean
}

export type BridgeEventMap = {
  ready: [event: BridgeReadyEvent]
  ptt: [event: BridgePttEvent]
  toggleAllChat: []
  togglePanel: []
  matchStatus: [event: BridgeMatchStatusEvent]
  exit: [code: number | null]
}

interface PendingRequest {
  resolve: (value: Record<string, unknown>) => void
  reject: (reason: Error) => void
  timer: NodeJS.Timeout
}

const REQUEST_TIMEOUT_MS = 5000
const READY_TIMEOUT_MS = 15_000
const HEARTBEAT_INTERVAL_MS = 15_000
const HEARTBEAT_TIMEOUT_MS = 3000
const STABLE_RESET_MS = 30_000
const QUICK_RESTART_DELAY_MS = 250
const MAX_CONSECUTIVE_TIMEOUTS = 2
const RESTART_BACKOFF_STEPS_MS = [1500, 3000, 8000, 15_000]
const RESTART_WINDOW_MS = 120_000
const MAX_AUTO_RESTARTS_IN_WINDOW = 5
const COOLDOWN_RESTART_DELAY_MS = 30_000

export class VoiceAssistantBridgeController extends EventEmitter<BridgeEventMap> {
  private _child: ChildProcessWithoutNullStreams | null = null
  private _scriptPath: string | null = null
  private _stdoutBuffer = ''
  private _nextId = 1
  private _pending = new Map<number, PendingRequest>()
  private _restartTimer: NodeJS.Timeout | null = null
  private _readyTimer: NodeJS.Timeout | null = null
  private _heartbeatTimer: NodeJS.Timeout | null = null
  private _stableResetTimer: NodeJS.Timeout | null = null
  private _consecutiveTimeouts = 0
  private _backoffIndex = 0
  private _autoRestartTimestamps: number[] = []
  private _isReady = false
  private _restarting = false
  private _disposed = false
  private _shouldRun = false

  constructor(private readonly _logger: AkariLogger) {
    super()
  }

  get isRunning(): boolean {
    return this._child !== null && !this._child.killed
  }

  get isReady(): boolean {
    return this.isRunning && this._isReady
  }

  start() {
    this._shouldRun = true
    this._disposed = false
    this._backoffIndex = 0
    this._spawnHelper()
  }

  stop() {
    this._shouldRun = false
    this._isReady = false
    this._clearRestartTimer()
    this._clearReadyTimer()
    this._clearHeartbeatTimer()
    this._clearStableResetTimer()
    this._consecutiveTimeouts = 0
    this._terminateCurrentChild(true)
  }

  restart(reason = 'manual') {
    if (this._disposed || this._restarting || !shouldRunVoiceAssistant()) {
      return
    }

    const isManual = reason.startsWith('manual')
    const delayMs = isManual ? QUICK_RESTART_DELAY_MS : this._computeAutoRestartDelay()

    this._logger.warn('Restarting voice assistant Win32 bridge', { reason, delayMs })
    this._restarting = true
    this._shouldRun = true
    this._isReady = false
    this._clearRestartTimer()
    this._clearReadyTimer()
    this._clearHeartbeatTimer()
    this._clearStableResetTimer()
    this._consecutiveTimeouts = 0
    this._terminateCurrentChild(true)

    this._restartTimer = setTimeout(() => {
      this._restartTimer = null
      this._restarting = false
      if (!this._disposed && this._shouldRun) {
        this._spawnHelper()
      }
    }, delayMs)
  }

  private _computeAutoRestartDelay(): number {
    const now = Date.now()
    this._autoRestartTimestamps = this._autoRestartTimestamps.filter(
      (ts) => now - ts < RESTART_WINDOW_MS
    )

    if (this._autoRestartTimestamps.length >= MAX_AUTO_RESTARTS_IN_WINDOW) {
      return COOLDOWN_RESTART_DELAY_MS
    }

    this._autoRestartTimestamps.push(now)
    const step =
      RESTART_BACKOFF_STEPS_MS[Math.min(this._backoffIndex, RESTART_BACKOFF_STEPS_MS.length - 1)]
    this._backoffIndex += 1
    return step
  }

  private _terminateCurrentChild(forceKillTree: boolean) {
    const child = this._child
    const scriptPath = this._scriptPath
    this._child = null
    this._scriptPath = null
    this._stdoutBuffer = ''
    this._rejectAllPending('Voice assistant bridge stopped')

    if (child && !child.killed) {
      const pid = child.pid
      try {
        if (child.stdin.writable) {
          child.stdin.write(`${JSON.stringify({ cmd: 'shutdown' })}\n`)
        }
      } catch {
        // Ignore write failures during shutdown.
      }

      setTimeout(() => {
        if (!child.killed) {
          try {
            child.kill()
          } catch {
            // Ignore kill failures on already-exited processes.
          }
        }

        if (forceKillTree && pid && process.platform === 'win32') {
          try {
            const killer = spawn('taskkill', ['/F', '/T', '/PID', String(pid)], {
              windowsHide: true,
              stdio: 'ignore'
            })
            killer.on('error', () => {})
            killer.unref()
          } catch {
            // Ignore taskkill launch failures.
          }
        }

        this._removeScriptFile(scriptPath)
      }, 150)
      return
    }

    this._removeScriptFile(scriptPath)
  }

  dispose() {
    this._disposed = true
    this.stop()
  }

  async sendCommand<T extends Record<string, unknown> = Record<string, unknown>>(
    cmd: string,
    payload: Record<string, unknown> = {},
    timeoutMs = REQUEST_TIMEOUT_MS
  ): Promise<T> {
    const child = this._child
    if (!child || !child.stdin.writable) {
      throw new Error('Voice assistant bridge is not running')
    }

    const id = this._nextId++
    const line = `${JSON.stringify({ id, cmd, ...payload })}\n`

    return await new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id)
        this._consecutiveTimeouts += 1
        const error = new Error(`Voice assistant bridge command timed out: ${cmd}`)
        reject(error)

        if (this._child === child && this._consecutiveTimeouts >= MAX_CONSECUTIVE_TIMEOUTS) {
          this.restart(`command-timeout:${cmd}`)
        }
      }, timeoutMs)

      this._pending.set(id, {
        resolve: (value) => {
          this._consecutiveTimeouts = 0
          resolve(value as T)
        },
        reject,
        timer
      })

      child.stdin.write(line, 'utf8', (error) => {
        if (error) {
          clearTimeout(timer)
          this._pending.delete(id)
          reject(error)
        }
      })
    })
  }

  private _spawnHelper() {
    if (this._disposed || !this._shouldRun || this._child || !shouldRunVoiceAssistant()) {
      return
    }

    this._clearRestartTimer()
    this._clearReadyTimer()
    this._clearHeartbeatTimer()
    this._clearStableResetTimer()
    this._isReady = false
    const previousScript = this._scriptPath
    this._scriptPath = null
    this._removeScriptFile(previousScript)

    const scriptPath = path.join(os.tmpdir(), `akari-voice-bridge-${process.pid}-${Date.now()}.ps1`)

    try {
      fs.writeFileSync(scriptPath, buildVoiceAssistantBridgeScript(), 'utf8')
      this._scriptPath = scriptPath
    } catch (error) {
      this._logger.warn('Failed to write voice assistant bridge script', error)
      return
    }

    try {
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe']
        }
      )

      this._child = child
      this._stdoutBuffer = ''
      this._startReadyWatchdog(child)

      child.stdout.on('data', (chunk: Buffer) => {
        this._handleStdoutChunk(chunk)
      })

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8').trim()
        if (text) {
          this._logger.warn('Voice assistant bridge stderr', text)
        }
      })

      child.on('error', (error) => {
        this._logger.warn('Failed to spawn voice assistant bridge', error)
      })

      child.on('exit', (code) => {
        const isCurrentChild = this._child === child
        if (isCurrentChild) {
          this._child = null
          this._isReady = false
          this._clearReadyTimer()
          this._clearHeartbeatTimer()
          this._clearStableResetTimer()
          this._rejectAllPending(`Voice assistant bridge exited (${code})`)
        }

        if (this._scriptPath === scriptPath) {
          this._scriptPath = null
        }
        this._removeScriptFile(scriptPath)

        if (!isCurrentChild) {
          return
        }

        this.emit('exit', code)

        if (!this._disposed && this._shouldRun && !this._restarting) {
          const delayMs = this._computeAutoRestartDelay()
          this._logger.warn('Voice assistant bridge exited unexpectedly, restarting', {
            code,
            delayMs
          })
          this._restartTimer = setTimeout(() => {
            this._restartTimer = null
            if (!this._disposed && this._shouldRun) {
              this._spawnHelper()
            }
          }, delayMs)
        }
      })
    } catch (error) {
      this._logger.warn('Failed to start voice assistant bridge', error)
      if (this._scriptPath === scriptPath) {
        this._scriptPath = null
      }
      this._removeScriptFile(scriptPath)
    }
  }

  private _handleStdoutChunk(chunk: Buffer) {
    this._stdoutBuffer += chunk.toString('utf8')
    const lines = this._stdoutBuffer.split(/\r?\n/)
    this._stdoutBuffer = lines.pop() ?? ''

    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line) {
        continue
      }

      let message: Record<string, unknown>
      try {
        message = JSON.parse(line) as Record<string, unknown>
      } catch {
        this._logger.warn('Voice assistant bridge emitted non-JSON line', line)
        continue
      }

      if (typeof message.id === 'number') {
        const pending = this._pending.get(message.id)
        if (pending) {
          clearTimeout(pending.timer)
          this._pending.delete(message.id)
          pending.resolve(message)
        }
        continue
      }

      const event = message.event
      if (event === 'ready') {
        this._isReady = true
        this._clearReadyTimer()
        this._startHeartbeat()
        this._startStableResetTimer()
        this.emit('ready', message as unknown as BridgeReadyEvent)
      } else if (event === 'ptt') {
        this.emit('ptt', message as unknown as BridgePttEvent)
      } else if (event === 'toggleAllChat') {
        this.emit('toggleAllChat')
      } else if (event === 'togglePanel') {
        this.emit('togglePanel')
      } else if (event === 'matchStatus') {
        this.emit('matchStatus', message as unknown as BridgeMatchStatusEvent)
      }
    }
  }

  private _rejectAllPending(reason: string) {
    for (const [, pending] of this._pending) {
      clearTimeout(pending.timer)
      pending.reject(new Error(reason))
    }
    this._pending.clear()
  }

  private _clearRestartTimer() {
    if (this._restartTimer) {
      clearTimeout(this._restartTimer)
      this._restartTimer = null
    }
  }

  private _startReadyWatchdog(targetChild: ChildProcessWithoutNullStreams) {
    this._clearReadyTimer()
    this._readyTimer = setTimeout(() => {
      this._readyTimer = null
      if (
        this._disposed ||
        !this._shouldRun ||
        this._restarting ||
        this._child !== targetChild ||
        this._isReady
      ) {
        return
      }

      this.restart('ready-timeout')
    }, READY_TIMEOUT_MS)
  }

  private _startStableResetTimer() {
    this._clearStableResetTimer()
    this._stableResetTimer = setTimeout(() => {
      this._stableResetTimer = null
      if (this._isReady) {
        this._backoffIndex = 0
      }
    }, STABLE_RESET_MS)
  }

  private _startHeartbeat() {
    this._clearHeartbeatTimer()
    this._heartbeatTimer = setInterval(() => {
      if (this._disposed || !this._shouldRun || !this.isRunning) {
        return
      }

      void this.sendCommand<{ ok?: boolean; pong?: boolean; hookAlive?: boolean }>(
        'ping',
        {},
        HEARTBEAT_TIMEOUT_MS
      )
        .then((reply) => {
          if (this._disposed || !this._shouldRun || this._restarting) {
            return
          }

          if (reply.hookAlive === false) {
            this.restart('hook-lost')
          }
        })
        .catch((error) => {
          if (this._disposed || !this._shouldRun || this._restarting) {
            return
          }

          const message = error instanceof Error ? error.message : String(error)
          if (message.includes('timed out')) {
            this.restart('heartbeat-timeout')
          }
        })
    }, HEARTBEAT_INTERVAL_MS)
  }

  private _clearReadyTimer() {
    if (this._readyTimer) {
      clearTimeout(this._readyTimer)
      this._readyTimer = null
    }
  }

  private _clearStableResetTimer() {
    if (this._stableResetTimer) {
      clearTimeout(this._stableResetTimer)
      this._stableResetTimer = null
    }
  }

  private _clearHeartbeatTimer() {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer)
      this._heartbeatTimer = null
    }
  }

  private _removeScriptFile(targetPath: string | null) {
    if (!targetPath) {
      return
    }

    try {
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath)
      }
    } catch {
      // Ignore cleanup failures.
    }
  }
}
