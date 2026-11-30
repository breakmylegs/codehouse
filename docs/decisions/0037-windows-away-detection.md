# 0037: Away detection on Windows (E-002, enhancements rank 2, first part)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them").

## Context

The owner, 18 Nov, for the Mac: "only get push notifications on relay if I am not active here, or I am active here but
haven't responded for 2 minutes". The escalation ladder (broker.ts) asks `away()` when it is set to tell the phone and
push channels only when nobody is here; only the Mac had it (away-mac.ts), so on Windows the ladder always waited.
`docs/plan/enhancements-50.md` ranks this second.

## Decision

- **`away-windows.ts`**: a Windows PowerShell child asks Windows how long since the last keyboard or mouse input
  (GetLastInputInfo against the tick count) and whether the lock screen is up (LogonUI runs only while it shows). Away
  while locked, or after 2 minutes without input, as on the Mac. Read only.
- **Unreadable counts as here**, so the ladder still waits: being thought away only tells the phone sooner; it never
  decides anything.
- bootstrap.ts gives it to the broker on Windows, as it gives the Mac's on a Mac.

## Not now

- **Actionable Windows notifications** (Deny and Open on a toast, the rank's second half): they need a WinRT
  notification helper in the window app, a packaging change made with the update end-to-end check; next.

## Consequences

- Tests: `apps/host/test/away-windows.test.ts` (the answer read, away while locked or after 2 minutes, here when
  unreadable, and a real query to Windows on Windows). Four breaks, all caught.
