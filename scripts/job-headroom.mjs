// O60 (owner, 27 Nov): how much memory this run has. A Codehouse session runs everything inside its Windows job object
// (Codehouse-Limits.exe), whose cap covers the whole tree: a release's npm, tsx, the test runner and each test process
// all count against it. At Low (2 GB) a release crashed halfway (V8 "Fatal process out of memory: Zone"). This finds the
// Codehouse job this process is in. 28 Nov: a run from the Bash tool is in the session's job (2048 MB at Low), while the
// PowerShell tool's processes break away. Asking with the null handle is not enough: Node puts each child in a job of
// its own (libuv's), nested inside the session's, and the null handle answers for the innermost. So a Windows PowerShell
// child opens the session's job by name (GATEHOUSE_JOB, or each Local\Codehouse-* job in this logon session, the name
// sessions.ts gives it), for query only, keeps the one it is in, reads that job's cap and adds up what the job's
// processes use now. It only reads; it never
// changes or leaves the job. Outside a Codehouse session, or not on Windows: no job, nothing to check.
import { execFileSync } from "node:child_process"

/** The levels and their memory, as apps/host/src/limits.ts has them, smallest first. */
export const LEVEL_MB = [
  ["lowest", 1024],
  ["low", 2048],
  ["medium", 4096],
  ["higher", 8192],
  ["high", 0],
]
export const LEVEL_NAME = { lowest: "Lowest", low: "Low", medium: "Medium", higher: "Higher", high: "High (no cap)" }

/** The level a cap is (0: High, no cap). */
export const levelOf = (mb) => (LEVEL_MB.find(([, m]) => m === mb) ?? ["custom", mb])[0]

/** The smallest level whose cap leaves `needMb` free beside what is used now outside this run. */
export function levelFor(needMb, usedMb) {
  for (const [name, mb] of LEVEL_MB) if (mb === 0 || mb - usedMb >= needMb) return name
  return "high"
}

