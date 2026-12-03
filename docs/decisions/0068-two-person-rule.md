# 0068: The two-person rule for Severe requests, opt-in per project (E-032, enhancements rank 32)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

For client production work a second, independent confirmation is the classic control against one rushed approval.
Every request so far was decided by the first valid answer from any channel.

## Decision

- **Opt-in per project** (Settings, Safety, Two-person rule; `twoPerson.projects`, added): none unless you name them.
- **For a project named there, a Severe permission request (risk 85 or more)** is allowed only when the desktop and
  your paired phone's passkey both allow it, in either order, within the request's own time. The broker records the
  first as half (`two_person_half` in the audit, with its side) and keeps the request waiting; the second settles it,
  recorded as any decision is, marked co-signed.
- **Never enough**: one side twice, a notification's code (ntfy, Slack: they carry no passkey), an edited input or a
  remember (the request is allowed as it was asked). A deny from either side is a deny at once; waiting out the time is
  a deny (invariant 1). The phone's allow is the passkey-checked one (invariant 8).
- **Max approval leaves these to the two**: answering every rule's request by itself is the owner's decision of 14
  Nov; naming a project here is the owner's choice of a second confirmation for it, so, as with locked tests (D-007),
  it waits. Floor denies and failures are unchanged.
- **Choices taken, for the owner to confirm**: that Max approval waits for these; risk 85 as the line; no separate
  window shorter than the request's own; the card shows the first half as a message, not yet as a mark on the card.

## Consequences

- It only tightens. Threat model T192. Tests: `apps/host/test/two-person.test.ts`.
