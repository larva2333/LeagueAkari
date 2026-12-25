import { automationCursorHud } from '@main/utils/automation-cursor-hud'
import cp from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import util from 'node:util'

import type { ClientInstallationMainContext } from './context'
import { shouldAllowWindowsOnlyLaunch } from './platform'

const execFileAsync = util.promisify(cp.execFile)

export class ClientInstallationLauncher {
  private _weGameAutoStartProcess: cp.ChildProcess | null = null
  private _weGameAutoStartScriptPath: string | null = null

  constructor(private readonly _context: ClientInstallationMainContext) {}

  launchTencentTcls() {
    if (!shouldAllowWindowsOnlyLaunch()) {
      this._context.logger.info('Skip TCLS launch on unsupported platform', {
        platform: process.platform
      })
      return
    }

    if (!this._context.state.tclsExecutablePath) {
      return
    }

    return this._spawnDetachedShell(this._context.state.tclsExecutablePath, 'TCLS client')
  }

  async launchWeGameLeagueOfLegends() {
    if (!shouldAllowWindowsOnlyLaunch()) {
      this._context.logger.info('Skip WeGame League of Legends launch on unsupported platform', {
        platform: process.platform
      })
      return
    }

    if (!this._context.state.weGameLauncherExecutablePath) {
      return
    }

    await this._spawnDetachedShell(
      this._context.state.weGameLauncherExecutablePath,
      'WeGame (LoL) client'
    )
    this._scheduleWeGameStartButtonClick()
  }

