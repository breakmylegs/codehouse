# 0084: The weekly retrospective (E-049, enhancements rank 49)

Status: accepted, 4 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

The daily digest says what happened in a day; a week shows which way things are going.

## Decision

- Once a week, at digest time on the first day it can go out (a Monday, or the next day Codehouse is open), a
  **Codehouse week** notice: how often you were asked and what you decided, the share of calls that went through
  without you, changes kept and their cost each, and changes undone and failed test runs, each beside last week.
- **To tighten**: a rule you denied three or more times and never approved ("a deny rule would stop asking you"), and
  more work undone or failing than last week. **Could be loosened**: a rule you approved five or more times and never
  denied or let time out, pointed to Insights, Suggested rules, which asks for the typed confirmation and the wait
  (D-024). Nothing is changed by the retrospective itself.
- In full in Notices on the desktop; to ntfy as **counts only**, with no rule, project or command (invariant 9).
- Off when the daily digest is off (the same time setting). Kept in `retrospective.json`, so it goes out once a week.
- **Choices taken, for the owner to confirm**: the thresholds (3 and 5); no separate setting.

## Consequences

- No invariant is touched. Test: `apps/host/test/retrospective.test.ts`.
