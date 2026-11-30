import { execFile } from "node:child_process"

// E-002 (enhancements, 30 Nov): the Mac's away detection (away-mac.ts, owner 18 Nov: "only get push notifications on
// relay if I am not active here, or I am active here but haven't responded for 2 minutes") on Windows too. Whether
// anyone is using this PC, for the escalation ladder (broker.ts): away, the phone and the push channels are told at
// once; here, they wait as the ladder says. bootstrap.ts chooses it on Windows.

/** No keyboard or mouse for this long is away, as on the Mac. */
export const AWAY_AFTER_MS = 2 * 60_000

/**
 * Windows PowerShell asks Windows how long since the last input (GetLastInputInfo, against the tick count) and whether
 * the lock screen is up (LogonUI runs only while it shows). It prints "<idle ms> <locked>". Read only.
 */
export const IDLE_PS = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class CodehIdle {
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO i);
  public static long IdleMs() {
    var i = new LASTINPUTINFO(); i.cbSize = (uint)Marshal.SizeOf(i);
    if (!GetLastInputInfo(ref i)) return -1;
    return (long)(unchecked((uint)Environment.TickCount - i.dwTime));
  }
}
'@
$locked = [bool](Get-Process -Name LogonUI -ErrorAction SilentlyContinue)
"$([CodehIdle]::IdleMs()) $locked"
`

/** The PowerShell's answer: idle milliseconds and whether the screen is locked, or undefined when unreadable. */
export function parseWinIdle(out: string): { idleMs: number; locked: boolean } | undefined {
  const m = /(-?\d+)\s+(True|False)/i.exec(out)
  if (!m) return undefined
  const idleMs = Number(m[1])
  if (!Number.isFinite(idleMs) || idleMs < 0) return undefined
  return { idleMs, locked: m[2]!.toLowerCase() === "true" }
}

type Run = (file: string, args: string[]) => Promise<string>
const run: Run = (file, args) =>
  new Promise((resolve, reject) =>
    execFile(file, args, { timeout: 15_000, windowsHide: true }, (err, out) => (err ? reject(err) : resolve(String(out)))),
  )

/**
 * True while the screen is locked, or when nobody has used the PC for AWAY_AFTER_MS. Unreadable counts as here, so the
 * ladder still waits: being thought away only tells the phone sooner, never decides anything.
 */
export function windowsAway(query: Run = run): () => Promise<boolean> {
  return () =>
    query("powershell", ["-NoProfile", "-NonInteractive", "-Command", IDLE_PS])
      .then((out) => {
        const r = parseWinIdle(out)
        return r ? r.locked || r.idleMs >= AWAY_AFTER_MS : false
      })
      .catch(() => false)
}
