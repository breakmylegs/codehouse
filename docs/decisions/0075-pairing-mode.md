# 0075: Pairing with a session's worktree (E-039, enhancements rank 39)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

A session in a worktree works in a folder of its own, so your editor, dev server and debugger, open on your own
checkout, do not see its work until it is merged.

## Decision

- **Pair with this session** on a worktree in the Worktrees panel puts your own checkout (the repository the worktree
  was made from) on the worktree's commit, detached (git lets only one checkout hold a branch), and mirrors every file
  the session changes, adds or deletes there, every second and a half. When the session commits, your checkout moves to
  the new commit. **Stop pairing** takes the mirrored edits away and puts your branch back.
- **Only a clean checkout pairs**: one with changes not committed is refused, so nothing of yours is mixed in. One
  checkout pairs with one session at a time. Refused while a session works in your checkout (the edits would reach
  it), and while pairing a worktree cannot be removed or merged back.
- **One way**: the session's edits reach your checkout, yours never reach the session. A file you change while pairing
  (it is neither as Codehouse wrote it nor as git has it) is yours from then on: never overwritten, never taken away,
  and listed. When you changed files, Stop pairing leaves your checkout on the session's commit and says so.
- **Git from the desktop only**: admin API, no shell, every path kept inside the checkout and out of `.git`. Starting
  and stopping are recorded in the audit log first (`pairing-started`, `pairing-stopped`); when that fails nothing
  changes.
- Kept in `pairing.json`, so mirroring carries on after a restart.
- **Choices taken, for the owner to confirm**: one way rather than both ways (Sculptor syncs both); a poll every 1.5
  seconds rather than a file watcher.

## Consequences

- No invariant is touched: the session's own tool calls are unchanged; the mirroring is a Codehouse action on your
  checkout, which you start. Tests: `apps/host/test/pairing.test.ts`, `apps/web/test/worktree-pairing.test.tsx`.
