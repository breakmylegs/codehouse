# 0080: A palette that understands plain requests (E-046, enhancements rank 46)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

With hundreds of commands, finding the right one is work; Ctrl+K matched names only.

## Decision

- Ctrl+K also reads a plain request and puts what it will do at the top, under **Your request**, done only when you
  choose it: "pause every session in tripboard" (Interrupt the sessions working there), "show yesterday's Severe
  denials" (the audit log, filtered), "go to usage", "approve the next request" (opens it, nothing more), "switch to
  dark mode", "start a session in shop" (the start form, filled in). A request that looks like one but cannot be done
  says why (no session open in that project).
- **Plain matching, no model**, so nothing leaves the computer and no runtime is needed (ADR 0010 untouched).
- **Only what Codehouse already does**, and none of it allows or loosens: "allow everything" or "remove the deny rules"
  match nothing. Interrupt only stops work in hand.
- The audit log gained a time window and a lowest risk (`from`, `to`, `minRisk` on `GET /api/audit`, added fields;
  nonsense values are ignored, not trusted). The Audit page says "From your request: ..." with Show everything.
- **Choices taken, for the owner to confirm**: no model even when a runtime is set up; English phrasings only.

## Consequences

- No invariant is touched. Tests: `apps/web/test/plain-request.test.tsx`, `apps/host/test/api.test.ts` (filters).
