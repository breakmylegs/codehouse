# 0048: A new worktree set up the way you set it up by hand (E-012, enhancements rank 12)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

A fresh worktree usually cannot run until it is set up (dependencies installed, a local settings file copied in), which
wastes the first turns of every parallel session. T-091 gave each project actions of your own, a Setup kind among
them, run by your click; a repository's own actions (`.codehouse/actions.json`) are someone else's words and never run
by themselves. `docs/plan/enhancements-50.md` ranks this twelfth.

## Decision

- **Yours, kept in Codehouse's settings by project** (`worktreeSetup`, a key of its own so an older copy keeps it
  unused): run your Setup actions in each new worktree; untracked files to copy in; a command to run before a worktree
  is removed. Set under your project actions (Edit actions, New worktrees), changed at the computer only and recorded
  first. A session cannot write it: the settings file is in the data folder the floor guards (D-060), so this is no way
  round E-001's guard on code that runs later. A repository's own actions still never run by themselves.
- **Copied by Codehouse**, never read by a session, so a copied secret stays out of every transcript: only a relative
  path inside the repository, a file that is there, at most 5 MB, never over a file already in the worktree, never
  through a link out of the repository.
- **Each command a Codehouse action**: judged by the rules exactly as the same command from the session would be (a deny
  refused, an ask on the card), without credentials, at the session's resource level, recorded with its outcome. A step
  that fails, or is refused, stops the rest.
- **Only a worktree made just now** is set up, never one a session is brought back in after a restart. What it did is a
  notice in the session.
- **Teardown before removal**: run in the worktree first, reported with the removal, which goes ahead whatever it did.
- **Choices taken, for the owner to confirm**: no database seeding step of its own (a Setup action can do it); a failed
  teardown does not stop the removal.

## Consequences

- Tests: `apps/host/test/worktree-setup.test.ts`; regression `apps/host/test/worktrees.test.ts`.
