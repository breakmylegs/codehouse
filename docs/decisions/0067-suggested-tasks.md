# 0067: Side tasks Claude suggests, as cards to start later (E-031, enhancements rank 31)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

A session often notices work worth doing later (a missing test, a clean-up) and either does it now, off its task, or
loses it. The Claude desktop app shows such suggestions as tasks to start.

## Decision

- **A Companion tool, suggest_task** (a title, the prompt a new session would start with, and why): Claude calls it for
  a side task it should not do now. The title, prompt and reason are redacted first. A session keeps at most ten; each
  is recorded by its title only (never the prompt), and the reply tells Claude to carry on with its task.
- **Cards above the prompt box**: Start makes a new coding session in the same folder, in Manual mode, and sends it the
  suggested prompt; Drop forgets it. Only your click starts anything, and the new session is judged by your rules like
  any other.
- **Choices taken, for the owner to confirm**: Manual mode only, no launch profile yet; the cards last while the window
  is open (not over a restart); offered to every session the Companion serves.

## Consequences

- No invariant is touched: nothing starts without you, and the new session starts through create_session's checks.
  Tests: `apps/companion/test/suggest.test.ts`, `apps/host/test/suggest-task.test.ts`, `apps/web/test/suggested-tasks.test.tsx`.
