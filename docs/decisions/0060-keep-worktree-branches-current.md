# 0060: Keep worktree branches current (E-024, enhancements rank 24)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

Long-running parallel branches drift from the branch they came from and then conflict; small rebases are cheap.
Codehouse rebased only in its pull request actions, and fast-forwarded only the main checkout (T-083).

## Decision

- **Told, not done**: at the end of a turn, a session whose worktree is clean and whose base has moved on is told so
  once for each state ("feature is 3 commits behind main"), with where to bring it up to date. Nothing is rebased by
  itself.
- **Bring it up to date** (the session's menu, Merge conflicts): rebases the branch onto its base, runs the project's
  tests (the same command E-009 and E-044 use), and puts it back where it was (`git reset --hard` to the commit it was
  at) if they fail or are not run. A rebase that stops is aborted, and the conflict is left to the session (E-020).
- **Never with work that is not committed**: a worktree with any change, tracked or untracked, is left as it is.
- **Each command a Codehouse action**: judged by your rules as the same command from the session would be, on the card
  when it asks, without credentials, recorded with its outcome. Changed at the computer only (refused through CNW).
- **Choices taken, for the owner to confirm**: no per-project "do it by itself" yet (the rank allowed it; safety first,
  it waits for your say); the tests at the medium resource level.

## Consequences

- No invariant is touched. Tests: `apps/host/test/branch-current.test.ts`; regression `apps/web/test/conflict-panel.test.tsx`.
