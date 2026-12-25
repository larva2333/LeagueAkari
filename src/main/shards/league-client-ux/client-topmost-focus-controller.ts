import { type ChildProcess, spawn } from 'node:child_process'

import type { LeagueClientUxMainContext } from './context'

const RESTART_DELAY_MS = 3000

export function shouldRunClientTopmostFocus(platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32'
}

export function buildClientTopmostFocusScript(): string {
  return `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class AkariClientTopmostFocus {
  private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] private static extern IntPtr GetTopWindow(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll", SetLastError = true)] private static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
  [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern IntPtr SetFocus(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr lpdwProcessId);
  [DllImport("user32.dll")] private static extern int GetWindowLongW(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll", SetLastError = true)] private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();

  private const int GWL_EXSTYLE = -20;
  private const int WS_EX_TOPMOST = 0x00000008;
  private const uint GW_HWNDNEXT = 2;
  private const uint SWP_NOSIZE = 0x0001;
  private const uint SWP_NOMOVE = 0x0002;
  private const uint SWP_NOACTIVATE = 0x0010;
  private static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
  private const string CLIENT_CLASS = "RCLIENT";

  private static readonly HashSet<string> ShellClasses = new HashSet<string>(StringComparer.Ordinal) {
    "ThumbnailDeviceHelperWnd",
    "Shell_TrayWnd",
    "XamlExplorerHostIslandWindow_WASDK",
    "Progman",
    "WorkerW",
    "Button",
    "Windows.UI.Core.CoreWindow",
    "MultitaskingViewFrame",
    "ForegroundStaging"
  };

  private static readonly HashSet<string> DesktopClasses = new HashSet<string>(StringComparer.Ordinal) {
    "Progman",
    "WorkerW"
  };

  private static string WinClass(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return string.Empty;
    var sb = new StringBuilder(256);
    GetClassNameW(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  private static bool IsTopmost(IntPtr hWnd) {
    return (GetWindowLongW(hWnd, GWL_EXSTYLE) & WS_EX_TOPMOST) != 0;
  }

  private static IntPtr FindClient() {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (IsWindowVisible(hWnd) && !IsIconic(hWnd) && WinClass(hWnd) == CLIENT_CLASS) {
        found = hWnd;
        return false;
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  private static IntPtr TopNormalWindow() {
    IntPtr h = GetTopWindow(IntPtr.Zero);
    while (h != IntPtr.Zero) {
      if (IsWindowVisible(h) && !IsIconic(h) && !IsTopmost(h)) {
        string cls = WinClass(h);
        if (!ShellClasses.Contains(cls)) {
          return h;
        }
      }
      h = GetWindow(h, GW_HWNDNEXT);
    }
    return IntPtr.Zero;
  }

  private static string FocusWindow(IntPtr hWnd, out bool ok, out int lastErr) {
    ok = false;
    lastErr = 0;

    if (GetForegroundWindow() == hWnd) {
      ok = true;
      return "already-foreground";
    }

    string method = "none";
    for (int attempt = 0; attempt < 3; attempt++) {
      IntPtr fg = GetForegroundWindow();
      if (fg == hWnd) {
        ok = true;
        return "already-foreground";
      }

      uint tidFg = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, IntPtr.Zero) : 0;
      uint tidTarget = GetWindowThreadProcessId(hWnd, IntPtr.Zero);
      uint tidSelf = GetCurrentThreadId();
      var attached = new List<uint>();

      foreach (uint tid in new[] { tidFg, tidTarget }) {
        if (tid != 0 && tid != tidSelf && !attached.Contains(tid)) {
          if (AttachThreadInput(tidSelf, tid, true)) {
            attached.Add(tid);
          }
        }
      }

      SetForegroundWindow(hWnd);
      lastErr = Marshal.GetLastWin32Error();
      BringWindowToTop(hWnd);
      SetFocus(hWnd);
      method = "SetForegroundWindow";

      if (GetForegroundWindow() != hWnd) {
        SwitchToThisWindow(hWnd, true);
        method = "SwitchToThisWindow";
      }

      foreach (uint tid in attached) {
        AttachThreadInput(tidSelf, tid, false);
      }

      if (GetForegroundWindow() == hWnd) {
        ok = true;
        return method;
      }

      Thread.Sleep(50);
    }

    return method;
  }

  public static void Run() {
    Console.WriteLine("READY");
    Console.Out.Flush();

    long lastActionTick = 0;
    long lastZCheckTick = 0;

    while (true) {
      long now = Environment.TickCount;
      IntPtr client = FindClient();

      if (client != IntPtr.Zero) {
        if (IsTopmost(client)) {
          if (unchecked(now - lastActionTick) >= 2500) {
            bool cleared = SetWindowPos(client, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            int err = cleared ? 0 : Marshal.GetLastWin32Error();
            lastActionTick = now;
            Console.WriteLine("UNTOPMOST ok=" + cleared + " err=" + err);
            Console.Out.Flush();
          }
        } else {
          IntPtr fg = GetForegroundWindow();
          string reason = null;

          if (fg != client && unchecked(now - lastZCheckTick) >= 500) {
            lastZCheckTick = now;
            if (TopNormalWindow() == client && !DesktopClasses.Contains(WinClass(fg))) {
              reason = "top-zorder";
            }
          }

          if (reason != null && unchecked(now - lastActionTick) >= 2500) {
            bool ok;
            int err;
            string method = FocusWindow(client, out ok, out err);
            lastActionTick = now;
            Console.WriteLine("FOCUS reason=" + reason + " ok=" + ok + " method=" + method + " err=" + err);
            Console.Out.Flush();
          }
        }
      }

      Thread.Sleep(120);
    }
  }
}
"@
[AkariClientTopmostFocus]::Run()
`.trim()
}

