# 0040: Your rules kept in step between your computers (E-003, enhancements rank 3)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices
below taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

The owners work on a PC and a Mac every day, and each computer has its own rules. Signed rule packs (C-055) and
knowledge packs (D-080) can be exported and imported by hand. Both computers are already paired with Neighbourhood
Watch, each with its own Ed25519 key. `docs/plan/enhancements-50.md` ranks this third.

## Decision

- **What**: your rules (rules.user.yaml: your rules, the packs you switched on and the built-in rules you switched
  off). Remembered choices, the prompt library and appearance are not in this first step; the kinds grow by adding.
- **End to end encrypted** (invariant 8's spirit for CNW): the same passphrase on each computer (12 characters or
  more) gives an AES-256-GCM key (scrypt); only that key is kept, sealed for this user with DPAPI or the Keychain.
  CNW's box keeps the sealed blob, which paired computer put it and a number: nothing it can read. The blob names its
  kind as associated data, so it can never be opened as something else.
- **Signed by the computer** (`POST /agent/sync` on CNW): each request is signed with the computer's paired key over
  its time, a single-use nonce, the operation, the kind and the blob's hash. Unknown computer and bad signature are
  refused alike; a request older than five minutes, or used before, is refused; an unpaired computer can no longer
  read or write.
- **Tightening applies at once; anything else waits** (`sync-core.ts`, `service.ts`): a change that only adds or keeps
  ask and deny rules, only removes or keeps allow rules, and changes nothing else (the same packs, the same rules
  switched off, since either can loosen) is saved through the same checks as a save from the desktop
  (`saveUserRules`: valid, the whole policy loads, D-024's gate), recorded as decided by the rules. Anything else is a
  proposal on Settings, Neighbourhood Watch: **Apply them here** saves it through those checks, D-024's typed phrase
  included when it would allow what was held, recorded as yours; **Keep mine** discards it.
- **No rollback**: a version older than the newest one applied or put here is not taken, even if CNW serves it under a
  higher number.
- **At the computer only**: turning it on or off, the passphrase, applying and discarding are refused through
  Neighbourhood Watch. No credential or token is ever synced (invariant 6); managed policy still wins.
- **Choices taken, for the owner to confirm**: CNW, not a private git repository, carries it (both computers are
  paired already); a change made on both computers within the same minute is settled by the last one put, with the
  other waiting as a proposal or put over it on the next look.

## Consequences

- Threat model T183. Tests: `apps/host/test/sync.test.ts`, `apps/cnw/test/sync.test.ts`. CNW needs the version with
  the box (a Codehouse with an older CNW says "Neighbourhood Watch needs updating").
