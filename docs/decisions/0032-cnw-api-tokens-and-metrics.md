# 0032: Personal API tokens and /metrics for Neighbourhood Watch (O56, features 6 and 7, first part)

Status: accepted, 29 Nov 2026 (delegated by the owner: "keep going and build out all the backlog").

## Context

The owner, 25 Nov: server admin wants "a read-only /metrics endpoint behind its own token for Prometheus or Uptime Kuma";
integrations want "per-person API tokens with scopes, read-only unless a write scope is chosen, shown once, kept as
hashes". They share one design, built here.

## Decision

- **A token** (`apps/cnw/src/tokens.ts`) belongs to one person: `cnwt_` and 32 random bytes, shown once, kept as its
  SHA-256 hash and compared in constant time. Ten each at most. Made and removed only from a signed-in browser (never
  with a token), on You; both recorded.
- **Scopes**: `read` opens the board, usage, activity and budgets (GET only) as its person, with their role and the
  computers they see; `metrics` opens `/metrics` and nothing else. **No write scope**: answering a request by token
  would get round Severe's recent sign-in, so it waits for its own design.
- **A request with a Bearer header is judged by its token alone**: never by a cookie or the allow list alongside it, and
  a token counts only on the read routes; anywhere else (a server page, a computer's own API through CNW, its live
  connection, a change) it is as if signed out.
- **Found while testing it**: CNW's CSRF check compared the session's value with the header in constant time, and a
  token's value is empty, which matches a request that sends no header. Only the GET-only rule stopped a read token from
  adding a budget. The CSRF check now never passes for a token or any access without a value, so it takes both to fail.
- **/metrics** (Prometheus text format): connected and offline computers, computers out of date, requests waiting,
  sessions working, waiting and in all, and computers with the kill switch engaged, for the computers the token's person
  sees. Counts only, no names; not cached.

## Not now

- A write scope; the MQTT publisher for Home Assistant (feature 7, next); the off-server backup copy (feature 6, which
  holds a credential and sends data out).

## Consequences

- Threat model T177. Tests: `apps/cnw/test/tokens.test.ts`. Seven single breaks: five caught; one (a token managing
  tokens) changed nothing because the read routes already exclude it; one (a token changing things) showed the CSRF gap,
  now fixed, and removing both guards together is caught.
