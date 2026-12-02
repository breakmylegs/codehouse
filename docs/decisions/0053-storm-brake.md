# 0053: The escalation storm brake (E-017, enhancements rank 17)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

A session that sends many requests in a short time wears down the person answering them, and approval fatigue is now a
named way to get a bad call allowed. D-018's risk budget sums what is approved without you, D-021 watches how fast you
approve, D-075 watches repeated failures; nothing counted requests to you per session per minute.

## Decision

- **Counted**: each request that goes to a person (canUseTool's escalation, before the card appears). Max approval
  answers a rule's requests by itself, so they never count; what it cannot answer (a failure, a chat's hand-off) does.
- **Tripped** at 8 in five minutes, on unless switched off (Settings, Sessions, Storm brake: off, 5, 8, 12 or 20;
  `stormBrake`, added, kept between 3 and 50).
- **Paused at the end of the turn**, not in the middle of it: the requests already on screen are answered as usual,
  then the session pauses with the reason "storm". The pause is recorded (`storm_brake`, with how many, how long and
  what was asked, then `limit_pause`), a notice says what was asked, and the phone and push channels are told (a count
  only). It starts again only when you start it: not at a limit reset, not by a bypass.
- **Only pauses, never allows**: a fault in the brake leaves the request as it was.
- **Choices taken, for the owner to confirm**: on by default at 8; near-identical requests after you denied them are not
  a trigger of their own yet (they count like any other request); a pause after a restart comes back as a plain pause,
  as other pauses do (the saved pause keeps no reason, so an older copy reads it).

## Consequences

- Threat model T189. Tests: `apps/host/test/storm-brake.test.ts`; regressions `apps/host/test/extreme.test.ts`,
  `apps/host/test/limit-pause.test.ts`, `apps/host/test/limit-pause-session.test.ts`.
