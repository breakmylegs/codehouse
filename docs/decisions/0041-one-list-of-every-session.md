# 0041: One list of every session, with Ready for review and peek (E-006, enhancements rank 6)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices
below taken as the owner's standing rule says, and listed for the owner).

## Context

With many sessions the bottleneck is review, not starting work. Approvals listed the requests waiting and the sessions
that need you (U2), but a session that finished its work looked the same as one you had already checked, and there was
no one place to move through every session by keyboard. `docs/plan/enhancements-50.md` ranks this sixth (sources:
Agent View's groups, Codex's review queue).

## Decision

- **One list** (`SessionTriage.tsx`, `lib/sessionTriage.ts`) on Approvals whenever nothing waits: every session that is
  not archived or ended, grouped **Needs you** (a request waiting, or failed, stopped or possibly stuck, U2's list),
  **Ready for review** (it changed after it began and after you last opened it), **Working** and **Completed** (the
  newest 20; the rest are on Sessions).
- **Looked at**: opening a session, from this list or anywhere else, or pressing V marks it reviewed (kept in this
  window's storage, the newest 500).
- **Keyboard first**: Up and Down (or J and K) move, Space peeks (Claude's last words, its pull requests, a button to
  open), Enter opens. A session with a request opens that request on its full card: nothing is decided from peek.
- **Choices taken, for the owner to confirm**: number keys do not answer a question from peek in this step (a question
  opens on its card); Ready for review means "finished work you have not opened since", not "has file changes", which
  the window cannot tell without asking the Host for each session.

## Consequences

- Tests: `apps/web/test/session-triage.test.tsx`.
