# 0064: Where a turn's time went (E-028, enhancements rank 28)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

A slow session could be the model, a slow test or a decision waiting for you; nothing showed which.

## Decision

- **The session's menu, Turn timings**: the last ten turns seen live, newest first, each as a line in words ("10:15, 1
  min 40 s. Slowest: Bash npm test 1 min, your decision on Bash 30 s, Claude 9 s.") and a bar of the same parts. The
  bar has a pattern as well as a colour for each kind and is hidden from a screen reader, which hears the line.
- **From what the window already keeps**: when each item arrived, when each tool's result came back (now stamped as the
  transcript takes it in), and when a person decided a call. A turn runs from your message to its result; each tool
  from its call to its result, the part before a person's decision counted as yours; what is left is the model's own
  time. A call with no result (stopped part way) is left out. Nothing new is recorded or sent.
- **Choices taken, for the owner to confirm**: only turns seen since the window opened (a conversation read back has no
  times); the rules' own time is not split out (it is milliseconds, and the Host does not send it per call); calls by
  subagents are inside the model's time.

## Consequences

- No invariant is touched. Tests: `apps/web/test/waterfall.test.tsx`; regression `apps/web/test/transcript.test.ts`.
