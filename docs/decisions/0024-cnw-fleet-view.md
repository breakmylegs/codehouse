# 0024: Neighbourhood Watch's fleet view (O56, first feature)

Status: accepted, 28 Nov 2026 (delegated by the owner: "choose the recommended option").

## Context

The owner, 25 Nov, first in the list for CNW: every session on every paired computer on one page, not just counts per
computer, with each session's state (working, waiting on the owner, idle, error, stalled), project and branch, model, how
full its context is, last activity and any PR link; filters by computer, project and state, a search box; each row
opening that session in a new tab; a session flagged as stalled when it stops reporting. `docs/design/cnw-features.md`
ranks it first: the most value for the least risk, read only.

## Decision

- **No new storage, no new fetch.** CNW already asks each connected computer for its `GET /api/state` for the board.
  `summarise` now keeps each session from it as well as the counts (`board.ts`, `fleetSession`), and `/api/board`
  returns them as `fleet`, what needs you first. Nothing is written to the server and no transcript is read.
- **What each computer adds** (`SessionInfo`, optional, so older computers simply show less):
  - `contextPct`, its context's fullness, read once each turn ends (the same reading the Context bar uses);
  - `prs`, the pull requests a `gh pr create` that succeeded opened, newest last (`pr-links.ts`, as the page's PR
    button reads them).
- **Stalled** means the session says it is working but has said nothing for more than 10 minutes (`STALL_MS`). It is
  told apart from a computer that is offline, which the board already shows (the research found a stale-session flag
  in Marc Nuri's dashboard).
- **States**: Needs you (waiting, or a request of its waiting), Stalled, Stopped (error), Working, Starting, Ready
  (idle), Ended. Ended sessions are shown for one day.
- **Safety of what is shown**: every field is checked as it is read, as the board's are. A PR link is taken only when
  it is an https address ending in `/pull/<number>`, and a context outside 0 to 100 is clamped. A row's link opens
  `/app/?computer=<id>&session=<id>` in a new tab with `rel="noopener"`, and the page opens on a session only when the
  name looks like a session id.
- **The page**: a Sessions tab beside Inbox, with filters for computer, project and state, and a search box, kept
  for the tab. 44 px targets, one column on a phone, and CNW's own look.

## Not now

- A one-line summary per session (as Agent View has) would need a model call on each computer and something to send.
  It is left for later, as the design says.
- A setting for the stall time: 10 minutes is fixed for now, and becomes a setting with the alerts (feature 2), where
  stalled is also an alert.

## Consequences

- Tests:
  - `apps/cnw/test/fleet.test.ts`: the states, stalled, what is shown, links and context checked, and the order;
  - `apps/cnw/test/fleet-page.test.ts`: the rows, their links in a new tab, PR links, filters, search;
  - `apps/host/test/pr-links.test.ts`: PRs read from `gh pr create`;
  - `apps/web/test/session-address.test.tsx`: the page opening on the session the address names.