const PS = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class CodehJob {
  [StructLayout(LayoutKind.Sequential)] public struct BASIC { public long a, b; public uint LimitFlags; public UIntPtr c, d; public uint e; public UIntPtr f; public uint g, h; }
  [StructLayout(LayoutKind.Sequential)] public struct IO { public ulong a, b, c, d, e, f; }
  [StructLayout(LayoutKind.Sequential)] public struct EXT { public BASIC Basic; public IO Io; public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed; }
  [StructLayout(LayoutKind.Sequential)] struct US { public ushort Length, MaximumLength; public IntPtr Buffer; }
  [StructLayout(LayoutKind.Sequential)] struct OA { public int Length; public IntPtr RootDirectory; public IntPtr ObjectName; public uint Attributes; public IntPtr SecurityDescriptor, SecurityQualityOfService; }
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool QueryInformationJobObject(IntPtr job, int cls, out EXT info, int len, IntPtr ret);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr job, int cls, IntPtr info, int len, IntPtr ret);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr OpenJobObjectW(uint access, bool inherit, string name);
  [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr proc, IntPtr job, out bool result);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] static extern bool ProcessIdToSessionId(uint pid, out uint session);
  [DllImport("kernel32.dll")] static extern uint GetCurrentProcessId();
  [DllImport("ntdll.dll")] static extern int NtOpenDirectoryObject(out IntPtr h, uint access, ref OA oa);
  [DllImport("ntdll.dll")] static extern int NtQueryDirectoryObject(IntPtr h, IntPtr buf, int len, bool single, bool restart, ref uint ctx, out uint ret);
  const uint QUERY = 0x0004, DIR_QUERY = 0x0001;
  // Codehouse names each session's job Local\Codehouse-<id>. The ones in this Windows session's namespace.
  static List<string> Names() {
    var r = new List<string>(); uint sid; ProcessIdToSessionId(GetCurrentProcessId(), out sid);
    string path = sid == 0 ? @"\BaseNamedObjects" : @"\Sessions\" + sid + @"\BaseNamedObjects";
    IntPtr p = Marshal.StringToHGlobalUni(path); US us = new US { Length = (ushort)(path.Length * 2), MaximumLength = (ushort)(path.Length * 2 + 2), Buffer = p };
    IntPtr pus = Marshal.AllocHGlobal(Marshal.SizeOf(us)); Marshal.StructureToPtr(us, pus, false);
    OA oa = new OA { Length = Marshal.SizeOf(typeof(OA)), ObjectName = pus, Attributes = 0x40 };
    IntPtr dir; IntPtr buf = Marshal.AllocHGlobal(65536);
    try {
      if (NtOpenDirectoryObject(out dir, DIR_QUERY, ref oa) != 0) return r;
      try {
        uint ctx = 0, ret; bool restart = true;
        while (NtQueryDirectoryObject(dir, buf, 65536, false, restart, ref ctx, out ret) >= 0) {
          restart = false; int stride = IntPtr.Size * 2 * 2; bool any = false;
          for (int i = 0; ; i++) {
            IntPtr e = buf + i * stride; ushort len = (ushort)Marshal.ReadInt16(e); if (len == 0) break; any = true;
            string name = Marshal.PtrToStringUni(Marshal.ReadIntPtr(e, IntPtr.Size), len / 2);
            IntPtr t = e + IntPtr.Size * 2; string type = Marshal.PtrToStringUni(Marshal.ReadIntPtr(t, IntPtr.Size), (ushort)Marshal.ReadInt16(t) / 2);
            if (type == "Job" && name.StartsWith("Codehouse-")) r.Add(@"Local\" + name);
          }
          if (!any) break;
        }
      } finally { CloseHandle(dir); }
    } finally { Marshal.FreeHGlobal(buf); Marshal.FreeHGlobal(pus); Marshal.FreeHGlobal(p); }
    return r;
  }
  // Every Codehouse job this process is in, opened for query only (a session's job, and a test's job inside it). A named
  // hint (GATEHOUSE_JOB) is tried first.
  public static IntPtr[] Find(string hint) {
    var names = Names(); if (!string.IsNullOrEmpty(hint)) names.Insert(0, hint);
    var seen = new HashSet<string>(); var r = new List<IntPtr>();
    foreach (string n in names) {
      if (!seen.Add(n)) continue;
      IntPtr j = OpenJobObjectW(QUERY, false, n); if (j == IntPtr.Zero) continue;
      bool inIt; if (IsProcessInJob(GetCurrentProcess(), j, out inIt) && inIt) r.Add(j); else CloseHandle(j);
    }
    return r.ToArray();
  }
  public static uint[] Pids(IntPtr job) {
    int n = 4096; int size = 8 + n * IntPtr.Size; IntPtr buf = Marshal.AllocHGlobal(size);
    try {
      if (!QueryInformationJobObject(job, 3, buf, size, IntPtr.Zero)) return new uint[0];
      int count = Marshal.ReadInt32(buf, 4); uint[] r = new uint[count];
      for (int i = 0; i < count; i++) r[i] = (uint)Marshal.ReadIntPtr(buf, 8 + i * IntPtr.Size).ToInt64();
      return r;
    } finally { Marshal.FreeHGlobal(buf); }
  }
}
'@
$jobs = [CodehJob]::Find($env:GATEHOUSE_JOB)
if (-not $jobs.Count) { '{"inJob":false}'; exit 0 }
$procs = $null
$best = $null
$all = @()
foreach ($job in $jobs) {
  $e = New-Object CodehJob+EXT
  if (-not [CodehJob]::QueryInformationJobObject($job, 9, [ref]$e, [Runtime.InteropServices.Marshal]::SizeOf($e), [IntPtr]::Zero)) { continue }
  # JOB_OBJECT_LIMIT_JOB_MEMORY: a cap on the whole job; without it, no cap.
  $limitMb = if (($e.Basic.LimitFlags -band 0x200) -ne 0) { [math]::Floor([double]$e.JobMemoryLimit.ToUInt64() / 1MB) } else { 0 }
  $pids = [CodehJob]::Pids($job)
  $used = [long]0
  if ($pids.Count) {
    if ($null -eq $procs) { $procs = Get-CimInstance Win32_Process }
    $set = @{}; foreach ($p in $pids) { $set[[int]$p] = $true }
    foreach ($q in $procs) { if ($set[[int]$q.ProcessId] -and [int]$q.ProcessId -ne $PID) { $used += [long]$q.PrivatePageCount } }
  }
  $it = @{ inJob = $true; job = "this session's job"; limitMb = $limitMb; usedMb = [math]::Floor($used / 1MB); peakMb = [math]::Floor([double]$e.PeakJobMemoryUsed.ToUInt64() / 1MB); processes = $pids.Count }
  $all += @{ limitMb = $limitMb; usedMb = $it.usedMb }
  # The job with the least room is the one that ends the run (no cap: room without end).
  $room = if ($limitMb -eq 0) { [double]::MaxValue } else { $limitMb - $it.usedMb }
  if ($null -eq $best -or $room -lt $best.room) { $best = @{ room = $room; it = $it } }
}
if ($null -eq $best) { '{"inJob":false}'; exit 0 }
$best.it.jobs = $all
$best.it | ConvertTo-Json -Compress -Depth 4
`

/** This process's job: its cap (0: none) and what its tree uses now, in MB. Undefined when not in a Codehouse job. */
export function jobHeadroom(pid = process.pid, run = execFileSync) {
  if (process.platform !== "win32") return undefined
  let out
  try {
    // Windows PowerShell: PowerShell 7 starts outside the session's job (28 Nov), so it would see no job at all.
    out = run("powershell", ["-NoProfile", "-NonInteractive", "-Command", PS, String(pid)], { encoding: "utf8", windowsHide: true, timeout: 60_000 })
  } catch {
    try {
      out = run("pwsh", ["-NoProfile", "-NonInteractive", "-Command", PS, String(pid)], { encoding: "utf8", windowsHide: true, timeout: 60_000 })
    } catch {
      return undefined
    }
  }
  const line = String(out)
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith("{"))
  if (!line) return undefined
  const j = JSON.parse(line)
  if (!j.inJob) return undefined
  return { job: j.job, limitMb: Number(j.limitMb), usedMb: Number(j.usedMb), ...(j.peakMb != null ? { peakMb: Number(j.peakMb) } : {}),
    // Every Codehouse job it is in (a session's, and a test's inside it), tightest or not.
    jobs: Array.isArray(j.jobs) ? j.jobs.map((x) => ({ limitMb: Number(x.limitMb), usedMb: Number(x.usedMb) })) : [],
  }
}

/**
 * Whether a run needing `needMb` fits here. Not in a job, or a job without a cap: it fits. Otherwise the message names
 * the level it needs (the smallest that leaves that much beside what the tree uses now).
 */
export function fits(needMb, h) {
  if (!h || h.limitMb === 0) return { ok: true }
  const free = h.limitMb - h.usedMb
  if (free >= needMb) return { ok: true, free }
  const now = levelOf(h.limitMb)
  const need = levelFor(needMb, h.usedMb)
  return {
    ok: false,
    free,
    message: `This session runs at ${LEVEL_NAME[now] ?? `${h.limitMb} MB`} (${h.limitMb} MB for everything it runs, ${h.usedMb} MB in use), and this needs about ${needMb} MB free, so it would run out of memory partway. Raise the session to ${LEVEL_NAME[need]} for it: the session can ask with the Companion tool raise_resources, which asks you on an approval card, or choose the level on the session's Details.`,
  }
}
