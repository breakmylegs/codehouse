# 0076: Read aloud (E-040, enhancements rank 40)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Hands-free updates away from the screen, and a help for low-vision users beyond screen reader mode.

## Decision

- **Read aloud** on each of Claude's replies (beside Copy), on a ten-minute summary on a session's timeline (O42) and
  on a decision card, through the system voice (the browser's speech synthesis, which uses the voices Windows or the
  Mac has). **Stop reading** while it reads. One thing at a time: starting another stops the last; leaving the page
  stops what its button started.
- **Only on request**: nothing is ever read by itself, so what came from outside (a reply quoting a page, a command on
  a card) is heard only when you press the button. The card reads its title, project, risk, the reason it was held and
  the command.
- Heard, not spelled out: a code block is "a code block", an address "a link", Markdown's marks are taken out, and
  more than 6,000 characters is cut and says so.
- Not offered where the system has no voice. Nothing leaves the computer: the system voice is local.
- **Choices taken, for the owner to confirm**: the system's default voice and speed (no voice setting); no read aloud
  on the phone.

## Consequences

- No invariant is touched; no decision can be made by it. Test: `apps/web/test/read-aloud.test.tsx`.
