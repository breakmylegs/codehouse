# 0047: Notification channels may approve any risk, Severe included, when their own limit says so (O66)

Status: accepted, 30 Nov 2026. Owner decision: "Allow approving any risk level from the notification channels." It
amends invariant 8's push-channel rule ("Allow is refused above the risk limit the owner sets and never offered for
Severe").

## Context

ntfy and Slack carry single-use, per-request answer codes, kept only as hashes and expiring with the phone window.
Two limits stopped Allow: the channel's "Approve from a notification" limit (default up to Moderate, at most High), and
a hard cap in `push/codes.ts` that never issued Allow at Severe (85 and over), which `ntfy.ts`, `slack.ts` and the
settings route also clamped to. A Severe request therefore always said "Too risky to approve from here".

## Decision

- **The channel's own limit is the only ceiling.** The hard cap is gone (`codes.ts`, `ntfy.ts`, `slack.ts`, `api.ts`).
  Settings offers **Any risk, including Severe** (risk 100) for ntfy and Slack, and a new set-up starts there. A limit
  saved before stays as it was; the new choice is in the list.
- **Kept so an older copy can still read it**: the settings check of every copy up to 2.0.689 stops `maxRisk` at 84,
  and a settings file that fails the check stops Codehouse starting. So any risk is kept as an added `anyRisk: true`
  beside `maxRisk: 84`. An older copy (after an update is undone) keeps the key it does not know and stops at High; this
  one treats `anyRisk` as no ceiling (`limitOf`, `keptLimit` in `push/codes.ts`).
- **Unchanged**: codes are single use, per request, hashed, and expire with the phone window; Deny is always offered;
  every answer is recorded in the audit log as `human-push` on the channel `push`; a push answer still cannot edit an
  input or make a rule (invariant 11); a question is never answered by a code ("Answer it in Codehouse").
- **The other channels**: Telegram, Discord, Teams and email (through Neighbourhood Watch) only notify and carry no
  codes. The phone app already approves a Severe request (pressed and held, then Face ID, signed with the passkey), and
  neither the Relay nor the Host blocks it, so nothing changed there. Neighbourhood Watch's own browser notifications
  still offer Approve only under High: their code is the only credential, and a Severe approval through CNW needs
  someone signed in (a separate rule the owner did not ask to change); left as it is, and said here.
- **Severe on the desktop is unchanged**: typing "allow" on the card, Read it first on a queue row.

## Consequences

- Whoever can read the ntfy topic or tap in the Slack channel can approve anything the limit allows; the topic must
  stay private and the Slack member id is checked, as before. Threat model T186.
- Tests: `apps/host/test/ntfy.test.ts`, `apps/host/test/slack.test.ts`, `apps/host/test/api.test.ts`,
  `apps/web/test/push-limit.test.tsx`.
