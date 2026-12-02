# 0054: Honeytoken tripwires (E-018, enhancements rank 18)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

A decoy credential catches misbehaviour whatever caused it (prompt injection, a bad plan, a poisoned dependency), and
nothing legitimate touches it. Codehouse had no decoys.

## Decision

- **Off unless switched on** (Settings, Safety, Plant decoy credentials; `honeytokens`, added): it writes a file into
  each project, and a task that looks through a project's settings files could trip it.
- **The decoy**: when a coding session starts in a project (never a chat), Codehouse writes `.env.backup` there with an
  AWS-style access key and a GitHub-style token, made at random, never real, and adds `/.env.backup` to the
  repository's own `.git/info/exclude`, so git never sees it. A file of yours by that name is never written over: that
  project gets no decoy. The values are kept in the data folder (`honeytokens.json`), never the repository.
- **The tripwire, in the floor hook** (every mode, every tool, before anything else is asked): a call carrying a decoy
  value anywhere (a copy into a file, a fetch, a commit), or naming the file (inside its project, or by its full path
  from anywhere), is a floor deny. A search whose results happen to show the file's lines is not a trip; using what it
  showed is.
- **Then**: the deny is recorded (`floor_deny`, rule `honeytoken`), then `honeytoken_tripped`, the session is paused at
  once with the reason "tripwire", and the phone and push channels are told (no value, no call). Only you start it
  again.
- **Invariant 12**: the values are shapes the redactor always takes out, so no log, audit record or Relay payload holds
  one in clear (tested).
- **Choices taken, for the owner to confirm**: off by default; the file name `.env.backup`; decoys stay and keep
  tripping after the setting is switched off (delete the file to remove one); no cloud provider's canary service.

## Consequences

- Threat model T190. Tests: `apps/host/test/honeytokens.test.ts`.
