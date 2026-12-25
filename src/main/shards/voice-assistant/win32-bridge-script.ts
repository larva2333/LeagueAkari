export function buildVoiceAssistantBridgeScript(): string {
  return `\uFEFF$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -ReferencedAssemblies System.Web.Extensions -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

public static class AkariVoiceBridge {
  private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);
  private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  private delegate bool EnumChildProc(IntPtr hWnd, IntPtr lParam);
  private delegate IntPtr WndProcDelegate(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential)]
  private struct KBDLLHOOKSTRUCT {
    public uint vkCode;
    public uint scanCode;
    public uint flags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct POINT {
    public int x;
    public int y;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct RECT {
    public int left;
    public int top;
    public int right;
    public int bottom;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct MSG {
    public IntPtr hwnd;
    public uint message;
    public IntPtr wParam;
    public IntPtr lParam;
    public uint time;
    public POINT pt;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct HARDWAREINPUT {
    public uint uMsg;
    public ushort wParamL;
    public ushort wParamH;
  }

  [StructLayout(LayoutKind.Explicit)]
  private struct INPUTUNION {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
    [FieldOffset(0)] public HARDWAREINPUT hi;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct INPUT {
    public uint type;
    public INPUTUNION u;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct RAWINPUTDEVICE {
    public ushort usUsagePage;
    public ushort usUsage;
    public uint dwFlags;
    public IntPtr hwndTarget;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct RAWINPUTHEADER {
    public uint dwType;
    public uint dwSize;
    public IntPtr hDevice;
    public IntPtr wParam;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct RAWKEYBOARD {
    public ushort MakeCode;
    public ushort Flags;
    public ushort Reserved;
    public ushort VKey;
    public uint Message;
    public uint ExtraInformation;
  }

  [StructLayout(LayoutKind.Sequential)]
  private struct RAWINPUT {
    public RAWINPUTHEADER header;
    public RAWKEYBOARD keyboard;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct WNDCLASSW {
    public uint style;
    public WndProcDelegate lpfnWndProc;
    public int cbClsExtra;
    public int cbWndExtra;
    public IntPtr hInstance;
    public IntPtr hIcon;
    public IntPtr hCursor;
    public IntPtr hbrBackground;
    public string lpszMenuName;
    public string lpszClassName;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  private struct PROCESSENTRY32W {
    public uint dwSize;
    public uint cntUsage;
    public uint th32ProcessID;
    public IntPtr th32DefaultHeapID;
    public uint th32ModuleID;
    public uint cntThreads;
    public uint th32ParentProcessID;
    public int pcPriClassBase;
    public uint dwFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
    public string szExeFile;
  }

  [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr SetWindowsHookExW(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);
  [DllImport("user32.dll")] private static extern bool UnhookWindowsHookEx(IntPtr hhk);
  [DllImport("user32.dll")] private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool GetMessageW(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);
  [DllImport("user32.dll")] private static extern bool PeekMessageW(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax, uint wRemoveMsg);
  [DllImport("user32.dll")] private static extern bool TranslateMessage(ref MSG lpMsg);
  [DllImport("user32.dll")] private static extern IntPtr DispatchMessageW(ref MSG lpMsg);
  [DllImport("user32.dll")] private static extern bool PostThreadMessageW(uint idThread, uint msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool PostMessageW(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] private static extern IntPtr DefWindowProcW(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern ushort RegisterClassW(ref WNDCLASSW wc);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateWindowExW(uint exStyle, string className, string windowName, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr param);
  [DllImport("user32.dll")] private static extern bool DestroyWindow(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern bool RegisterRawInputDevices(RAWINPUTDEVICE[] pRawInputDevices, uint uiNumDevices, uint cbSize);
  [DllImport("user32.dll")] private static extern uint GetRawInputData(IntPtr hRawInput, uint uiCommand, IntPtr pData, ref uint pcbSize, uint cbSizeHeader);
  [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] private static extern int GetWindowTextLengthW(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern bool AllowSetForegroundWindow(uint dwProcessId);
  [DllImport("user32.dll")] private static extern bool LockSetForegroundWindow(uint uLockCode);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);
  [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr hWndParent, EnumChildProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
  [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int vKey);
  [DllImport("user32.dll")] private static extern uint MapVirtualKeyW(uint uCode, uint uMapType);
  [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] private static extern uint GetClipboardSequenceNumber();
  [DllImport("user32.dll")] private static extern bool OpenClipboard(IntPtr hWndNewOwner);
  [DllImport("user32.dll")] private static extern bool CloseClipboard();
  [DllImport("user32.dll")] private static extern bool EmptyClipboard();
  [DllImport("user32.dll")] private static extern IntPtr GetClipboardData(uint uFormat);
  [DllImport("user32.dll")] private static extern IntPtr SetClipboardData(uint uFormat, IntPtr hMem);

  [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
  [DllImport("kernel32.dll")] private static extern IntPtr GetModuleHandleW(string lpModuleName);
  [DllImport("kernel32.dll")] private static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern bool Process32FirstW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern bool Process32NextW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
  [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr hObject);
  [DllImport("kernel32.dll")] private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern bool QueryFullProcessImageNameW(IntPtr hProcess, uint dwFlags, StringBuilder lpExeName, ref uint lpdwSize);
  [DllImport("kernel32.dll")] private static extern IntPtr GlobalAlloc(uint uFlags, UIntPtr dwBytes);
  [DllImport("kernel32.dll")] private static extern IntPtr GlobalLock(IntPtr hMem);
  [DllImport("kernel32.dll")] private static extern bool GlobalUnlock(IntPtr hMem);
  [DllImport("kernel32.dll")] private static extern IntPtr GlobalFree(IntPtr hMem);

  [DllImport("imm32.dll")] private static extern IntPtr ImmGetContext(IntPtr hWnd);
  [DllImport("imm32.dll")] private static extern bool ImmReleaseContext(IntPtr hWnd, IntPtr hIMC);
  [DllImport("imm32.dll")] private static extern bool ImmSetOpenStatus(IntPtr hIMC, bool fOpen);
  [DllImport("imm32.dll")] private static extern bool ImmNotifyIME(IntPtr hIMC, uint dwAction, uint dwIndex, uint dwValue);
  [DllImport("imm32.dll")] private static extern IntPtr ImmAssociateContext(IntPtr hWnd, IntPtr hIMC);
  [DllImport("imm32.dll")] private static extern bool ImmAssociateContextEx(IntPtr hWnd, IntPtr hIMC, uint dwFlags);

  private const int WH_KEYBOARD_LL = 13;
  private const uint WM_KEYDOWN = 0x0100;
  private const uint WM_KEYUP = 0x0101;
  private const uint WM_SYSKEYDOWN = 0x0104;
  private const uint WM_SYSKEYUP = 0x0105;
  private const uint WM_INPUT = 0x00FF;
  private const uint WM_DESTROY = 0x0002;
  private const uint WM_QUIT = 0x0012;
  private const uint LLKHF_INJECTED = 0x10;
  private const uint LLKHF_EXTENDED = 0x01;
  private const uint VK_MENU = 0x12;
  private const uint VK_RMENU = 0xA5;
  private const uint VK_SHIFT = 0x10;
  private const uint VK_RSHIFT = 0xA1;
  private const uint VK_RSHIFT_SCAN = 0x36;
  private const uint RIM_TYPEKEYBOARD = 1;
  private const uint RID_HEADER = 0x10000005;
  private const uint RID_INPUT = 0x10000003;
  private const uint RIDEV_INPUTSINK = 0x00000100;
  private const ushort RI_KEY_BREAK = 0x0001;
  private const ushort RI_KEY_E0 = 0x0002;
  private const uint PM_REMOVE = 0x0001;
  private const uint TH32CS_SNAPPROCESS = 0x00000002;
  private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
  private const int GWL_EXSTYLE = -20;
  private const int WS_EX_NOACTIVATE = 0x08000000;
  private const int WS_EX_TOOLWINDOW = 0x00000080;
  private const int WS_EX_APPWINDOW = 0x00040000;
  private const int WS_EX_TOPMOST = 0x00000008;
  private const uint SWP_NOMOVE = 0x0002;
  private const uint SWP_NOSIZE = 0x0001;
  private const uint SWP_NOACTIVATE = 0x0010;
  private const uint SWP_FRAMECHANGED = 0x0020;
  private const int SW_HIDE = 0;
  private const int SW_RESTORE = 9;
  private const uint INPUT_KEYBOARD = 1;
  private const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
  private const uint KEYEVENTF_KEYUP = 0x0002;
  private const uint KEYEVENTF_UNICODE = 0x0004;
  private const uint MAPVK_VK_TO_VSC = 0;
  private const uint CF_UNICODETEXT = 13;
  private const uint GMEM_MOVEABLE = 0x0002;
  private const uint IACE_CHILDREN = 0x0001;

  private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
  private static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
  private static readonly HashSet<uint> ExtendedVks = new HashSet<uint> { 0xA3, 0xA5, 0x5C };
  private static readonly HashSet<string> SkipExes = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
    "wegame.exe", "leagueakari.exe", "browser.exe", "chrome.exe", "msedge.exe", "qq.exe"
  };

  private static readonly object WriteLock = new object();
  private static readonly object ConfigLock = new object();
  private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 10485760 };

  private static volatile bool _running = false;
  private static volatile int _pttVk = 0xA5;
  private static volatile int _toggleAllVk = 0xA1;
  private static volatile int _panelVk = 0x7A;
  private static volatile bool _gameOnly = true;
  private static volatile bool _imeTyping = false;
  private static long _overlayHwnd = 0;
  private static volatile uint _gamePid = 0;
  private static volatile uint _clientPid = 0;
  private static long _matchHwnd = 0;
  private static volatile bool _matchAlive = false;
  private static volatile int _hookPttDown = 0;
  private static volatile int _rawPttDown = 0;
  private static volatile int _toggleAllPending = 0;
  private static volatile int _panelPending = 0;
  private static bool _toggleAllHeld = false;
  private static bool _toggleAllPhysWasDown = false;
  private static long _toggleAllLastEmitTick = 0;
  private static bool _panelHeld = false;
  private static long _lastOverlayHwnd = 0;
  private static int _lastOverlayNoActivate = -1;
  private static int _physReleasedTicks = 0;
  private static string[] _keywords = new string[] { "League of Legends", "\\u82F1\\u96C4\\u8054\\u76DF" };

  private static LowLevelKeyboardProc _hookProc;
  private static IntPtr _hookHandle = IntPtr.Zero;
  private static uint _hookThreadId = 0;
  private static WndProcDelegate _rawWndProc;
  private static IntPtr _rawHwnd = IntPtr.Zero;
  private static Dictionary<uint, string> _exeByPid = new Dictionary<uint, string>();
  private static long _exeCacheTick = 0;
  private static long _leagueSyncTick = 0;
  private static bool _lastEmitPtt = false;
  private static bool _lastEmitMatch = false;
  private static bool _dropReported = false;

  private static void Emit(object payload) {
    string line = Json.Serialize(payload);
    lock (WriteLock) {
      Console.Out.WriteLine(line);
      Console.Out.Flush();
    }
  }

  private static bool IsElevated() {
    try {
      using (var id = WindowsIdentity.GetCurrent()) {
        return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
      }
    } catch {
      return false;
    }
  }

  private static string WinTitle(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return string.Empty;
    int len = GetWindowTextLengthW(hWnd);
    if (len <= 0) return string.Empty;
    var sb = new StringBuilder(len + 2);
    GetWindowTextW(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  private static string WinClass(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return string.Empty;
    var sb = new StringBuilder(256);
    GetClassNameW(hWnd, sb, sb.Capacity);
    return sb.ToString();
  }

  private static uint PidOf(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return 0;
    uint pid;
    GetWindowThreadProcessId(hWnd, out pid);
    return pid;
  }

  private static string ProcessPath(IntPtr hWnd) {
    uint pid = PidOf(hWnd);
    if (pid == 0) return string.Empty;
    IntPtr proc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
    if (proc == IntPtr.Zero) return string.Empty;
    try {
      var sb = new StringBuilder(1024);
      uint size = (uint)sb.Capacity;
      if (QueryFullProcessImageNameW(proc, 0, sb, ref size)) {
        return sb.ToString();
      }
      return string.Empty;
    } finally {
      CloseHandle(proc);
    }
  }

  private static void RefreshExeCache() {
    long now = Environment.TickCount;
    if (_exeByPid.Count > 0 && unchecked(now - _exeCacheTick) < 500) {
      return;
    }
    var map = new Dictionary<uint, string>();
    IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return;
    try {
      var pe = new PROCESSENTRY32W();
      pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
      if (!Process32FirstW(snap, ref pe)) return;
      do {
        map[pe.th32ProcessID] = pe.szExeFile ?? string.Empty;
      } while (Process32NextW(snap, ref pe));
    } finally {
      CloseHandle(snap);
    }
    _exeByPid = map;
    _exeCacheTick = now;
  }

  private static string ExeName(IntPtr hWnd) {
    uint pid = PidOf(hWnd);
    if (pid == 0) return string.Empty;
    RefreshExeCache();
    string name;
    if (_exeByPid.TryGetValue(pid, out name) && !string.IsNullOrEmpty(name)) {
      return name.ToLowerInvariant();
    }
    string path = ProcessPath(hWnd).Replace('/', '\\\\').ToLowerInvariant();
    int idx = path.LastIndexOf('\\\\');
    return idx >= 0 ? path.Substring(idx + 1) : path;
  }

  private static bool TitleMatches(string title, string[] keywords) {
    if (string.IsNullOrEmpty(title) || keywords == null || keywords.Length == 0) return false;
    string lowered = title.ToLowerInvariant();
    foreach (var k in keywords) {
      if (!string.IsNullOrEmpty(k) && lowered.Contains(k.ToLowerInvariant())) {
        return true;
      }
    }
    return false;
  }

  private static bool IsGameMatchHwnd(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return false;
    string exe = ExeName(hWnd);
    if (!string.IsNullOrEmpty(exe) && SkipExes.Contains(exe)) return false;
    if (exe == "league of legends.exe") return true;
    uint pid = PidOf(hWnd);
    if (_gamePid != 0) return pid != 0 && pid == _gamePid;
    return WinClass(hWnd) == "RiotWindowClass";
  }

  private static bool IsGameHwndFast(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return false;
    string exe = ExeName(hWnd);
    if (!string.IsNullOrEmpty(exe) && SkipExes.Contains(exe)) return false;
    if (exe == "league of legends.exe") return true;
    string cls = WinClass(hWnd);
    if (cls == "RiotWindowClass" || cls.StartsWith("Riot", StringComparison.Ordinal) || cls == "RCLIENT") {
      return true;
    }
    string[] kws;
    lock (ConfigLock) { kws = _keywords; }
    return TitleMatches(WinTitle(hWnd), kws);
  }

  private static bool IsOverlayHwnd(IntPtr hWnd) {
    long ov = Interlocked.Read(ref _overlayHwnd);
    if (ov == 0 || hWnd == IntPtr.Zero) return false;
    if (hWnd.ToInt64() == ov) return true;
    IntPtr root = GetAncestor(hWnd, 2);
    return root != IntPtr.Zero && root.ToInt64() == ov;
  }

  private static bool IsRiotHwnd(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return false;
    if (IsGameHwndFast(hWnd)) return true;
    string cls = WinClass(hWnd);
    if (cls == "qbcore_app" || cls == "RiotWindowClass" || cls == "RCLIENT" || cls.StartsWith("Riot", StringComparison.Ordinal)) {
      return true;
    }
    uint pid = PidOf(hWnd);
    return pid != 0 && (pid == _gamePid || pid == _clientPid);
  }

  private static IntPtr FindGameWindow() {
    string[] kws;
    lock (ConfigLock) { kws = _keywords; }
    IntPtr bestHwnd = IntPtr.Zero;
    int bestScore = -1;

    EnumWindows((hWnd, lp) => {
      if (!IsWindowVisible(hWnd)) return true;
      string title = WinTitle(hWnd);
      if (string.IsNullOrEmpty(title)) return true;
      string exe = ExeName(hWnd);
      if (SkipExes.Contains(exe)) return true;
      string path = ProcessPath(hWnd).Replace('/', '\\\\').ToLowerInvariant();
      if (path.Contains("\\\\league.akari\\\\") || path.Contains("\\\\qbblinktrial\\\\")) return true;

      int score = 0;
      if (WinClass(hWnd) == "RiotWindowClass") score += 400;
      if (exe == "league of legends.exe") score += 300;
      else if (exe == "leagueclientux.exe" || exe == "leagueclient.exe") score += 40;
      string lowered = title.ToLowerInvariant();
      if (lowered.Contains("(tm) client")) score += 80;
      if (TitleMatches(title, kws)) score += 10;
      else if (score < 300) return true;

      RECT rc;
      if (GetWindowRect(hWnd, out rc)) {
        int w = rc.right - rc.left;
        int h = rc.bottom - rc.top;
        score += Math.Min((w * h) / 50000, 50);
        if (w >= 1280 && h >= 720) score += 25;
      }

      if (score > bestScore) {
        bestScore = score;
        bestHwnd = hWnd;
      }
      return true;
    }, IntPtr.Zero);

    return bestHwnd;
  }

  private static void SyncLeagueState() {
    long now = Environment.TickCount;
    if (unchecked(now - _leagueSyncTick) < 300) return;
    _leagueSyncTick = now;

    RefreshExeCache();
    uint gPid = 0;
    uint cPid = 0;
    foreach (var kv in _exeByPid) {
      string low = (kv.Value ?? string.Empty).ToLowerInvariant();
      if (low == "league of legends.exe") gPid = kv.Key;
      else if ((low == "leagueclientux.exe" || low == "leagueclient.exe") && cPid == 0) cPid = kv.Key;
    }
    _gamePid = gPid;
    _clientPid = cPid;

    IntPtr match = FindGameWindow();
    bool alive = false;
    if (match != IntPtr.Zero && gPid != 0) {
      RECT rc;
      if (GetWindowRect(match, out rc)) {
        int w = rc.right - rc.left;
        int h = rc.bottom - rc.top;
        alive = w >= 1280 && h >= 720;
      }
    }
    Interlocked.Exchange(ref _matchHwnd, match.ToInt64());
    _matchAlive = alive;

    if (alive != _lastEmitMatch) {
      _lastEmitMatch = alive;
      Emit(new Dictionary<string, object> {
        { "event", "matchStatus" },
        { "alive", alive },
        { "gameHwnd", match.ToInt64().ToString() }
      });
    }
  }

  private static bool IsPttKey(uint vk, uint flags) {
    int target = _pttVk;
    if (target == 0) return false;
    if ((int)vk == target) return true;
    if (target == (int)VK_RMENU && vk == VK_MENU && (flags & LLKHF_EXTENDED) != 0) {
      return true;
    }
    return false;
  }

  private static bool IsRawPttKey(RAWKEYBOARD kb) {
    int target = _pttVk;
    if (target == 0) return false;
    if (kb.VKey == target) return true;
    if (target == (int)VK_RMENU && kb.VKey == VK_MENU && (kb.Flags & RI_KEY_E0) != 0) {
      return true;
    }
    return false;
  }

  private static bool IsRshift(uint vk, uint scan) {
    return vk == VK_RSHIFT || (vk == VK_SHIFT && (scan & 0xFF) == VK_RSHIFT_SCAN);
  }

  private static bool IsToggleAllKey(uint vk, uint scan) {
    int target = _toggleAllVk;
    if (target == 0) return false;
    if (target == (int)VK_RSHIFT) {
      return IsRshift(vk, scan);
    }
    return (int)vk == target;
  }

  private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
    try {
      if (nCode >= 0) {
        uint msg = (uint)wParam.ToInt64();
        var info = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
        if ((info.flags & LLKHF_INJECTED) != 0) {
          return CallNextHookEx(_hookHandle, nCode, wParam, lParam);
        }

        if (IsToggleAllKey(info.vkCode, info.scanCode)) {
          if (_imeTyping) {
            return CallNextHookEx(_hookHandle, nCode, wParam, lParam);
          }
          if (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) {
            if (!_toggleAllHeld) {
              _toggleAllHeld = true;
              _toggleAllPending = 1;
            }
            return new IntPtr(1);
          }
          if (msg == WM_KEYUP || msg == WM_SYSKEYUP) {
            _toggleAllHeld = false;
            return new IntPtr(1);
          }
        }

        int pVk = _panelVk;
        if (pVk != 0 && (int)info.vkCode == pVk) {
          if (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) {
            if (!_panelHeld) {
              _panelHeld = true;
              _panelPending = 1;
            }
            return new IntPtr(1);
          }
          if (msg == WM_KEYUP || msg == WM_SYSKEYUP) {
            _panelHeld = false;
            return new IntPtr(1);
          }
        }

        if (IsPttKey(info.vkCode, info.flags)) {
          if (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) {
            _hookPttDown = 1;
          } else if (msg == WM_KEYUP || msg == WM_SYSKEYUP) {
            _hookPttDown = 0;
          }
          // Always pass through so WeType receives the physical push-to-talk key!
          return CallNextHookEx(_hookHandle, nCode, wParam, lParam);
        }
      }
    } catch { }
    return CallNextHookEx(_hookHandle, nCode, wParam, lParam);
  }

  private static IntPtr RawWndProc(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam) {
    if (msg == WM_INPUT) {
      try {
        uint size = 0;
        uint headerSize = (uint)Marshal.SizeOf(typeof(RAWINPUTHEADER));
        GetRawInputData(lParam, RID_HEADER, IntPtr.Zero, ref size, headerSize);
        if (size > 0) {
          IntPtr buf = Marshal.AllocHGlobal((int)size);
          try {
            if (GetRawInputData(lParam, RID_HEADER, buf, ref size, headerSize) != 0xFFFFFFFF) {
              var hdr = (RAWINPUTHEADER)Marshal.PtrToStructure(buf, typeof(RAWINPUTHEADER));
              if (hdr.dwType == RIM_TYPEKEYBOARD) {
                uint fullSize = (uint)Marshal.SizeOf(typeof(RAWINPUT));
                IntPtr rawBuf = Marshal.AllocHGlobal((int)fullSize);
                try {
                  if (GetRawInputData(lParam, RID_INPUT, rawBuf, ref fullSize, headerSize) != 0xFFFFFFFF) {
                    var raw = (RAWINPUT)Marshal.PtrToStructure(rawBuf, typeof(RAWINPUT));
                    if (IsRawPttKey(raw.keyboard)) {
                      if ((raw.keyboard.Flags & RI_KEY_BREAK) != 0) _rawPttDown = 0;
                      else _rawPttDown = 1;
                    }
                  }
                } finally {
                  Marshal.FreeHGlobal(rawBuf);
                }
              }
            }
          } finally {
            Marshal.FreeHGlobal(buf);
          }
        }
      } catch { }
      return IntPtr.Zero;
    }
    return DefWindowProcW(hWnd, msg, wParam, lParam);
  }

  private static void StartHookThread() {
    var thread = new Thread(() => {
      _hookThreadId = GetCurrentThreadId();
      _hookProc = HookCallback;
      IntPtr hMod = GetModuleHandleW(null);
      while (_running && _hookHandle == IntPtr.Zero) {
        _hookHandle = SetWindowsHookExW(WH_KEYBOARD_LL, _hookProc, hMod, 0);
        if (_hookHandle == IntPtr.Zero) {
          Thread.Sleep(2000);
        }
      }
      if (!_running) return;
      MSG msg;
      while (_running && GetMessageW(out msg, IntPtr.Zero, 0, 0)) {
        TranslateMessage(ref msg);
        DispatchMessageW(ref msg);
      }
      if (_hookHandle != IntPtr.Zero) {
        UnhookWindowsHookEx(_hookHandle);
        _hookHandle = IntPtr.Zero;
      }
    });
    thread.IsBackground = true;
    thread.Start();
  }

  private static void StartRawInputThread() {
    var thread = new Thread(() => {
      IntPtr hInst = GetModuleHandleW(null);
      _rawWndProc = RawWndProc;
      string clsName = "AkariVoiceRawInput_" + Process.GetCurrentProcess().Id;
      var wc = new WNDCLASSW {
        lpfnWndProc = _rawWndProc,
        hInstance = hInst,
        lpszClassName = clsName
      };
      RegisterClassW(ref wc);
      _rawHwnd = CreateWindowExW(0, clsName, clsName, 0, 0, 0, 0, 0, IntPtr.Zero, IntPtr.Zero, hInst, IntPtr.Zero);
      if (_rawHwnd == IntPtr.Zero) return;

      var devs = new RAWINPUTDEVICE[1];
      devs[0].usUsagePage = 0x01;
      devs[0].usUsage = 0x06;
      devs[0].dwFlags = RIDEV_INPUTSINK;
      devs[0].hwndTarget = _rawHwnd;
      RegisterRawInputDevices(devs, 1, (uint)Marshal.SizeOf(typeof(RAWINPUTDEVICE)));

      MSG msg;
      while (_running) {
        while (PeekMessageW(out msg, IntPtr.Zero, 0, 0, PM_REMOVE)) {
          if (msg.message == WM_DESTROY) return;
          TranslateMessage(ref msg);
          DispatchMessageW(ref msg);
        }
        Thread.Sleep(5);
      }
      DestroyWindow(_rawHwnd);
      _rawHwnd = IntPtr.Zero;
    });
    thread.IsBackground = true;
    thread.Start();
  }

  private static void EmitToggleAllDebounced() {
    long now = Environment.TickCount;
    long prev = Interlocked.Read(ref _toggleAllLastEmitTick);
    if (prev != 0 && unchecked((int)(now - prev)) < 250) {
      return;
    }
    Interlocked.Exchange(ref _toggleAllLastEmitTick, now);
    Emit(new Dictionary<string, object> { { "event", "toggleAllChat" } });
  }

  private static bool IsBeforeDeadline(int deadline) {
    return unchecked(deadline - Environment.TickCount) > 0;
  }

  private static void StartPollThread() {
    var thread = new Thread(() => {
      while (_running) {
        try {
          SyncLeagueState();

          if (_toggleAllPending != 0) {
            _toggleAllPending = 0;
            EmitToggleAllDebounced();
          }

          int toggleVk = _toggleAllVk;
          if (toggleVk != 0) {
            bool togglePhysDown = (GetAsyncKeyState(toggleVk) & 0x8000) != 0;
            if (!_imeTyping && togglePhysDown && !_toggleAllPhysWasDown) {
              EmitToggleAllDebounced();
            }
            _toggleAllPhysWasDown = togglePhysDown;
          } else {
            _toggleAllPhysWasDown = false;
          }

          if (_panelPending != 0) {
            _panelPending = 0;
            Emit(new Dictionary<string, object> { { "event", "togglePanel" } });
          }

          bool physHeld = _pttVk != 0 && (GetAsyncKeyState(_pttVk) & 0x8000) != 0;
          if (physHeld) {
            _physReleasedTicks = 0;
          } else if (_hookPttDown != 0 || _rawPttDown != 0) {
            _physReleasedTicks++;
            if (_physReleasedTicks >= 3) {
              _hookPttDown = 0;
              _rawPttDown = 0;
              _physReleasedTicks = 0;
            }
          } else {
            _physReleasedTicks = 0;
          }
          bool held = _hookPttDown != 0 || _rawPttDown != 0 || physHeld;

          IntPtr fg = GetForegroundWindow();
          bool inGameCtx = _matchAlive && (IsGameMatchHwnd(fg) || IsOverlayHwnd(fg));
          bool shouldListen = _lastEmitPtt ? held : (_gameOnly ? (held && inGameCtx) : held);

          if (held && !shouldListen && !_dropReported) {
            _dropReported = true;
            Emit(new Dictionary<string, object> {
              { "event", "ptt" },
              { "down", false },
              { "dropped", true },
              { "inGameContext", inGameCtx },
              { "fgHwnd", fg.ToInt64().ToString() },
              { "gameHwnd", Interlocked.Read(ref _matchHwnd).ToString() },
              { "matchAlive", _matchAlive },
              { "clipSeq", GetClipboardSequenceNumber() }
            });
          }
          if (!held) {
            _dropReported = false;
          }

          if (shouldListen != _lastEmitPtt) {
            _lastEmitPtt = shouldListen;
            Emit(new Dictionary<string, object> {
              { "event", "ptt" },
              { "down", shouldListen },
              { "dropped", false },
              { "inGameContext", inGameCtx },
              { "fgHwnd", fg.ToInt64().ToString() },
              { "gameHwnd", Interlocked.Read(ref _matchHwnd).ToString() },
              { "matchAlive", _matchAlive },
              { "clipSeq", GetClipboardSequenceNumber() }
            });
          }
        } catch { }
        Thread.Sleep(20);
      }
    });
    thread.IsBackground = true;
    thread.Start();
  }

  private static bool IsTopmost(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return false;
    return (GetWindowLongPtr64(hWnd, GWL_EXSTYLE).ToInt64() & WS_EX_TOPMOST) != 0;
  }

  private static void DropTopmost(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd) || !IsTopmost(hWnd)) return;
    SetWindowPos(hWnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
  }

  private static void PinTopmost(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return;
    SetWindowPos(hWnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
  }

  private static void SetNoActivate(IntPtr hWnd, bool enabled) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return;
    long rawHwnd = hWnd.ToInt64();
    int targetFlag = enabled ? 1 : 0;
    long currentEx = GetWindowLongPtr64(hWnd, GWL_EXSTYLE).ToInt64();
    bool alreadyHasNoActivate = (currentEx & WS_EX_NOACTIVATE) != 0;
    bool alreadyTool = (currentEx & WS_EX_TOOLWINDOW) != 0;
    bool alreadyNoApp = (currentEx & WS_EX_APPWINDOW) == 0;
    if (
      _lastOverlayHwnd == rawHwnd &&
      _lastOverlayNoActivate == targetFlag &&
      alreadyHasNoActivate == enabled &&
      alreadyTool &&
      alreadyNoApp
    ) {
      return;
    }

    long ex = currentEx;
    if (enabled) {
      ex |= WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST;
      ex &= ~WS_EX_APPWINDOW;
    } else {
      ex &= ~WS_EX_NOACTIVATE;
      ex |= WS_EX_TOOLWINDOW | WS_EX_TOPMOST;
      ex &= ~WS_EX_APPWINDOW;
    }
    SetWindowLongPtr64(hWnd, GWL_EXSTYLE, new IntPtr(ex));
    SetWindowPos(hWnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED);
    _lastOverlayHwnd = rawHwnd;
    _lastOverlayNoActivate = targetFlag;
  }

  private static void DisableWindowIme(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return;
    // Only detach IME on the root overlay window; mutating Chromium child HWNDs cross-process can deadlock the renderer.
    try {
      ImmAssociateContext(hWnd, IntPtr.Zero);
      IntPtr ctx = ImmGetContext(hWnd);
      if (ctx != IntPtr.Zero) {
        ImmSetOpenStatus(ctx, false);
        ImmReleaseContext(hWnd, ctx);
      }
    } catch { }
  }

  private static void DismissImePopups() {
    RefreshExeCache();
    EnumWindows((hWnd, lp) => {
      if (!IsWindowVisible(hWnd)) return true;
      string exe = ExeName(hWnd);
      if (string.IsNullOrEmpty(exe) || !exe.Contains("wetype")) {
        return true;
      }
      RECT rc;
      if (!GetWindowRect(hWnd, out rc)) return true;
      int w = rc.right - rc.left;
      int h = rc.bottom - rc.top;
      if (w > 0 && h > 0 && w <= 900 && h <= 700) {
        ShowWindow(hWnd, SW_HIDE);
      }
      return true;
    }, IntPtr.Zero);

    try {
      IntPtr fg = GetForegroundWindow();
      IntPtr ctx = ImmGetContext(fg);
      if (ctx != IntPtr.Zero) {
        ImmNotifyIME(ctx, 0x15, 4, 0);
        ImmSetOpenStatus(ctx, false);
        ImmReleaseContext(fg, ctx);
      }
    } catch { }
  }

  private static bool EnsureForeground(IntPtr hWnd, int timeoutMs) {
    if (hWnd == IntPtr.Zero || !IsWindow(hWnd)) return false;
    if (GetForegroundWindow() == hWnd) {
      DropTopmost(hWnd);
      return true;
    }
    try { AllowSetForegroundWindow(0xFFFFFFFF); } catch { }
    try { LockSetForegroundWindow(2); } catch { }
    if (IsIconic(hWnd)) ShowWindow(hWnd, SW_RESTORE);
    SetForegroundWindow(hWnd);
    if (GetForegroundWindow() == hWnd) {
      DropTopmost(hWnd);
      return true;
    }
    BringWindowToTop(hWnd);
    SetForegroundWindow(hWnd);
    int deadline = unchecked(Environment.TickCount + timeoutMs);
    while (IsBeforeDeadline(deadline)) {
      if (GetForegroundWindow() == hWnd) {
        DropTopmost(hWnd);
        return true;
      }
      Thread.Sleep(40);
      SetForegroundWindow(hWnd);
    }
    return GetForegroundWindow() == hWnd;
  }

  private static INPUT MakeKeyInput(ushort vk, bool up) {
    uint flags = 0;
    if (ExtendedVks.Contains(vk)) flags |= KEYEVENTF_EXTENDEDKEY;
    if (up) flags |= KEYEVENTF_KEYUP;
    var inp = new INPUT();
    inp.type = INPUT_KEYBOARD;
    inp.u.ki = new KEYBDINPUT {
      wVk = vk,
      wScan = (ushort)MapVirtualKeyW(vk, MAPVK_VK_TO_VSC),
      dwFlags = flags,
      time = 0,
      dwExtraInfo = UIntPtr.Zero
    };
    return inp;
  }

  private static void TapKeys(int[] vks) {
    if (vks == null || vks.Length == 0) return;
    int modsCount = vks.Length - 1;
    var seq = new List<INPUT>(modsCount * 2 + 2);
    for (int i = 0; i < modsCount; i++) seq.Add(MakeKeyInput((ushort)vks[i], false));
    seq.Add(MakeKeyInput((ushort)vks[modsCount], false));
    seq.Add(MakeKeyInput((ushort)vks[modsCount], true));
    for (int i = modsCount - 1; i >= 0; i--) seq.Add(MakeKeyInput((ushort)vks[i], true));
    SendInput((uint)seq.Count, seq.ToArray(), Marshal.SizeOf(typeof(INPUT)));
  }

  private static void ReleaseModifiers() {
    ushort[] mods = new ushort[] { 0xA5, 0xA4, 0x12, 0xA3, 0xA2, 0x11, 0xA1, 0xA0, 0x10, 0x5B, 0x5C };
    var seq = new INPUT[mods.Length];
    for (int i = 0; i < mods.Length; i++) seq[i] = MakeKeyInput(mods[i], true);
    SendInput((uint)seq.Length, seq, Marshal.SizeOf(typeof(INPUT)));
  }

  private static void TypeUnicode(string text) {
    if (string.IsNullOrEmpty(text)) return;
    var seq = new INPUT[text.Length * 2];
    for (int i = 0; i < text.Length; i++) {
      ushort unit = text[i];
      seq[i * 2].type = INPUT_KEYBOARD;
      seq[i * 2].u.ki = new KEYBDINPUT { wVk = 0, wScan = unit, dwFlags = KEYEVENTF_UNICODE, time = 0, dwExtraInfo = UIntPtr.Zero };
      seq[i * 2 + 1].type = INPUT_KEYBOARD;
      seq[i * 2 + 1].u.ki = new KEYBDINPUT { wVk = 0, wScan = unit, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, time = 0, dwExtraInfo = UIntPtr.Zero };
    }
    SendInput((uint)seq.Length, seq, Marshal.SizeOf(typeof(INPUT)));
  }

  private static string ReadClipboardText() {
    for (int attempt = 0; attempt < 3; attempt++) {
      if (OpenClipboard(IntPtr.Zero)) {
        try {
          IntPtr handle = GetClipboardData(CF_UNICODETEXT);
          if (handle == IntPtr.Zero) return string.Empty;
          IntPtr locked = GlobalLock(handle);
          if (locked == IntPtr.Zero) return string.Empty;
          try {
            return (Marshal.PtrToStringUni(locked) ?? string.Empty).Trim();
          } finally {
            GlobalUnlock(handle);
          }
        } finally {
          CloseClipboard();
        }
      }
      Thread.Sleep(15);
    }
    return string.Empty;
  }

  private static bool WriteClipboardText(string text) {
    string payload = text ?? string.Empty;
    byte[] bytes = Encoding.Unicode.GetBytes(payload + "\\0");
    for (int attempt = 0; attempt < 3; attempt++) {
      if (OpenClipboard(IntPtr.Zero)) {
        try {
          EmptyClipboard();
          IntPtr hMem = GlobalAlloc(GMEM_MOVEABLE, (UIntPtr)bytes.Length);
          if (hMem == IntPtr.Zero) return false;
          IntPtr locked = GlobalLock(hMem);
          if (locked == IntPtr.Zero) {
            GlobalFree(hMem);
            return false;
          }
          Marshal.Copy(bytes, 0, locked, bytes.Length);
          GlobalUnlock(hMem);
          if (SetClipboardData(CF_UNICODETEXT, hMem) == IntPtr.Zero) {
            GlobalFree(hMem);
            return false;
          }
          return true;
        } finally {
          CloseClipboard();
        }
      }
      Thread.Sleep(15);
    }
    return false;
  }

  private static long ParseHwnd(Dictionary<string, object> msg, string key) {
    if (!msg.ContainsKey(key) || msg[key] == null) return 0;
    long value;
    return long.TryParse(msg[key].ToString(), out value) ? value : 0;
  }

  private static int[] ParseIntArray(Dictionary<string, object> msg, string key) {
    if (!msg.ContainsKey(key) || msg[key] == null) return new int[0];
    var list = msg[key] as System.Collections.ArrayList;
    if (list == null) return new int[0];
    var result = new int[list.Count];
    for (int i = 0; i < list.Count; i++) result[i] = Convert.ToInt32(list[i]);
    return result;
  }

  private static Dictionary<string, object> HandleCommand(Dictionary<string, object> msg) {
    string cmd = msg.ContainsKey("cmd") ? Convert.ToString(msg["cmd"]) : string.Empty;
    var res = new Dictionary<string, object> { { "ok", true } };

    if (cmd == "ping") {
      res["pong"] = true;
      res["hookAlive"] = _hookHandle != IntPtr.Zero;
      res["rawAlive"] = _rawHwnd != IntPtr.Zero;
      return res;
    }

    if (cmd == "configure") {
      if (msg.ContainsKey("pttVk")) _pttVk = Convert.ToInt32(msg["pttVk"]);
      if (msg.ContainsKey("toggleAllVk")) _toggleAllVk = Convert.ToInt32(msg["toggleAllVk"]);
      if (msg.ContainsKey("panelVk")) _panelVk = Convert.ToInt32(msg["panelVk"]);
      if (msg.ContainsKey("gameOnly")) _gameOnly = Convert.ToBoolean(msg["gameOnly"]);
      if (msg.ContainsKey("imeTyping")) _imeTyping = Convert.ToBoolean(msg["imeTyping"]);
      if (msg.ContainsKey("overlayHwnd")) Interlocked.Exchange(ref _overlayHwnd, ParseHwnd(msg, "overlayHwnd"));
      if (msg.ContainsKey("keywords") && msg["keywords"] is System.Collections.ArrayList) {
        var arr = (System.Collections.ArrayList)msg["keywords"];
        var kws = new List<string>();
        foreach (var item in arr) {
          string s = Convert.ToString(item);
          if (!string.IsNullOrWhiteSpace(s)) kws.Add(s.Trim());
        }
        lock (ConfigLock) { _keywords = kws.ToArray(); }
      }
      return res;
    }

    if (cmd == "getWindowTitles") {
      var titles = new List<string>();
      long[] hwnds = new long[] { ParseHwnd(msg, "prevHwnd"), ParseHwnd(msg, "gameHwnd"), GetForegroundWindow().ToInt64() };
      foreach (var raw in hwnds) {
        if (raw == 0) continue;
        string t = WinTitle(new IntPtr(raw)).Trim();
        if (!string.IsNullOrEmpty(t) && !titles.Contains(t)) titles.Add(t);
      }
      res["titles"] = titles;
      return res;
    }

    if (cmd == "readClipboard") {
      res["seq"] = GetClipboardSequenceNumber();
      res["text"] = ReadClipboardText();
      return res;
    }

    if (cmd == "writeClipboard") {
      string text = msg.ContainsKey("text") ? Convert.ToString(msg["text"]) : string.Empty;
      res["ok"] = WriteClipboardText(text);
      return res;
    }

    if (cmd == "armFocus") {
      IntPtr ov = new IntPtr(ParseHwnd(msg, "overlayHwnd"));
      bool steal = msg.ContainsKey("stealFocus") && Convert.ToBoolean(msg["stealFocus"]);
      if (ov != IntPtr.Zero) {
        SetNoActivate(ov, !steal);
        PinTopmost(ov);
        DisableWindowIme(ov);
        if (steal) {
          BringWindowToTop(ov);
          EnsureForeground(ov, 180);
          DisableWindowIme(ov);
        }
      }
      return res;
    }

    if (cmd == "disarmFocus") {
      IntPtr ov = new IntPtr(ParseHwnd(msg, "overlayHwnd"));
      if (ov != IntPtr.Zero) {
        SetNoActivate(ov, true);
        DisableWindowIme(ov);
        PinTopmost(ov);
      }
      return res;
    }

    if (cmd == "dismissImePopups") {
      DismissImePopups();
      return res;
    }

    if (cmd == "releaseModifiers") {
      ReleaseModifiers();
      return res;
    }

    if (cmd == "dropTopmost") {
      DropTopmost(new IntPtr(ParseHwnd(msg, "hwnd")));
      return res;
    }

    if (cmd == "pinTopmost") {
      PinTopmost(new IntPtr(ParseHwnd(msg, "hwnd")));
      return res;
    }

    if (cmd == "sendGameChat") {
      IntPtr target = new IntPtr(ParseHwnd(msg, "hwnd"));
      int[] openKeys = ParseIntArray(msg, "openKeys");
      string text = msg.ContainsKey("text") ? Convert.ToString(msg["text"]) : string.Empty;
      if (target == IntPtr.Zero || !IsWindow(target) || !IsGameMatchHwnd(target)) {
        res["ok"] = false;
        res["focused"] = false;
        res["error"] = "no-game-window";
        return res;
      }
      bool focused = EnsureForeground(target, 350);
      if (!focused || !IsGameMatchHwnd(GetForegroundWindow())) {
        DropTopmost(target);
        res["ok"] = false;
        res["focused"] = false;
        res["error"] = "not-in-game-foreground";
        return res;
      }
      ReleaseModifiers();
      Thread.Sleep(50);
      if (!string.IsNullOrEmpty(text)) {
        TapKeys(openKeys.Length > 0 ? openKeys : new int[] { 0x0D });
        Thread.Sleep(220);
        DismissImePopups();
        if (!IsGameMatchHwnd(GetForegroundWindow())) {
          DropTopmost(target);
          res["ok"] = false;
          res["focused"] = false;
          res["error"] = "lost-game-foreground";
          return res;
        }
        TapKeys(new int[] { 0x11, 0x41 });
        Thread.Sleep(20);
        TapKeys(new int[] { 0x08 });
        Thread.Sleep(20);
        TypeUnicode(text);
        Thread.Sleep(50);
        TapKeys(new int[] { 0x0D });
      }
      DropTopmost(target);
      res["focused"] = focused;
      return res;
    }

    if (cmd == "pasteDesktop") {
      IntPtr target = new IntPtr(ParseHwnd(msg, "hwnd"));
      string text = msg.ContainsKey("text") ? Convert.ToString(msg["text"]) : string.Empty;
      WriteClipboardText(text);
      bool canPaste = target != IntPtr.Zero && IsWindow(target) && !IsOverlayHwnd(target) && !IsRiotHwnd(target);
      if (!canPaste) {
        res["pasted"] = false;
        return res;
      }
      ReleaseModifiers();
      Thread.Sleep(50);
      EnsureForeground(target, 250);
      Thread.Sleep(80);
      ReleaseModifiers();
      TapKeys(new int[] { 0x11, 0x56 });
      res["pasted"] = true;
      return res;
    }

    if (cmd == "shutdown") {
      _running = false;
      if (_hookThreadId != 0) PostThreadMessageW(_hookThreadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
      return res;
    }

    res["ok"] = false;
    res["error"] = "unknown-command:" + cmd;
    return res;
  }

  public static void Run() {
    _running = true;
    StartHookThread();
    StartRawInputThread();
    StartPollThread();

    Emit(new Dictionary<string, object> {
      { "event", "ready" },
      { "isAdmin", IsElevated() }
    });

    string line;
    while (_running && (line = Console.In.ReadLine()) != null) {
      line = line.Trim();
      if (line.Length == 0) continue;
      object id = null;
      try {
        var msg = Json.Deserialize<Dictionary<string, object>>(line);
        if (msg == null) continue;
        if (msg.ContainsKey("id")) id = msg["id"];
        var reply = HandleCommand(msg);
        if (id != null) reply["id"] = id;
        Emit(reply);
      } catch (Exception ex) {
        var err = new Dictionary<string, object> {
          { "ok", false },
          { "error", ex.Message }
        };
        if (id != null) err["id"] = id;
        Emit(err);
      }
    }

    _running = false;
    _hookPttDown = 0;
    _rawPttDown = 0;
    if (_hookThreadId != 0) {
      PostThreadMessageW(_hookThreadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
    }
    Thread.Sleep(50);
  }
}
"@

[AkariVoiceBridge]::Run()
`
}
