# 0061: The Windows taskbar button shows what waits (E-025, enhancements rank 25)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

The Mac's Dock marks Codehouse when a decision waits; on Windows only the tray icon changed and the button flashed
once. A glance at the taskbar should say whether anything needs you.

## Decision

- **A count only**: the taskbar button carries a small round overlay with the number of requests waiting (1 to 9, then
  9+), cleared at none, in the system's highlight colours so it follows high contrast. Never what is waiting: the
  taskbar can be mirrored or seen over a shoulder.
- **A moving bar** on the button while a Max approval session is working by itself (indeterminate progress).
- **How**: the page tells the window ("badge:N", "progress:on", "progress:off") only when what it shows changes; the
  window (`packaging/Taskbar.cs`, through the Windows shell's ITaskbarList3) draws it. Anything else is ignored, and a
  failure leaves the button as it was. The Mac's window ignores these messages and keeps its Dock badge.
- **Choices taken, for the owner to confirm**: the Mac's Dock still shows "!" rather than the count (the Mac side may
  read "badge:N" too, if wanted: its look leads, O37); no progress for goal runs yet (none reports a turn's progress).

## Consequences

- Platform code stays in its own file (`packaging/Taskbar.cs`); the page's side is shared and tested on either machine.
- Tests: `apps/host/test/taskbar-win.test.ts` (compiles Taskbar.cs with Windows' compiler and runs it; skipped on the
  Mac), `apps/web/test/taskbar.test.ts`. The whole Codehouse.exe is built by `npm run package:check` before a release.
