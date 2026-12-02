# 0052: A request being retried, and what the service status page says (E-016, enhancements rank 16)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

A quiet session could be thinking, stuck, or waiting on Anthropic's service. Claude Code says when it retries a request
(the SDK's `api_retry` system message, recorded in `docs/sdk-notes.md`), and Codehouse showed nothing of it.

## Decision

- **The retry, in the session**: from the `api_retry` message until the session's next message of another kind, a
  banner over the transcript says why (overloaded, limiting requests, an error, a connection with no answer, an answer
  that never started) and when the next try is, counting down, with the retry's number of the maximum.
- **The status page, a connector** (owner, 9 Nov): Settings, Connectors, Service status. Off until switched on and
  given an address, which is yours to choose (a Statuspage summary, `/api/v2/status.json`); no address is filled in.
  The Host asks it only while a banner shows, at most every two minutes; https only (http only to this computer), no
  user or password in the address, no credentials, no redirects, at most 64 KB in five seconds. What it says is shown
  under the retry and reaches no rule, Approver or judge: it can only inform.
- **Choices taken, for the owner to confirm**: no address is suggested (the owner names the server); the banner is in
  the desktop window only, not the phone or the notifications.

## Consequences

- Threat model T188. Tests: `apps/host/test/service-status.test.ts`, `apps/web/test/retry.test.tsx`; regressions
  `apps/web/test/transcript.test.ts`, `apps/web/test/settings-search.test.tsx`.
