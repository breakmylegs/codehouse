# 0056: A predicted merge conflict shown file by file, and the session asked to resolve it (E-020, rank 20)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

Running many sessions in worktrees makes conflicts routine. E-051 predicts them (merge-tree in git's object store) and
tells the sessions, but left the fix to you with only a list of files.

## Decision

- **The session's menu, Merge conflicts**: the conflicts E-051 last found for this session's worktree, each with its
  files. A file opens as two diffs from where the branches last agreed (their merge base): what this branch changed,
  and what the other changed, with E-013's word marks. Read from git's objects only (`merge-base`, `cat-file`): no
  working tree, index or branch is touched, nothing is merged. A file over 1 MB is left to your own merge tool.
- **Ask this session to resolve** puts a request in the session's prompt box: merge the other branch in, resolve each
  conflict keeping what both sides meant, say where it had to choose, run the project's tests and report, and not commit
  until you say. You read and send it; its edits go through the floor and the Approver as usual; nothing commits by
  itself.
- **Choices taken, for the owner to confirm**: two diffs from the base rather than three columns side by side (they read
  on a narrow window and say what each side did); the request is put in the box, never sent by itself; a merge that has
  already stopped in a working tree is not read here yet (its markers are in the files, which the Changes pane shows).

## Consequences

- No invariant is touched. Tests: `apps/host/test/conflict-views.test.ts`, `apps/web/test/conflict-panel.test.tsx`;
  regression `apps/host/test/conflict-check.test.ts`.
