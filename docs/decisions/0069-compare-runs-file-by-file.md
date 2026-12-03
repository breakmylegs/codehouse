# 0069: Two runs compared file by file, and a file taken from one into the other (E-033, enhancements rank 33)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Several runs of one prompt (C-044) each work in a worktree of their own. Two runs are often each right in different
places, but you could only keep one whole run.

## Decision

- **Compare files** on each run's bar: this run beside another of the same prompt. Listed: every file either run
  changed since its branch left the base (committed or not) and the files either added, with whether they now differ;
  a file opens as a diff of the two versions (E-013's diff). Read from the two worktrees, read only.
- **Take this file from run B**: the other run's version replaces this run's (or is added). Codehouse's own write, at the
  computer only (refused through CNW), recorded first (`run_file_taken`, with the file and the other run). Only a path
  inside both worktrees of the same repository; never through a link out; nothing is committed, and the other run is
  left as it is. Keep this one, as before, then keeps the combined run.
- **Choices taken, for the owner to confirm**: a file the other run deleted is not taken as a deletion; files over 1 MB
  are not compared or copied.

## Consequences

- No invariant is touched; the session's own later edits still go through the rules. Tests:
  `apps/host/test/run-compare.test.ts`, `apps/web/test/run-files.test.tsx`; regression `apps/web/test/compare.test.tsx`.
