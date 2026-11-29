# 0028: Approve and Deny on a Neighbourhood Watch notification (O56, feature 2b)

Status: accepted, 29 Nov 2026 (delegated by the owner: "keep going and build out all the backlog").

## Context

The owner, 25 Nov, in CNW's better alerts: "Web push carries Approve and Deny only for Low and Moderate risk (under
70), with the existing single-use codes, audited as a push decision; Severe needs a passkey or a recent sign-in and
always opens the page, and High opens the page too." ADR 0025 left it for its own step. A service worker has no CSRF
token and may not have the page's cookie, so the answer has to stand on something else.

## Decision

- **Single-use codes, as invariant 8's push channels have** (`apps/cnw/src/push-codes.ts`). Each push for a request
  newly waiting, to someone whose role answers, carries a Deny code and, under High, an Approve code: 24 random bytes
  each, in the push only, which Web Push encrypts to that device. CNW keeps their hashes for ten minutes. Using one
  uses up both.
- **The code is the credential for one answer.** `POST /api/push/act` takes the code alone. CNW answers what it issued
  the code for: the person, computer, request and answer it kept. It is exempt from the CSRF token, since the code is
  the proof, but still needs CNW's own origin.
- **Checked again when used**: the person's role must still answer and they must still see the computer; the request
  must still be waiting; its risk is read again from the computer, and Approve is refused at High or over. The
  computer is told the answer is not from a signed-in session, and its own rules and floor decide.
- **Audited** in CNW's log as `push-allow` or `push-deny`, "from a notification".
- **The notification**: Approve and Deny buttons only when their codes came with the push; a tap sends the code and
  shows what happened in a quiet notification; it opens nothing. A viewer gets the notification with no buttons.
- **Fixed with it**: a pull request alert (ADR 0025) opened the inbox, because the service worker opened only paths on
  CNW. It now opens a pull request's https address too, by ADR 0024's check, and nothing else.

## Not now

- Quiet hours for a device, and a sound only for what needs you: the browser decides a push's sound; with the device
  settings on You, later.

## Consequences

- Threat model T175. Tests: `apps/cnw/test/push-actions.test.ts`, `apps/cnw/test/sw.test.ts`. Nine breaks, all caught.
