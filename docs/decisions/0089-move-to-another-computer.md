# 0089: Moving Codehouse to another computer, and keeping two in step (owner, 15 Dec)

Status: accepted, 15 Dec 2026. Owner: "I want codehouse to be able to sync sessions and data with another codehouse
running on the local network. That way it can do things like sync my slack session settings, instruct/share securely
the sessions on the new PC including github credentials, a brief of the session, and other things so it can pick up
where it left off. Basically make it so I dont need to do a full setup." Then: "Now that I have codehouse on the second
laptop I want sessions and setting to sync if I choose to allow it", and "The sync should also include the MCP servers
in codehouse".

Owner's choices, 15 Dec (asked, because two invariants are touched):

- **Through Neighbourhood Watch** (CNW), not a listener on the network. Invariant 7 stands: Codehouse listens on
  127.0.0.1 only, and both computers reach CNW outwards, as their pairing already does.
- **Secrets move, sealed.** An exception to invariant 6 for this one purpose (below). The Claude sign-in never moves.
- **Both, the move first**: a one-off move to the new computer, then ongoing sync of settings and sessions.

## Decision

### The move (first)

- **Started at the old computer's desktop only** (Settings, Move to another computer): never from CNW's pages or the
  phone. You choose whether secrets go too.
- **A one-time code** of 100 random bits, shown only on that desktop, in five groups. The code gives the key (scrypt)
  and the move's id in CNW's box (a hash of the code). It is never sent anywhere and never stored. Whoever has the
  code and a computer paired with the same CNW can collect the move: the code is shown once, and the move expires.
- **Sealed end to end**: the bundle is sealed with AES-256-GCM under that key and put in CNW's move box in parts of at
  most 512 KB. Each part is signed with the computer's paired key, as ADR 0040's sync requests are. CNW keeps only
  ciphertext, which computer put it and when.
- **Collected at the new computer's desktop**: you type the code, see everything the move holds (settings, each session
  with its brief, the MCP servers, and each secret by name), and choose **Apply**. Secrets are applied only if you
  tick them there too, each one listed. Then CNW's copy is deleted. A move nobody collects is deleted after 24 hours.
- **What moves**, from a fixed list, never a folder wholesale:
  - settings: the settings file, your rules and remembered rules with their limits, project rules, rule packs, prompts,
    projects, memory, skills, effort and appearance files, the MCP servers' list and the servers you built
  - sessions: the open sessions and the session list (titles, groups, pins), handover notes and links between
    sessions, each code session's Claude Code conversation (so Resume carries on) and its memory folder, and a brief of
    each session (its title, folder, state, its last handover note and Claude's last reply)
  - secrets, only when ticked on both desktops: Codehouse's sealed secrets (Slack, ntfy, the update token, the command
    line token), the GitHub command line's sign-in (`gh auth token`, given to `gh auth login --with-token`), and the
    SSH keys your built MCP servers use (named in their commands)
- **Never moves**: the Claude sign-in (`.credentials.json`, the Keychain item) or any Anthropic token; CNW's pairing
  key and this computer's own identity (machine id, the timeline's signing key); the audit log; logs and caches.
- **On the new computer**: each file goes only to its own place in the data folder or Claude Code's project folder,
  written atomically. A file already there is kept beside it as `<name>.before-move`. Secrets are sealed again for that
  computer's user (DPAPI or the Keychain) the moment they arrive. A session whose folder is not on the new computer
  comes back marked so: clone the project there, then Resume. Codehouse restarts to take the settings in.
- **Audited** on both computers: the move started (what kinds, whether secrets), collected and applied (each secret by
  name, never its value), and deleted.

### Ongoing sync (after)

The settings and the session list kept in step through CNW's sync box (ADR 0040), the same passphrase on each computer,
by adding kinds. Secrets are never kept in step: they move only by the move above.

Deferred on 15 Dec to the session on the new laptop, by this session's choice under the owner's standing rule: the old
laptop is being retired, so ongoing sync is built and tested where both real computers are. What applies by itself and
what waits as a proposal is set out in `docs/HANDOVER.md`, open item 0.

## The exception to invariant 6

Invariant 6 says Codehouse never reads, copies, logs or transmits a token. Owner, 15 Dec: secrets move between his own
computers, sealed. So, for the move only:

- Only the secrets listed above, and only when you tick secrets at the old computer's desktop **and** at the new one's.
- Sealed end to end under the one-time code; CNW and the network see ciphertext only; never logged, never redacted
  into the audit (names only).
- **The Claude sign-in and every Anthropic token never move**, whatever is ticked. The bundle builder has no way to
  read them, and a test checks that nothing under them is ever in a bundle.

## Consequences

- CNW needs the version with the move box. A Codehouse paired with an older CNW says so.
- Threat model T202 (a move code seen by someone else) and T203 (a bundle holding the Claude sign-in).
- Tests: `apps/host/test/move.test.ts`, `apps/cnw/test/move.test.ts`.
