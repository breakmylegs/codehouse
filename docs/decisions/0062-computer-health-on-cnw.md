# 0062: Each computer's health on the CNW board (E-026, enhancements rank 26)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

When a session stalls you want to know whether the computer is the cause: on 2 Dec this laptop had under 1 GB free and
the tests timed out for that reason alone. CNW showed its own server's health, not the computers'.

## Decision

- **The computer reports numbers only** (its health, `machine`, read every 30 seconds): how committed its memory is and
  the governor's point, physical memory free and in all, mains or battery, disk free in Codehouse's data folder, the
  90th percentile of the last 100 rule checks and how many timed out in the last hour (O30), and how many sessions are
  suspended. No names, paths or text.
- **CNW keeps only sensible numbers** and words everything itself: a line per computer on the board ("6.0 GB free of 16,
  72% committed, on mains, disk 117 GB free, rules in 40 ms"), and "Struggling: ..." when memory is past the governor's
  point (or 90%), under 1 GB free, under 5 GB of disk, a rule check timed out in the last hour, or rule checks take 5
  seconds or more. Anything a computer sends beyond the numbers is dropped, so no text of its reaches the board.
- **Nothing CNW can act on**: it only shows.
- **Choices taken, for the owner to confirm**: the thresholds above; CNW stays at version 1.5.0 (not yet deployed, so
  this goes out with O64).

## Consequences

- Threat model T191. Tests: `apps/cnw/test/board.test.ts`, `apps/host/test/approver-client.test.ts`.
