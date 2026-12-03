# 0071: A calm notice when a session spends well above its project's usual rate (E-035, enhancements rank 35)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

A runaway loop or a context that has grown very large shows first as spending, well before a budget's total is
reached. Budgets (O56.4b) alert on totals only.

## Decision

- At the end of each turn, the session's cost per turn so far is compared with its project's usual rate: the median
  cost per turn of the project's other sessions over the last 30 days (the usage report, priced from your price sheet
  where it says), once there are at least five of them.
- A session at three times that or more, after at least three turns, gets one notice ("This session is spending about
  $3.00 a turn, 20 times this project's usual $0.15. It may be going round in circles or carrying a very large context:
  worth a look."). Once per session.
- **A notice only**: it stops nothing (budgets stop work only when switched on, ADR 0030), and is not sent to the phone.
- **Choices taken, for the owner to confirm**: three times, three turns, five sessions; per turn, not per change.

## Consequences

- No invariant is touched. Tests: `apps/host/test/cost-anomaly.test.ts` (the arithmetic and the wording; the check at
  the end of a turn is bootstrap glue).
