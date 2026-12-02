# 0051: An edit request drawn as the change it makes on the phone (E-015, enhancements rank 15)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

Most phone decisions are about edits, and the phone showed an edit's input as JSON, hard to judge on a narrow screen.
E-013 (ADR 0049) draws edits on the computer as lines out and in with the changed words marked and moves labelled.

## Decision

- **The same drawing on the phone**: E-013's code moved to `packages/shared` (`word-diff.ts`, exported through `@gatehouse/shared/highlight`), so the
  window and the phone mark a change the same way. For Edit, MultiEdit and Write, the request's detail shows the file
  and the change (a Write all new lines); the input as sent stays under "The input as sent", so nothing is hidden.
- **From the end to end encrypted detail only** (invariant 9): nothing new is sent, and push channels are unchanged.
  **Read only** (invariant 11): the phone still only allows or denies.
- **Long edits**: the first 300 lines of each, then how many more to read on the computer. A request too big for the
  phone is still the "Too long to show" panel, as before.
- **Choices taken, for the owner to confirm**: the part a rule escalated is marked in the input as sent, not in the
  drawn change (an edit's rule judges the file, not a line); no side-by-side layout on the phone.

## Consequences

- Tests: `apps/phone/test/change.test.ts`, a case in `apps/phone/test/app.test.tsx`; the shared code's own tests are
  `apps/web/test/word-diff.test.tsx`.
