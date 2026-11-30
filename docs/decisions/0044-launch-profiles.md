# 0044: Launch profiles (E-011, enhancements rank 11)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices
below taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

Repeated set-up is the friction in running many sessions: the same folder, model, effort and mode, and often the same
kind of first prompt. T-017 remembers only your last choices. `docs/plan/enhancements-50.md` ranks this eleventh
(sources: Agent View's defaults, Codex's automations).

## Decision

- **A profile** (`launch-profiles.ts`, kept in launch-profiles.json in the data folder, read tolerantly and changed
  only by adding): a name, a folder, and optionally a model, an effort, a mode, a new worktree, and a first prompt in
  which each `{word}` is a blank asked for when it starts.
- **Never more than a start allows** (invariant 3, C-015): a profile's mode is Manual, Plan, Accept edits or Auto, never
  Extreme approval, bypassPermissions or dontAsk; starting one goes through create_session like the Sessions form, so
  the project's autonomy cap, the limits, the memory governor and the org guard all still apply.
- **The first prompt is checked like one you type** (E-009): a filled-in blank holding a secret is not sent; it waits
  in the new session's box.
- **Changed at the computer only**, each change recorded first (invariant 13); never through Neighbourhood Watch.
- **Where**: Sessions, Launch profiles (New profile, Start, Remove).
- **Choices taken, for the owner to confirm**: profiles are started from Sessions only in this step, not yet from the
  palette, a routine, the phone or the command line; resource levels, limits and goals are not part of a profile yet.

## Consequences

- Tests: `apps/host/test/launch-profiles.test.ts`, `apps/web/test/launch-profiles.test.tsx`.
