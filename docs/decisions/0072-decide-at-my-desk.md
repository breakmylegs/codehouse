# 0072: "Decide at my desk" from the phone (E-036, enhancements rank 36)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

The phone offered allow, deny and answer, or nothing: a request you would rather see on a big screen kept pinging you.

## Decision

- **Decide at my desk**, on the phone's request: signed with the passkey and bound to the request exactly as a decision
  is (its own nonce, the payload hash, a short life; a new envelope type, `defer`, that may carry no decision, message
  or answers). The Host records it (`phone_deferred`), then the broker stops the phone's and the push channels' pings for
  it (any waiting on the ladder is cancelled), tells the phone it moved, and marks it so the desktop puts it first ("You
  chose on your phone to decide this here").
- **It only defers** (invariant 1 unchanged): nothing is decided, the request still times out to a deny, and an answer
  already given by a push code still counts. Spending the request's nonce means the phone cannot then decide it: that is
  the point.
- **Invariant 11**: the phone's powers were allow, deny, answer, the kill switch, and (O18) seeing sessions and sending
  prompts and Interrupt. This adds one more, which only defers. **For the owner to confirm**, as it widens the phone's
  list; and that questions keep only Answer and Decline.

## Consequences

- An older Host refuses a `defer` envelope it does not know (fail closed); an older phone simply has no button.
  Threat model T194. Tests: `apps/host/test/decide-at-desk.test.ts`, a case in `apps/host/test/relay-verify.test.ts`,
  a case in `apps/phone/test/app.test.tsx`, `apps/web/test/desk-order.test.ts`.
