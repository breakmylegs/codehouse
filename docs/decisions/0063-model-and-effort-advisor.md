# 0063: A model and effort suggested from your own history (E-027, enhancements rank 27)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Most people default to the biggest model and effort. Codehouse already knew, per project, what each accepted change
cost (D-076) and how often a model's claims held up when checked (D-078), but not which model and effort a session
worked at, and it suggested nothing.

## Decision

- **Recorded from now on**: a session's model, effort and mode when its first message is sent and whenever the model or
  effort changes (`session_settings` in the audit log). History before this has no such record and is not used.
- **The advice** (`apps/host/src/advisor.ts`, `GET /api/insights/advice`), from the project's last 90 days: sessions
  that made at least one accepted change, grouped by model and effort; a group counts with five or more. The model and
  effort you use most is compared with the others; a group is suggested when its verified rate is as good (within two
  points, with at least five claims checked) at four fifths of the cost per change or less (the medians).
- **Where**: under the model and effort fields where you start a session ("From your history in shop: Sonnet at high
  effort has had the same verified rate here ... at a third of the cost per change ..."). **Use these** fills the two
  fields; nothing changes until you start the session. Advice only: it never switches a running session.
- **Choices taken, for the owner to confirm**: the thresholds (five sessions, five checked claims, two points, four
  fifths); not shown in the palette, profiles or on the phone yet.

## Consequences

- One more audit record per session. Tests: `apps/host/test/advisor.test.ts`, `apps/web/test/model-advice.test.tsx`.
