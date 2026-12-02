# 0059: Reorder held messages (E-023, enhancements rank 23)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them").

## Context

T-039 holds messages until the turn ends (Alt+Enter) and sends them one at a time; each could be edited, removed or
sent now, but not put in another order.

## Decision

- Each held message has Move up and Move down (named for a screen reader with the message's start), disabled at the
  ends; the new order is kept in the window's storage like the list itself, and the first in the list goes next.
- **Choice taken, for the owner to confirm**: buttons only, no dragging (they work from the keyboard and on a phone).

## Consequences

- No invariant is touched. Tests: `apps/web/test/held.test.tsx`.
