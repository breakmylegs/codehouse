# 0029: Neighbourhood Watch's computer care (O56, feature 3)

Status: accepted, 29 Nov 2026 (delegated by the owner: "keep going and build out all the backlog").

## Context

The owner, 25 Nov: online and offline history per computer, its Codehouse version, a button to tell an out-of-date
computer to update through its own in-app updater, safe mode and the kill switch from CNW (turning either on one click
and logged, turning either off needing a passkey or a recent sign-in that the computer checks, "so the relay alone
cannot undo a stop"), and sign out everywhere for a person.

Already there: each computer's version and update flag on the board, its connections and drops on Server, Health, and
the kill switch engaged from the computer's window opened through CNW. Found: an owner signed in to CNW could also
re-arm the kill switch that way, with nothing the computer could check.

## Decision

- **The kill switch is re-armed at the computer only.** The Host refuses `rearm` from Neighbourhood Watch
  (`desktop-only`), from any CNW user. CNW can still engage it. A computer cannot check a CNW user's passkey, so the only
  way the relay alone cannot undo a stop is that it cannot undo one at all. Stricter only; listed for the owner.
- **Safe mode is not switched from CNW.** Codehouse starts it only from a doctor check, a start flag or repeated crashes;
  there is no command to switch it, and CNW gets none.
- **Update an out-of-date computer**: under its row on the board, for an owner or an admin, **Get the update ready**
  (the computer's updater downloads and checks the signed update, and it switches when someone there chooses Update) or
  **Update and restart now**, after a confirmation (Codehouse there restarts and its sessions stop until it is back).
  Each is recorded in CNW's audit log. The computer's own updater does the work, signed as now.
- **Sign out everywhere**: on You, for yourself (this device too), and on Server, People, for an owner or admin to sign
  someone out; only an owner signs an owner out. Recorded.

## Consequences

- Threat model T176. Tests: `apps/host/test/cnw-remote.test.ts`, `apps/cnw/test/computer-care.test.ts`,
  `computer-care-page.test.ts`. Six breaks, all caught.
