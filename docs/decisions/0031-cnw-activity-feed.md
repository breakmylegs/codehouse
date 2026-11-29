# 0031: Neighbourhood Watch's activity feed and daily digest (O56, feature 5)

Status: accepted, 29 Nov 2026 (delegated by the owner: "keep going and build out all the backlog").

## Context

The owner, 25 Nov: "What finished, what waits, PRs opened and errors across all computers, by day. CNW keeps the event
metadata (time, computer, session, kind, project) for 30 days, which can be switched off; never a transcript or a
command. The morning summary goes to one chosen channel; to a push channel it carries counts only, and names only
through the end to end encrypted phone app."

## Decision

- **What is kept** (`apps/cnw/src/activity.ts`): a request newly waiting, a session that finished, stopped with an
  error or stalled, a pull request opened, a computer gone offline or out of date. Each entry is the time, the
  computer, the kind, and the session and project when there are; nothing else (no command, title or text), for 30
  days, 5000 at most, in activity.json.
- **Kept whether or not anyone is told**: CNW's 15-second look now runs while the feed is on even with no device or
  channel to tell (it stopped when there was nobody before).
- **Switched off** by an owner or admin, which also forgets what was kept. Recorded.
- **The Activity tab**: today, 7 or 30 days, by day, newest first, filtered by kind (kept for the tab); a session's entry
  opens that session on its computer in a new tab. Each person sees the computers they see.
- **The daily digest**: yesterday's counts by kind (UTC, as the entries' times are), to the one channel an owner or admin
  chooses, at the hour chosen (UTC), once a day. **Counts only, to every channel**: names through the phone app are not
  built, since CNW's channels are not end to end encrypted; counts are what the design allows on them.

## Consequences

- Tests: `apps/cnw/test/activity.test.ts` (metadata only, 30 days, nothing when off, the digest counts only and once a
  day, kept with nobody subscribed, each person's computers, forgotten when switched off); `activity-page.test.ts`.
  Nine breaks, all caught (one after adding a person who sees only another computer to the test).
