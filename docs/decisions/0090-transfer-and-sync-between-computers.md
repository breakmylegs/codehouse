# 0090: Bring in from another computer, and keep two in step, without toggles (owner, 15 Dec)

Status: accepted, 15 Dec 2026. Builds on ADR 0089 (the one-time code move) and changes its secrets rule. Owner: "We should
make this even easier. Rather than all these toggles etc. the destination laptop should be able to just request all
the data for transfer and when that happens the options of what to transfer are shown. But transfer/sync can also be
done right within the CNW interface without the connected sessions needing the toggles switched on in each of their
desktop apps." Earlier the same day: "I want to use both laptops side by side for a while and keep them in step", with
proposals for anything that adds what Claude can do, and secrets only with consent.

Owner's choices, 15 Dec (asked: secrets, trust in CNW, who may start one):

- **Secrets: one Allow on the source computer.** Everything else goes without touching the source computer; secrets
  wait for one Allow on an approval card on the source computer's desktop, which also reaches the phone like any card.
- **CNW vouches for each computer's key, with a match check.** The data is sealed to the receiving computer's own key,
  as CNW's pairing records give it. Both computers, and CNW, show the same 6-character check for a transfer, to compare
  when both are at hand. A CNW that swapped a key could read a transfer: CNW is the owner's own server, and this is
  accepted.
- **In CNW, the owner role only**, signed in within the last five minutes.

## Decision

### Keys

Each computer makes an X25519 key the first time it is needed, keeps the private half sealed for its user (DPAPI or the
Keychain), and gives CNW the public half, signed with its paired Ed25519 key (`POST /agent/enc-key`). CNW keeps it on
the computer's pairing record.

### A transfer

- **Started** on the receiving computer's desktop (Settings, System, Bring in from another computer: choose the source
  among the computers paired with the same CNW, and tick what to bring), or on CNW's Transfer page by an owner
  (choose from, to and what).
- **Served** by the source computer by itself. CNW asks it through its existing connection (an API call through CNW,
  audited as every one is). It gathers the kinds asked for from ADR 0089's fixed list, seals them to the receiving
  computer's public key (an ephemeral X25519 key, HKDF, then AES-256-GCM parts bound to the transfer and the part number),
  and puts them in CNW's move box. If secrets were asked for, an approval card asks on its desktop (and phone):
  "Send secrets to <computer>?", with the match check. Only Allow sends them, as a second sealed set.
- **Collected** by the receiving computer, as soon as CNW tells it the parts are there, without a click.
  - Applied by itself: settings that cannot loosen safety, rules that only tighten, prompts, projects, memory, sessions
    with their conversations and briefs, links and handovers.
  - **A proposal you accept on that computer's desktop**: MCP servers and built servers, skills, settings that can
    loosen safety (the safety keys of the settings file, and connector settings, which send data to a new place), and
    rules that could allow more. Secrets the source allowed are sealed again for this computer at once.
  - What the running Host reads only at start (the settings file, rules, the session list) is staged as ADR 0089's move
    is, and put in place at the next start; you are told a restart takes them in.
- **Kinds**: settings, rules, prompts, projects, memory, skills, MCP servers, sessions, and secrets. The Claude sign-in
  and every Anthropic token never move (invariant 6 as amended by ADR 0089).

### Keeping two in step

A pair of computers can be kept in step, set in CNW by an owner or on either computer's desktop: CNW records the pair
and the kinds. Each computer then sends the other what changed, every few minutes, as a small transfer of only the
kinds and files that changed. The same rules apply as above: proposals for what adds capability, and secrets never by
keeping in step (only by a transfer, each time allowed on the source). A session is never run on both: each computer
shows the other's sessions with their briefs, and Continue here brings a session's conversation over to resume it.

As built (second step, 15 Dec):

- Switched on with "Keep in step with this computer" under Bring in from another computer on either desktop (with
  the kinds ticked there), or "Keep these two in step" on CNW's Transfer page (an owner, signed in within five
  minutes). CNW keeps the pairs (`in-step.json`) and shows them with Stop; each computer sees the pair in its peers.
- Every five minutes each computer gathers the kinds, compares each file's fingerprint with what it last sent or took
  in (`data/in-step.json`), and sends only the changed files: CNW gives it a transfer to the other (`/agent/transfer-push`,
  refused unless the two are a pair, never with secrets) and the other collects it with a transfer's rules.
- What a computer takes in is remembered as it is there (a staged copy counts), so it is not sent straight back. The
  settings file is compared without this computer's own folders. Never sent: the open-session list, the Host's own
  state, and the copies a move keeps of what it replaced.
- If both change the same file within one five-minute round, the later one wins on both; the replaced copy stays beside
  it as `.before-move`.

### Unchanged

ADR 0089's one-time code move stays, end to end even against CNW, for a computer that is not paired or for those who
prefer it.

## Consequences

- CNW needs the version with encryption keys, transfers and pairs.
- Threat model T204 (a transfer read by a CNW that swaps a key, accepted, with the match check), T205 (secrets taken
  through CNW without the source's Allow).
- Built in two steps: transfers first, keeping in step second.
