# 0042: When the 5-hour limit runs out, and who is spending it (E-007, enhancements rank 7)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices
below taken as the owner's standing rule says, and listed for the owner).

## Context

The plan's limits are the main brake on running many sessions. The meter beside the prompt box showed how much of
each window was used and when it resets, and limit-pause stops sessions at a pause point, but nothing said whether the
present rate would run out before the reset, or which sessions were spending it. The ROADMAP's usage forecast (13.7)
was never built. `docs/plan/enhancements-50.md` ranks this seventh.

## Decision

- **A forecast in the meter's panel** (`lib/planForecast.ts`, `PlanMeter.tsx`): each reading of the 5-hour window is
  kept in this window's storage; from the rate since the window's first reading (ten minutes of readings at least),
  "At this rate you reach the limit at 15:40, before it resets at 17:00", or "it lasts until it resets". A new window
  (the reset time moved on, or the percentage fell) starts afresh.
- **Who is spending it**: when it would run out first, the three sessions that spent most since the window began, with
  their share, from the Host's per-session spend.
- **An earlier warning**: the meter turns to its high colour from 50% when the forecast says it runs out before the
  reset, not only at 80%.
- **Advice only**: nothing is paused by it; limit-pause and your own choices are unchanged.
- **Choice taken, for the owner to confirm**: no "Pause the lowest priority" button in this step; sessions have no
  priority yet, and pausing stays your click on the session.

## Consequences

- Tests: `apps/web/test/plan-forecast.test.tsx`; regression: `apps/web/test/plan-meter.test.tsx`.
