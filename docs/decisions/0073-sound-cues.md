# 0073: Sound cues (E-037, enhancements rank 37)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

With many sessions across two screens, a short sound is the least disruptive way to know something needs you without
looking. The window made no sound.

## Decision

- **Off unless switched on** (Settings, Notifications, Sound cues; kept in this window, like the notification kinds).
- **Three short tones**, made by Web Audio (no sound file): two notes rising when a request, question or plan needs you;
  one soft note when a turn finished; two lower notes falling when one failed.
- **When**: a request needs you at once; finished and failed only when Codehouse is not in front and the turn took a
  while (the same test as the finished notice). **Never** during your quiet hours (read from your settings, in their own
  time zone) or while you share your screen (E-091).
- **Choices taken, for the owner to confirm**: no volume or choice of sounds; the quiet hours read when the window opens.

## Consequences

- No invariant is touched; nothing is sent. Tests: `apps/web/test/sounds.test.ts`; regression `apps/web/test/store.test.ts`.
