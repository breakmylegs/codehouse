# 0039: Notes on a plan, and what changed since the last one (E-005, enhancements rank 5)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices
below taken as the owner's standing rule says, and listed for the owner).

## Context

The plan is the cheapest place to steer a session, but its card offered Approve plan or a deny with one free-text
message. Saying what to change about which step meant retyping the step, and a revised plan gave no sign of what had
changed. `docs/plan/enhancements-50.md` ranks this fifth (sources: Plannotator, Jules' plan editing).

## Decision

- **Notes on parts of the plan** (`PlanReview.tsx`, `lib/planReview.ts`): Add notes to the plan; select text inside
  the plan and choose Comment, Remove or Replace; add an overall note; **Keep planning** sends them as one message that
  quotes each part and asks for a revised plan without starting the work.
- **No new permission path**: Keep planning is a deny with a message, the same command the card's deny already sends,
  so it is audited as before and the plan's full text is in the audit with each request.
- **What changed since the last plan**: the window remembers the last five plans of each session (for its life and a
  reload, in sessionStorage) and a revised plan's card shows the lines added and removed.
- **Writing a note never decides the plan**: the card's keys (Escape denies, Ctrl+Enter approves, letters open
  panels) do not reach it from the notes; Escape there closes the notes, which are kept.
- **Desktop only** (invariant 11): the phone app is unchanged.
- **Choice taken, for the owner to confirm**: the history is the window's, not the Host's, so a plan from before
  Codehouse restarted is not compared with. It keeps the change to the window, with no new data file.

## Consequences

- Tests: `apps/web/test/plan-review.test.tsx`.