export class ClientTopmostFocusController {
  private _child: ChildProcess | null = null
  private _restartTimer: NodeJS.Timeout | null = null
  private _disposed = false
  private _stdoutBuffer = ''

  constructor(private readonly _context: LeagueClientUxMainContext) {}

  watch() {
    if (!shouldRunClientTopmostFocus()) {
      return
    }

    this._context.mobxUtils.reaction(
      () => this._context.settings.autoFocusTopmostClient,
      (enabled) => {
        if (enabled) {
          this._startHelper()
        } else {
          this._stopHelper()
        }
      },
      { fireImmediately: true }
    )
  }

  dispose() {
    this._disposed = true
    this._stopHelper()
  }

  private _startHelper() {
    if (this._disposed || this._child || !shouldRunClientTopmostFocus()) {
      return
    }

    this._clearRestartTimer()

    const encodedCommand = Buffer.from(buildClientTopmostFocusScript(), 'utf16le').toString(
      'base64'
    )

    try {
      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-EncodedCommand',
          encodedCommand
        ],
        {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        }
      )

      this._child = child
      this._stdoutBuffer = ''

      child.stdout?.on('data', (chunk: Buffer) => {
        this._stdoutBuffer += chunk.toString('utf8')
        const lines = this._stdoutBuffer.split(/\r?\n/)
        this._stdoutBuffer = lines.pop() ?? ''

        for (const rawLine of lines) {
          const line = rawLine.trim()
          if (!line) {
            continue
          }

          if (line === 'READY') {
            this._context.logger.info('Client topmost auto-focus helper started')
          } else {
            this._context.logger.info('Client topmost auto-focus event', line)
          }
        }
      })

      child.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8').trim()
        if (text) {
          this._context.logger.warn('Client topmost auto-focus helper stderr', text)
        }
      })

      child.on('error', (error) => {
        this._context.logger.warn('Failed to spawn client topmost auto-focus helper', error)
      })

      child.on('exit', (code, signal) => {
        if (this._child === child) {
          this._child = null
        }

        if (
          !this._disposed &&
          this._context.settings.autoFocusTopmostClient &&
          signal !== 'SIGTERM'
        ) {
          this._context.logger.warn('Client topmost auto-focus helper exited unexpectedly', {
            code,
            signal
          })
          this._restartTimer = setTimeout(() => {
            this._restartTimer = null
            if (!this._disposed && this._context.settings.autoFocusTopmostClient) {
              this._startHelper()
            }
          }, RESTART_DELAY_MS)
        }
      })
    } catch (error) {
      this._context.logger.warn('Failed to start client topmost auto-focus helper', error)
    }
  }

  private _stopHelper() {
    this._clearRestartTimer()

    const child = this._child
    this._child = null
    this._stdoutBuffer = ''

    if (child && !child.killed) {
      child.kill()
      this._context.logger.info('Client topmost auto-focus helper stopped')
    }
  }

  private _clearRestartTimer() {
    if (this._restartTimer) {
      clearTimeout(this._restartTimer)
      this._restartTimer = null
    }
  }
}
