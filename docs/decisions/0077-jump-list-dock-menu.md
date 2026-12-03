# 0077: The jump list and the Dock menu (E-041, enhancements rank 41)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Common work (a new session, the next decision, stopping the sessions at work) needed the window opened first.

## Decision

- Right-click on the taskbar button (Windows' jump list, `packaging/JumpList.cs`) or on the Dock icon (the Mac's Dock
  menu, `applicationDockMenu` in `AppDelegate.swift`): **New session**, **Open the next decision**, **Pause every
  session**, then **Recent folders** (a new session there, as `Codehouse.exe <folder>` or a folder from the Finder does)
  and **Launch profiles**.
- The page sends both the same `jumplist:` message (lines of kind, value and name), at start and every ten minutes,
  from the conversations' history and the launch profiles. Both windows check it the same way: a folder must be a full
  path that is a folder (Windows also refuses a quote, which could become another argument, and a network share); a
  profile id letters, digits, `_` and `-`; names 80 characters at most with no control characters; eight of each.
- An item comes back to the page as a `menu:` action (`Codehouse.exe --menu new|next|pause|profile:<id>` on Windows,
  handed on by the running copy as a folder or link is). Each window and the page accept only those four.
- **Nothing in the menu can allow.** Pause every session interrupts the sessions at work only after you confirm in the
  window (a toast with Interrupt); a profile starts as its Start button does, and one with blanks shows them first.
  Open the next decision only opens it.
- Menu wording follows each platform's capitalisation (New session on Windows, New Session on the Mac).
- **Choices taken, for the owner to confirm**: Pause every session means Interrupt (Codehouse has no paused state for a
  session); the recent folders are those of your recent conversations, archived ones left out.

## Consequences

- No invariant is touched. Tests: `apps/host/test/jumplist-win.test.ts` (the C# built and run),
  `apps/host/test/dock-menu-mac.test.ts` (the Swift built and run, on a Mac), `apps/web/test/jump-list.test.ts`,
  `apps/web/test/jump-list-profile.test.tsx`. The Mac side was written on Windows and is gated on the Mac after the
  merge (the two-machines rule).
