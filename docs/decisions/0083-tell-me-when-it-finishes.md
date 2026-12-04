# 0083: "Tell me when this one finishes" per session (E-048, enhancements rank 48)

Status: accepted, 4 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Often only one session in ten matters right now; the finished notices are global (Settings, by kind).

## Decision

- **Tell me when this one finishes** in a session's title menu (ticked while on). When that session's turn next ends,
  you are told once, whatever the notification settings: on the desktop a toast, the window's attention and a
  notification where the browser may; on the phone a sealed notice; on the push channels (ntfy) the project only
  (invariants 9 and 12). An error says so. Then it is off again.
- The Host keeps the flag on the session (`watch_session`, an added window command; `watched` in its info), so the
  phone and channels are told even when the window is closed. Not kept after a restart.
- Screen-share safe mode (E-091) still holds the desktop notice back.
- **Choices taken, for the owner to confirm**: set from the desktop only for now. A bell on the phone would need a new
  signed command through the Relay, which a Relay of an older version refuses, so it waits for a Relay update; the
  phone already receives the notice.

## Consequences

- No invariant is touched. Tests: `apps/host/test/watch-session.test.ts`, `apps/web/test/watch-session.test.ts`,
  `apps/web/test/watch-menu.test.tsx`.
