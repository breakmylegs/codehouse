# 0046: Removing dead pairings, telling same-name pairings apart, and stale pairings (O64)

Status: accepted, 30 Nov 2026 (owner: "make it easy to remove a dead paired computer, and tell apart entries that
share a name"; the choices below taken as the owner asked, the recommended option each time).

## Context

A computer paired again with Neighbourhood Watch left its old pairing behind: an "Offline, never connected" entry with
the same name as the live one. Remove was only on the You page, removal recorded nothing, a tab watching the removed
pairing stayed open, and a pairing's last-seen time lived only in memory while it was connected.

## Decision

- **Remove on the Board too**, for an owner or an admin, signed in (the `unpair` permission, unchanged), with a confirm
  that names the pairing by its paired date and last-seen time.
- **Removal revokes everywhere.** Every place a computer proves itself looks it up in the paired list by id: the
  connection's handshake (`/agent`), a certificate refusal, the sync box (`/agent/sync`), and the update route (only for
  a connected pairing). Removing it takes it out of that list, closes its connection (4403) and every tab watching it
  (4404), and clears what CNW holds for it alone, by its id: connection history, refusal, push codes, budgets set for
  it, and its place in people's and invitations' lists. The sync box holds one sealed slot per kind for all of a
  person's computers, not one per pairing, so it is not touched. Another pairing of the same computer is not touched.
- **Recorded**: `computer-removed`, with who removed it, the pairing id, its name, paired date and last seen.
- **Telling pairings apart**: each pairing keeps when it first and last connected (kept on connecting, every five
  minutes while connected, and on dropping). The Board and the You list show "Paired <date>" and "Last seen <time>" or
  "Never connected", and "Newer pairing exists" on the older of two pairings of the same computer.
- **The same computer**: Codehouse now sends a machine identity at pairing, a random id it makes once and keeps in its
  data folder (not a secret, and nothing about the computer), so every pairing of one computer carries the same id. Two
  pairings are the same computer when both have that id and it matches, otherwise when their names match. An older CNW
  ignores the field; an older Codehouse sends none and is matched by name.
- **Stale pairings**: one that has never connected while a newer pairing of the same computer has is flagged, and
  removed by itself once that has lasted the days set (on, 7 days, unless changed on Server, Old pairings), recorded as
  removed by Neighbourhood Watch. Checked every hour.
- **Versions**: the handshake is unchanged, so the protocol stays 2; CNW is 1.5.0 and must be rebuilt on its server to
  have any of this.

## Consequences

- Threat model T185. Tests: `apps/cnw/test/pairings.test.ts`, end to end against a real CNW server.
