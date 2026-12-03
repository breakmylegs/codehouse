# 0081: The phone keeps its last view when offline (E-047, enhancements rank 47)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

On a train or a plane the phone app showed only "Locked": nothing of what was happening.

## Decision

- The phone keeps the last requests and sessions the Relay gave it **exactly as they came**: sealed to the phone's own
  key, so what it keeps is ciphertext, opened only with its non-extractable key (invariant 9). Kept in its own storage
  beside the key, removed with Forget this phone.
- When Unlock cannot reach Codehouse, the locked screen offers **See how things were**: after Face ID on the phone (a
  check on the phone, nothing sent), it shows what was waiting and the sessions as they were, with their age ("12
  minutes ago, 14:05") and "Deciding needs a connection". Not offered when unlock failed for another reason.
- **Read only**: no Allow, Deny, prompt or Interrupt from it. An answer still needs a live connection, where the Host
  checks the nonce and expiry (invariant 8). Try again unlocks as usual.
- **Choices taken, for the owner to confirm**: Face ID before the offline view (the online view needs it too); no
  limit on how old a kept view may be (its age is shown).

## Consequences

- Invariants 8 and 9 hold as before. Tests: `apps/phone/test/last-view.test.ts`, `apps/phone/test/offline-view.test.tsx`.
