# 0086: Scoped, approved exceptions to the secrets-files floor rule (owner, 6 Dec)

Status: accepted, 6 Dec 2026. Owner: "Make every decision yourself and record it in an ADR." Changes invariant 2 (below).

## Context

In the owner's Home Ops session (C:\dev\home-services), `secrets-files` blocked a host migration that moves four API keys
from 0600 files into OpenBao, and even a grep for which scripts mention those files. The work never needs the values in
the transcript: they go file to stdin to OpenBao, and only hashes are compared. The floor had no way to say "this
project, these files, this way, with me watching".

## Decision

### What an exception is

- Setting name **`secretExceptions`**, kept as `secret-exceptions.json` in Codehouse's data folder
  (`%LOCALAPPDATA%\Gatehouse\` on Windows, `~/Library/Application Support/Gatehouse/` on a Mac), entered on the desktop's
  **What Claude may do** page, **Secret exceptions** tab. Each entry:

  ```json
  { "id": "home-ops-keys", "project": "C:\\dev\\home-services",
    "paths": ["/root/homarr/api.key", "/root/gameyfin/api.key", "/root/questarr/api.key", "/root/miniflux/api.key"],
    "via": ["ssh pve"], "allow": ["reference", "pipe"],
    "expires": "2026-12-07T12:00:00Z", "endsWithSession": true }
  ```

  `via` is `local` or `ssh <host>`. `allow` lists `reference`, `pipe` and, only if you add it, `read-out`. The form sets
  `expires` from "Lasts N hours" (24 by default, at most 7 days); `endsWithSession` (on by default) ends it when the
  session that first used it ends, whichever comes first. Codehouse adds `createdAt`, and `claimedBy`/`revokedAt` as it
  goes.
- **Narrow patterns only**, checked when made and again each time the file is read (an entry written by hand that fails is
  left out and shown on the page): an absolute path; `*` and `?` only inside one folder or file name, never `**`, `{}`,
  `[]` or `!`; the first two folders literal; the file name not starting with a wildcard and naming at least three
  characters. So `*.key`, `**/*.key`, `.env`, `/root/*.key` and `/root/homarr/*` are refused; `/root/homarr/api.key` and
  `/srv/apps/*/api.key` are accepted.

### How a use is judged (packages/policy/src/secret-use.ts)

Mentioning a path is not reading it. Each use is classified on the real command, inside `ssh host "..."` (the remote
command is parsed as its own command) and `bash -c "..."` strings:
- **reference**: ls, stat, test, the sha*sum family and cksum, wc, file, du, realpath, chmod, chown, rm, shred, echo and
  printf of the path, and grep or rg with the file as the *pattern* (searching other files for its name; a pattern that
  is the end of a listed path, such as `api.key`, counts as naming it);
- **pipe**: the contents go into another program: a reader (cat, head, tail...) whose output is piped on, or `< file`
  into a program, or a secret store's own file argument (`bao kv put x key=@/path`); across ssh, a remote read piped into
  a local program counts too. A pipeline that passes through a printer, tee, a copy, an encoder, a network tool or a
  file redirect is a read-out;
- **read-out**: printed (a reader at the end of a pipeline), searched inside (grep with the file as a file), encoded
  (base64, xxd), copied (cp, scp, rsync, `> file`) or sent (curl, nc).
- **Anything else falls back to today's deny**: an expansion or substitution, a here-document, eval, a command Codehouse
  does not know, a secrets file named anywhere it cannot judge (an assignment, ssh's own `-i` key), a write to the file,
  PowerShell, a parse error. Every word in the call that names a secrets file must be a listed path (or a grep pattern
  for one) and be found as a classified use; otherwise the deny stands.

### The floor stays deny-only; a covered call is an ask (invariant 2)

- `floorForCall` (packages/policy/src/floor.ts) is the one function the Approver's engine and the Host's PreToolUse hook
  both call (and canUseTool's re-check of an edited or approved call), so they always agree. It returns today's
  `secrets-files` deny unless **all** of these hold: no other floor rule stops the call (checked separately); an active
  exception for this project (not expired, not revoked, not claimed by another session) lists every secrets file named;
  and each use's class and command form is one that exception allows. Then it returns a **FloorAsk**: the engine
  escalates with rule `secret-exception` at risk 95, and the hook answers **ask**.
- **The change to invariant 2**: the floor hook already never allows. What changes is that one floor deny can become an
  ask. That is safe because an ask is stricter than no decision: the call goes to canUseTool, and from there only to a
  person. `FloorHit` keeps no allow member; `FloorAsk` is a separate type with no allow either. With no exception, the
  floor is exactly as before (all golden tests unchanged).

### Only a person, on the desktop, every time

- In every mode: Manual, Plan, Accept edits, Auto, Max approval and its carry-on. `secret-exception` is in `EXTREME_ASKS`
  and `NEVER_AUTO_APPROVED`, so no Max approval, session grant or remembered rule answers it; risk 95 is Severe, so it is
  never remembered; the judge refuses it whatever `judgeEligible` says.
- Desktop only: the broker refuses an allow from the phone, a push channel or Neighbourhood Watch (deny works anywhere),
  push channels never offer an Allow code for it, and canUseTool refuses an allow whose channel is not the desktop.
  Decided: not the phone, though its passkey is strong, because the owner asked for desktop only unless it is clearly
  safe, and approving secrets work away from the screen it runs on is the case to avoid.
- The card's reason, the in-window notice, the browser notification, the tray balloon, the Mac's notice and push
  channels all name the exception and the file: "Secret exception home-ops-keys: /root/homarr/api.key (pipe, through ssh
  pve). Only you, on the desktop, can approve it, each time."
- On your desktop allow, canUseTool checks the call again as it is now (expired or revoked while waiting: not run).

### Output masking

- Claude Code's PostToolUse hook can replace a tool's output for every tool (`updatedToolOutput`, checked in the pinned
  SDK's types; D-061 already uses it), so masking is done there, before Claude or the transcript sees the output. No
  wrapper.
- When you approve, the Host hashes the files the call names where they are: locally by reading them, or with
  `ssh -o BatchMode=yes host sha256sum -- paths` (ten seconds; recorded as `secret_exception_hashed`). Only hashes are
  kept. In the output, a word whose sha256 (with or without a trailing newline) is a known value becomes
  `[REDACTED:secret-exception]`, and a long high-entropy word (a part of 20 characters or more between `/` and `.`, at
  least 3.5 bits a character, not a plain hex digest of the usual lengths, which a hash comparison needs) becomes
  `[REDACTED:high-entropy]`.
- A failed command's output cannot be replaced (PostToolUseFailure has no such field). So an approved Bash call has
  `echo "[exit status $?]"` added as its last line: it always ends through PostToolUse, and the status is still shown.

### Expiry, revoking and the record

- Expiry by time, by the session that claimed it ending, or Revoke on the page (works from Neighbourhood Watch too, since
  it only tightens). Kept as revoked, with why, so the record stays.
- Recorded (hash-chained audit log, redacted first): `secret_exception_created`, `secret_exception_revoked`,
  `secret_exception_hashed`, and for every use `secret_exception_used` with the command (redacted and masked), the time,
  the exception ids, each path with its class and where, who approved it and how many values were masked. The page lists
  the last 30 days.

### Self-granting is prevented

- No session can write the file: it is in Codehouse's data folder, which the D-060 floor (`agent-config-tamper`) denies to
  every session write by any tool (Write, Edit, Bash, PowerShell), in every mode. **D-060 did not cover the Mac's data
  folder; this ADR adds it.**
- The routes are behind the admin guard (invariant 7); making one is refused through Neighbourhood Watch (403); the phone
  has no admin API. Each change is recorded first (503 if it cannot be).
- No file form outside the data folder exists.

## Consequences

- A gap found: the floor matched each word of a call, so a secrets path inside an `ssh host "..."` string was caught
  only when it ended the string; `ssh pve "cat /root/x/api.key | bao kv put x v=-"` or `ssh pve "grep -rl api.key /opt"`
  escaped `secrets-files` and went to the ordinary rules. Closed in a separate, stricter change (O70, owner's standing
  rule to choose the recommended option, listed for the owner to confirm): the floor's word scan (`scanTokens`, read by
  the floor alone) also takes the words of the command an ssh call runs, parsed as its own command. Other rules are
  unchanged, and a quoted string that is not an ssh remote command (a commit message) is not split.
- Tests: `packages/policy/test/secret-exceptions.test.ts`, `packages/policy/test/secret-use.test.ts`,
  `apps/host/test/secret-exceptions-flow.test.ts`, `apps/host/test/secret-exceptions-service.test.ts`,
  `apps/host/test/secret-exceptions-notify.test.ts`, `apps/host/test/broker.test.ts`, `apps/host/test/extreme.test.ts`,
  `apps/web/test/secret-exceptions.test.tsx`.
