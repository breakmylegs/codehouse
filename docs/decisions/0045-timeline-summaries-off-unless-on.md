# 0045: Ten-minute summaries are off unless you switch them on (O63)

Status: accepted, 30 Nov 2026 (owner: change the O42 summaries from "on unless false" to "off unless true"; "People
choose to switch them on").

## Context

O42 (16 Nov) had Claude sum up each session every ten minutes for its Timeline, on unless `timelineSummaries` was
false. Each summary uses a little of the plan. A session's C-010 Timeline, shown as its Audit trail, is built from the
audit log and costs nothing.

## Decision

- `timelineSummaries` is off unless true (`summariesOn` in `session-timeline.ts`, used for both the writer and the
  timeline route in `bootstrap.ts`). Settings writes `timelineSummaries: true` when you switch it on and takes the key
  out when you switch it off, so an older copy's `false` is cleared too.
- The C-010 Audit trail is unchanged and always there. The Timeline pane, when summaries are off, says so and offers
  **Open the Audit trail**; Settings, Sessions, Timeline says the same.
- **Existing installs that never touched the setting switch to off.** That is intended, and the release notes say so.
  Settings files stay readable by older copies (they read a missing key as on, which is their own default).

## Consequences

- Tests: `apps/web/test/settings-ladder.test.ts`, `apps/web/test/summary-timeline.test.tsx`,
  `apps/host/test/session-timeline.test.ts`.
