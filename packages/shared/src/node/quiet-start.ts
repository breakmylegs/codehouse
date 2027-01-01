/**
 * N36 (1 Jan): the Host's stall profile put 86% of its own time in child_process.spawn. On Windows, starting a console
 * program with a hidden console (`windowsHide`) makes a console for it first, about 1.7 s a start on this laptop, and
 * that happens inside spawn, on the event loop. With ten sessions each starting git, PowerShell and helpers, the loop
 * was held for 8 s to 20 s every 20 s, and floor-hook calls missed their deadline (R-466 measured the same for git:
 * 1.9 s hidden, 0.25 s with no console).
 *
 * A program started with no console at all (`detached`, which on Windows is DETACHED_PROCESS) skips that. Only for a
 * program that starts no console program of its own (one would get a window of its own): git's local commands with
 * core.fsmonitor off, PowerShell queries, the Codehouse helpers. Never for a session's Claude Code, whose tools run
 * shells. Elsewhere than Windows nothing changes.
 */
export function quietStart(platform: NodeJS.Platform = process.platform): { detached: true } | { windowsHide: true } {
  return platform === "win32" ? { detached: true } : { windowsHide: true }
}
