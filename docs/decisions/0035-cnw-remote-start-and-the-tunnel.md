# 0035: Starting sessions from Neighbourhood Watch, and the API tunnel wired (O56, feature 8)

Status: accepted, 30 Nov 2026 (delegated by the owner: "keep going and build out all the backlog").

## Context

The owner, 25 Nov, last in the CNW list: start or queue work remotely, "the only one that makes a computer act; off by
default and allowed per computer on that computer; last, with a threat-model entry".

Two findings while building it:

1. **Remote start already worked, with no switch.** CNW opens a computer's whole window remotely, and an owner or admin
   there could send `create_session` (Extreme approval included) like at the desk. The design's guard was missing.
2. **The API tunnel had never been wired.** O41 (15 Nov) declared the connector's `localHttp` and never passed it, so
   every HTTP call CNW made to a computer (`GET /api/state` for the board, the inbox and the push alerts; the usage
   report; a page's own API calls through `/c/<computer>/api`) was answered "Not available". Tests used a fake computer
   that answered, so nothing showed it.

## Decision

- **"Let Neighbourhood Watch start sessions"**, Settings, Safety, off unless switched on, and changed only at the
  computer: the settings route refuses a change to it from CNW.
- **The guard is where every start ends up**, `SessionManager.start`: from CNW, by any route (a new session, a team, a
  tutor, an adversary, the MCP builder), a session starts only with the switch on, and never in Extreme approval. Its
  requests still come to the person like any other. Prompts to running sessions, and answers, are unchanged (as for the
  phone, 30 Oct). Scheduled and night tasks run outside CNW and are not affected.
- **Who it came from, everywhere** (`apps/host/src/remote-context.ts`): commands from CNW run inside an
  AsyncLocalStorage store; an API call from CNW carries a header naming its sender, which the Host's request hook turns
  into that store for the rest of the request (the store does not survive Fastify's inject on its own; checked). A
  client with the Host's token that sends the header only makes its own request stricter.
- **The tunnel wired**: `HostServer.localHttp` answers CNW's API calls in-process with the Host's own token and Host
  header (invariant 7); a change through it is recorded first (`cnw_http`) and refused when it cannot be. main.ts passes
  it to the CNW service, which passes it to the connector.
- **`GET /api/remote`** tells a caller whether its own request came through CNW, and as whom (used by the test that
  proves the chain).

## Consequences

- The board, inbox, push alerts, fleet view, Usage page, budgets and the update button work against real computers;
  they did not before. A Codehouse update is needed on each computer for it.
- Threat model T180. Tests: `apps/host/test/cnw-remote.test.ts` (no remote start without the switch, never Extreme,
  the tunnel in-process, a change recorded first and refused unrecorded, the sender carried to the route);
  `api.test.ts` (the switch changed at the computer only); `cnw-trust.test.ts` (the started service answers CNW's API
  calls through the tunnel). Seven breaks, all caught (two after their tests were extended).