  private _scheduleWeGameStartButtonClick() {
    this._cleanupWeGameAutoStart()

    const script = [
      'param([switch]$DryRun)',
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      '$OutputEncoding = [System.Text.Encoding]::UTF8',
      "$ErrorActionPreference = 'SilentlyContinue'",
      'Add-Type -AssemblyName System.Drawing',
      'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
      '$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]',
      '$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]',
      '$null = [Windows.Storage.StorageFile, Windows.Foundation, ContentType = WindowsRuntime]',
      '$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]',
      '',
      'Add-Type @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public static class WgWin32 {',
      '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }',
      '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }',
      '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
      '  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);',
      '  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);',
      '  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
      '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
      '  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
      '  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();',
      '  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);',
      '  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);',
      '  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);',
      '}',
      '"@',
      '[void][WgWin32]::SetProcessDPIAware()',
      '',
      '$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {',
      "  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'",
      '})[0]',
      'function Await($op, $type) {',
      '  $m = $asTaskGeneric.MakeGenericMethod($type)',
      '  $t = $m.Invoke($null, @($op))',
      '  $t.Wait()',
      '  return $t.Result',
      '}',
      '',
      '$ocrEngine = $null',
      'try {',
      "  $lang = New-Object Windows.Globalization.Language('zh-Hans-CN')",
      '  $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)',
      '} catch {}',
      'if (-not $ocrEngine) {',
      "  Write-Output 'OCR_UNAVAILABLE_SKIP_AUTO_CLICK'",
      '  exit 1',
      '}',
      '',
      'function Run-OcrBitmap($bmp) {',
      "  $tmp = [System.IO.Path]::GetTempFileName() + '.png'",
      '  $bmp.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)',
      "  $text = ''",
      '  try {',
      '    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($tmp)) ([Windows.Storage.StorageFile])',
      '    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])',
      '    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])',
      '    $softwareBmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])',
      '    $result = Await ($ocrEngine.RecognizeAsync($softwareBmp)) ([Windows.Media.Ocr.OcrResult])',
      '    $stream.Dispose()',
      "    $text = ($result.Text -replace '\\s+', '')",
      '  } finally {',
      '    Remove-Item $tmp -Force -ErrorAction SilentlyContinue',
      '  }',
      '  return $text',
      '}',
      '',
      'function Scale-Bitmap($src, $scale) {',
      '  $dst = New-Object System.Drawing.Bitmap([int]($src.Width * $scale), [int]($src.Height * $scale))',
      '  $g = [System.Drawing.Graphics]::FromImage($dst)',
      '  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
      '  $g.DrawImage($src, (New-Object System.Drawing.Rectangle(0, 0, $dst.Width, $dst.Height)), (New-Object System.Drawing.Rectangle(0, 0, $src.Width, $src.Height)), [System.Drawing.GraphicsUnit]::Pixel)',
      '  $g.Dispose()',
      '  return $dst',
      '}',
      '',
      'function Read-ButtonOcr($srcBmp) {',
      '  # Preprocess golden button to high-contrast black text on white background (ignore outer dark border)',
      '  $w = $srcBmp.Width; $h = $srcBmp.Height',
      '  $bw = New-Object System.Drawing.Bitmap($w, $h)',
      '  $padX = [int]($w * 0.08); $padY = [int]($h * 0.14)',
      '  for ($y = 0; $y -lt $h; $y++) {',
      '    for ($x = 0; $x -lt $w; $x++) {',
      '      if ($x -lt $padX -or $x -ge ($w - $padX) -or $y -lt $padY -or $y -ge ($h - $padY)) {',
      '        $bw.SetPixel($x, $y, [System.Drawing.Color]::White)',
      '        continue',
      '      }',
      '      $c = $srcBmp.GetPixel($x, $y)',
      '      if ($c.R -lt 110 -and $c.G -lt 110 -and $c.B -lt 110) {',
      '        $bw.SetPixel($x, $y, [System.Drawing.Color]::Black)',
      '      } else {',
      '        $bw.SetPixel($x, $y, [System.Drawing.Color]::White)',
      '      }',
      '    }',
      '  }',
      '  try {',
      '    $text = Run-OcrBitmap $bw',
      '    if (-not $text) {',
      '      $bw2 = Scale-Bitmap $bw 1.5',
      '      try { $text = Run-OcrBitmap $bw2 } finally { $bw2.Dispose() }',
      '    }',
      '    if (-not $text) {',
      '      $raw3 = Scale-Bitmap $srcBmp 3.0',
      '      try { $text = Run-OcrBitmap $raw3 } finally { $raw3.Dispose() }',
      '    }',
      '    return $text',
      '  } finally {',
      '    $bw.Dispose()',
      '  }',
      '}',
      '',
      "$blockedKeywords = @('更新','下载','安装','修复','暂停','继续','取消','重试','等待','校验','解压','升级')",
      "$lolPagePattern = '英雄联盟|顶之弈|生涯|人才市场'",
      "$lastStatus = ''",
      '$focusAttempts = 0',
      '$maxFocusAttempts = 5',
      '$lastFocusAttemptAt = [DateTime]::MinValue',
      '$deadline = (Get-Date).AddSeconds(120)',
      '',
      'function Focus-WeGameWindow($targetHwnd) {',
      '  if ([WgWin32]::IsIconic($targetHwnd)) {',
      '    [void][WgWin32]::ShowWindow($targetHwnd, 9)',
      '    Start-Sleep -Milliseconds 300',
      '  }',
      '  $fg = [WgWin32]::GetForegroundWindow()',
      '  if ($fg -eq $targetHwnd) { return $true }',
      '  $fgPid = 0',
      '  $fgTid = [WgWin32]::GetWindowThreadProcessId($fg, [ref]$fgPid)',
      '  $myTid = [WgWin32]::GetCurrentThreadId()',
      '  $attached = $false',
      '  if ($fgTid -ne 0 -and $fgTid -ne $myTid) {',
      '    $attached = [WgWin32]::AttachThreadInput($myTid, $fgTid, $true)',
      '  }',
      '  try {',
      '    [void][WgWin32]::BringWindowToTop($targetHwnd)',
      '    [void][WgWin32]::SetForegroundWindow($targetHwnd)',
      '  } finally {',
      '    if ($attached) { [void][WgWin32]::AttachThreadInput($myTid, $fgTid, $false) }',
      '  }',
      '  Start-Sleep -Milliseconds 250',
      '  return ([WgWin32]::GetForegroundWindow() -eq $targetHwnd)',
      '}',
      '',
      'function Emit-Once($msg) {',
      '  if ($script:lastStatus -ne $msg) {',
      '    $script:lastStatus = $msg',
      '    Write-Output $msg',
      '  }',
      '}',
      '',
      'while ((Get-Date) -lt $deadline) {',
      "  if (Get-Process -Name 'LeagueClientUx','LeagueClient' -ErrorAction SilentlyContinue) {",
      "    Write-Output 'LEAGUE_CLIENT_ALREADY_RUNNING'",
      '    exit 0',
      '  }',
      "  $browserWins = Get-Process -Name 'browser' -ErrorAction SilentlyContinue |",
      '    Where-Object { $_.MainWindowHandle -ne 0 }',
      "  $win = $browserWins | Where-Object { $_.MainWindowTitle -eq 'WeGame' } | Select-Object -First 1",
      '  if (-not $win) {',
      "    $win = $browserWins | Where-Object { $_.MainWindowTitle -like '*WeGame*' } | Select-Object -First 1",
      '  }',
      '  if (-not $win) {',
      "    Emit-Once 'WAITING_WEGAME_WINDOW'",
      '    Start-Sleep -Milliseconds 1000',
      '    continue',
      '  }',
      '',
      '  $hwnd = $win.MainWindowHandle',
      '  if (-not [WgWin32]::IsWindowVisible($hwnd)) {',
      '    Start-Sleep -Milliseconds 800',
      '    continue',
      '  }',
      '',
      '  if ([WgWin32]::GetForegroundWindow() -ne $hwnd) {',
      '    $elapsedSinceFocus = ((Get-Date) - $lastFocusAttemptAt).TotalMilliseconds',
      '    if ($focusAttempts -lt $maxFocusAttempts -and $elapsedSinceFocus -ge 2500) {',
      '      $focusAttempts++',
      '      $lastFocusAttemptAt = Get-Date',
      '      if (-not (Focus-WeGameWindow $hwnd)) {',
      '        Emit-Once "WAITING_WEGAME_FOREGROUND attempt=$focusAttempts"',
      '        Start-Sleep -Milliseconds 800',
      '        continue',
      '      }',
      '    } else {',
      '      Emit-Once "WAITING_WEGAME_FOREGROUND attempt=$focusAttempts"',
      '      Start-Sleep -Milliseconds 800',
      '      continue',
      '    }',
      '  }',
      '',
      '  $r = New-Object WgWin32+RECT',
      '  [void][WgWin32]::GetClientRect($hwnd, [ref]$r)',
      '  $w = $r.Right - $r.Left',
      '  $h = $r.Bottom - $r.Top',
      '  if ($w -lt 800 -or $h -lt 450) {',
      '    Start-Sleep -Milliseconds 800',
      '    continue',
      '  }',
      '',
      '  $pt = New-Object WgWin32+POINT',
      '  [void][WgWin32]::ClientToScreen($hwnd, [ref]$pt)',
      '',
      '  $navBmp = New-Object System.Drawing.Bitmap([int]($w * 0.45), [int]($h * 0.08))',
      '  $ng = [System.Drawing.Graphics]::FromImage($navBmp)',
      '  $ng.CopyFromScreen([int]($pt.X + $w * 0.22), [int]($pt.Y + $h * 0.05), 0, 0, $navBmp.Size)',
      '  $ng.Dispose()',
      '  $navScaled = Scale-Bitmap $navBmp 1.5',
      '  $navBmp.Dispose()',
      '  $navText = Run-OcrBitmap $navScaled',
      '  $navScaled.Dispose()',
      '  if ($navText -notmatch $lolPagePattern) {',
      '    Emit-Once "WAITING_LOL_PAGE nav=$navText"',
      '    Start-Sleep -Milliseconds 1000',
      '    continue',
      '  }',
      '',
      '  $sx = [int]($pt.X + $w * 0.78)',
      '  $sy = [int]($pt.Y + $h * 0.90)',
      '  $sw = [int]($w * 0.16)',
      '  $sh = [int]($h * 0.08)',
      '  if ($sw -le 10 -or $sh -le 10) {',
      '    Start-Sleep -Milliseconds 800',
      '    continue',
      '  }',
      '',
      '  $btnBmp = New-Object System.Drawing.Bitmap($sw, $sh)',
      '  $bg = [System.Drawing.Graphics]::FromImage($btnBmp)',
      '  $bg.CopyFromScreen($sx, $sy, 0, 0, $btnBmp.Size)',
      '  $bg.Dispose()',
      '',
      '  $count = 0; $sumX = 0; $sumY = 0',
      '  for ($y = 0; $y -lt $sh; $y += 3) {',
      '    for ($x = 0; $x -lt $sw; $x += 3) {',
      '      $c = $btnBmp.GetPixel($x, $y)',
      '      if ($c.R -ge 220 -and $c.G -ge 150 -and $c.G -le 235 -and $c.B -le 135 -and ($c.R - $c.B) -ge 100) {',
      '        $count++',
      '        $sumX += ($sx + $x)',
      '        $sumY += ($sy + $y)',
      '      }',
      '    }',
      '  }',
      '',
      '  if ($count -lt 40) {',
      '    $btnBmp.Dispose()',
      '    Emit-Once "WAITING_START_BUTTON pixels=$count"',
      '    Start-Sleep -Milliseconds 1000',
      '    continue',
      '  }',
      '',
      '  $btnText = Read-ButtonOcr $btnBmp',
      '  $btnBmp.Dispose()',
      '',
      '  $isBlocked = $false',
      '  foreach ($kw in $blockedKeywords) {',
      '    if ($btnText.Contains($kw)) {',
      '      $isBlocked = $true',
      '      break',
      '    }',
      '  }',
      "  if ($isBlocked -or -not $btnText.Contains('启动')) {",
      '    Emit-Once "SKIP_NON_START_BUTTON text=$btnText"',
      '    Start-Sleep -Milliseconds 1500',
      '    continue',
      '  }',
      '',
      '  if ([WgWin32]::GetForegroundWindow() -ne $hwnd) {',
      '    Start-Sleep -Milliseconds 800',
      '    continue',
      '  }',
      '',
      '  $cx = [int]($sumX / $count)',
      '  $cy = [int]($sumY / $count)',
      '  if ($DryRun) {',
      '    Write-Output "DRY_RUN_MATCH $cx,$cy pixels=$count text=$btnText nav=$navText"',
      '    exit 0',
      '  }',
      '  [void][WgWin32]::SetCursorPos($cx, $cy)',
      '  Start-Sleep -Milliseconds 80',
      '  [WgWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)',
      '  Start-Sleep -Milliseconds 90',
      '  [WgWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)',
      '  Write-Output "CLICKED_START $cx,$cy pixels=$count text=$btnText"',
      '  exit 0',
      '}',
      "Write-Output 'TIMEOUT'",
      'exit 1'
    ].join('\r\n')

    const scriptPath = path.join(os.tmpdir(), `league-akari-wegame-start-${Date.now()}.ps1`)
    try {
      // UTF-8 BOM is required so Windows PowerShell 5.1 decodes Chinese keywords accurately
      fs.writeFileSync(scriptPath, `\uFEFF${script}`, 'utf8')
    } catch (error) {
      this._context.logger.warn('Failed to write WeGame auto-start helper script', error)
      return
    }

    this._weGameAutoStartScriptPath = scriptPath
    automationCursorHud.start({
      id: 'wegame-auto-start',
      label: '启动游戏：正在等待 WeGame 窗口…',
      onAbort: () => {
        this._context.logger.info('WeGame auto-start helper aborted via F1')
        this._cleanupWeGameAutoStart()
      }
    })
    const child = cp.spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }
    )
    this._weGameAutoStartProcess = child

    child.on('error', (error) => {
      this._context.logger.warn('Failed to spawn WeGame auto-start helper', error)
    })
    child.stdout?.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim()
      if (text) {
        this._context.logger.info(`WeGame auto-start helper: ${text}`)
        if (text.includes('WAITING_WEGAME_WINDOW')) {
          automationCursorHud.update('wegame-auto-start', '启动游戏：等待 WeGame 窗口…')
        } else if (text.includes('WAITING_WEGAME_FOREGROUND')) {
          automationCursorHud.update('wegame-auto-start', '启动游戏：正在置前 WeGame 窗口…')
        } else if (text.includes('WAITING_LOL_PAGE')) {
          automationCursorHud.update('wegame-auto-start', '启动游戏：等待英雄联盟页面…')
        } else if (text.includes('WAITING_START_BUTTON')) {
          automationCursorHud.update('wegame-auto-start', '启动游戏：等待「启动」按钮…')
        } else if (text.includes('SKIP_NON_START_BUTTON')) {
          automationCursorHud.update('wegame-auto-start', '启动游戏：按钮暂不可启动…')
        } else if (text.includes('CLICKED_START')) {
          automationCursorHud.update('wegame-auto-start', '启动游戏：已点击「启动」')
          automationCursorHud.end('wegame-auto-start')
        }
      }
    })
    child.stderr?.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim()
      if (text) {
        this._context.logger.warn(`WeGame auto-start helper stderr: ${text}`)
      }
    })
    child.on('exit', () => {
      if (this._weGameAutoStartProcess === child) {
        this._weGameAutoStartProcess = null
        automationCursorHud.end('wegame-auto-start')
      }
      if (this._weGameAutoStartScriptPath === scriptPath) {
        this._weGameAutoStartScriptPath = null
      }
      fs.promises.rm(scriptPath, { force: true }).catch(() => undefined)
    })
  }

  private _cleanupWeGameAutoStart() {
    automationCursorHud.end('wegame-auto-start')
    if (this._weGameAutoStartProcess && !this._weGameAutoStartProcess.killed) {
      try {
        this._weGameAutoStartProcess.kill()
      } catch {}
      this._weGameAutoStartProcess = null
    }
    if (this._weGameAutoStartScriptPath) {
      const scriptPath = this._weGameAutoStartScriptPath
      this._weGameAutoStartScriptPath = null
      fs.promises.rm(scriptPath, { force: true }).catch(() => undefined)
    }
  }

  dispose() {
    this._cleanupWeGameAutoStart()
  }

  launchWeGame() {
    if (!shouldAllowWindowsOnlyLaunch()) {
      this._context.logger.info('Skip WeGame launch on unsupported platform', {
        platform: process.platform
      })
      return
    }

    if (!this._context.state.weGameExecutablePath) {
      return
    }

    return this._spawnDetachedShell(this._context.state.weGameExecutablePath, 'WeGame client')
  }

  async launchDefaultRiotClient() {
    const executablePath = this._context.state.officialRiotClientExecutablePath

    if (!executablePath) {
      return
    }

    const args = ['--launch-product=league_of_legends', '--launch-patchline=live']

    if (process.platform === 'win32') {
      return this._spawnDetachedShell(executablePath, 'Riot client', args)
    }

    if (process.platform === 'darwin' && executablePath.endsWith('.app')) {
      await execFileAsync('open', ['-a', executablePath, '--args', ...args])
      return
    }

    await execFileAsync(executablePath, args)
  }

  private _spawnDetachedShell(executablePath: string, label: string, args: string[] = []) {
    return new Promise<void>((resolve, reject) => {
      const child = cp.spawn(`"${executablePath}"`, args, {
        detached: true,
        stdio: 'ignore',
        shell: true
      })

      let hasError = false
      child.on('error', (error) => {
        hasError = true
        this._context.logger.warn(`Failed to launch ${label}`, executablePath, error)
        reject(error)
      })

      setImmediate(() => {
        if (hasError) {
          return
        }

        child.unref()
        resolve()
      })
    })
  }
}
