# 0025: Neighbourhood Watch's better alerts (O56, second feature)

Status: accepted, 28 Nov 2026 (delegated by the owner: "choose the recommended option").

## Context

The owner, 25 Nov, second in the list for CNW: alerts per computer and per channel for needs me, finished, PR opened,
error, stalled, computer offline and Codehouse out of date; quiet hours; a notification that opens what it is about;
Approve and Deny in a push for lower risks. `docs/design/cnw-features.md` ranks it second: high value, medium risk,
the risk being Approve and Deny from a notification.

Until now CNW told only of a request newly waiting, through Web Push on each device and the channels (email, ntfy,
Pushover, Telegram, webhook), each channel with a risk floor, its computers and quiet hours.

## Decision

- **Seven kinds** (`apps/cnw/src/alerts.ts`): needs me, finished, pull request opened, stopped with an error, stalled,
  computer offline, Codehouse out of date.
- **Worked out from two looks** at the board, as CNW already takes every 15 seconds for requests waiting. Nothing
  new is asked of a computer and nothing is kept but the last look in memory.
  - The first look tells nothing, nor does a session seen for the first time.
  - Finished means a session that was working, starting, waiting or stalled is now ready (idle).
  - A computer online that did not answer keeps its sessions from before, so nothing is told twice when it answers.
  - Each alert has a stable tag, so a device shows one happening once.
- **Each channel and each device chooses its kinds.** One saved before this tells only of requests waiting, as it did
  (the rule's `kinds` is absent and read as `needs-me`). The risk floor applies to requests only. A channel's quiet
  hours and computers hold every kind. Read tolerantly: unknown kinds are dropped, none means the default.
- **What it opens**: a session's alert opens that session on its computer (`/app/?computer=&session=`), a pull
  request alert opens the pull request (only an https address ending in `/pull/<n>` is ever kept, ADR 0024), and a
  computer's alert opens the board. The message names the session and project, never a command or a transcript.
- **The page**: a set of boxes, Tell of, on the channel form and on You for this device, each a 44 px target, wrapping
  on a phone. A channel's line says what it tells of.

## Not now

- **Approve and Deny in a push notification.** It answers a request from outside the page, so it gets its own step
  and release (2b) with the existing single-use codes, under 70 only, audited as a push decision, with a threat-model
  entry. Building it on top of a release that cannot yet be gated would put the riskiest part of this feature first.
- **Quiet hours for a device** (channels already have them): with 2b, on You.
- Sound only for what needs you: browsers decide a push's sound; the notification sets `silent` with 2b.

## Consequences

- Tests: `apps/cnw/test/alerts.test.ts` (what changed between two looks, the first look, the silent computer, kinds
  read tolerantly, an older rule, the risk floor for requests only, quiet hours for every kind, and CNW telling a
  channel that chose finished and pull requests and not one saved as before); `alerts-page.test.ts` (each channel's
  line, a new channel added with the kinds ticked).
