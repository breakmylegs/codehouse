# 0088: Linked sessions: requests and reports between two long-running sessions (owner, 9 Dec)

Status: accepted, 9 Dec 2026. Owner: "build linked sessions ... Decide anything not covered here yourself, and record
those decisions in an ADR", with the `create_link` addition the same day. The brief is `docs/plan/linked-sessions-request.md`;
the design note is `docs/design/linked-sessions.md`.

## Context

The owner runs long-lived code sessions with separate jobs: Home Ops deploys and maintains the apps at home, and Family
Time is where one of those apps is built. Home Ops finds a fix Family Time needs; Family Time does it and says so; Home
Ops redeploys. Until now the only ways across were the owner copying text between sessions, a chat's offer to its code
session (`offer_to_session`, rule `session-handoff`), and a session starting and waiting on a child (`start_session`,
`wait_for_session`, `read_linked_session` in `orchestrate.ts`). None suits two peers that each run for days.

What must not weaken: only the owner's own message can name a session (`[[session:id]]`, and `agentPrompt` strips those
marks from text an agent wrote); the session-handoff rule; the orchestration tools.

## Decision

### Links

- A link joins two code sessions by **project folder and title** (`links.ts`, `links.json` in Codehouse's data folder,
  read tolerantly, written atomically). A session that closes and opens again in the same folder with the same title is
  the same end of the link; a new session id changes nothing. Renaming a session changes its title, so a renamed
  session is no longer that end: link it again. Chats are never an end.
- Each side addresses the other by a **link name** (the other session's title, cleaned, made unique per session), never
  by an id. `resolve` looks only among the session's own links and only by name; an id, a title it is not linked to, or
  a `[[session:...]]` mark finds nothing.
- You make and remove links on a session's **Details** panel (Linked sessions), each with a one-line purpose. Every
  change is in the audit log (`link_created`, `link_removed`, `link_changed`, `link_self_setting`).

### Messages

- `send_to_linked_session(link, kind, text, answers?, status?)`. A **request** gets the next reference (R-1, R-2, ...,
  counted across all links). A **report** answers a reference: the request must be on this link and from the other
  side; its status is `in_progress`, `done`, `blocked` or `needs_info`, with a summary. The thread keeps every message;
  a request's state is its latest report's status, else `delivered` once it reached the other session, else `sent`.
  `in_progress` was added to the brief's three report statuses so "in progress" in the thread has a source.
- Text is **redacted** with your list and **stripped of session marks** before it is stored, and stored redacted.
- **Delivery** (`LinkService.deliver`): never as if you typed it. The note says it is from the named linked session,
  gives the reference, says it is not from the person and is untrusted, and holds the text between markers. If the
  other session is idle the note starts its next turn; if it is working, the note is **held** and delivered when its
  turn ends (`Session.receiveLinked`, and the turn's end in `sessions.ts`); if it is closed, the note **waits on the
  link**, you are told in the sending session (`link_waiting`) and the audit log (`linked_message_waiting`), and it is
  delivered when that session opens again. A delivered note does not go through `prompt()`, so it never counts as your
  message. A done report reaches the sender the same way, so Home Ops hears of it at its next turn and can redeploy.

### Approvals (canuse.ts, after the rules)

- The rules (`policy/rules.yaml`) ask for `send_to_linked_session`, `suggest_link` and `create_link` (rules
  `linked-request`, `link-suggestion`, `link-consent`) and allow only the two readers (`linked-read-tools`). The Host's
  **link gate** (`links-service.ts`) then decides each call from its input, like the hand-off rule does: a session it is
  not linked to is denied (`linked-refused`); a **report** is allowed (`linked-report`) and recorded; a **request** asks
  you (`linked-request`) with both sessions and the whole request on the card, unless you turned on **Let requests
  through without asking** for that link (off by default; at the computer only, never from CNW; `linked-request-allowed`).
  Without the gate everything asks: fail closed.
- **Max approval never answers a request or a link suggestion** (`EXTREME_ASKS`). The brief said this of suggestions;
  for requests it said "asks me every time by default", which is read as stricter than Max approval's usual "answers
  every escalation" (owner, 14 Nov). Recorded here for the owner to confirm.
- Requests and suggestions go through the broker like any approval, so they show on Approvals, on the paired phone and
  in CNW's Inbox, and can be answered from any of them.

### Suggestions and links a session makes

- `suggest_link(session, purpose, why)`: always a card (`link-suggestion`), never answered by Max approval, showing both
  sessions, the purpose and why. Allow is **Link**, Deny is **Don't link**. A person's Deny (not a timeout) records the
  pair (`link_declined`); it is refused at once after that until you clear it (Details, "Let declined links be
  suggested again"). A session never creates a link this way: the card does.
- `create_link(session, purpose)` is refused unless there is consent (`link-consent`):
  - **One-off:** the reply before your message named that session and asked about linking, and your own message (the
    one that started this turn, through `prompt()`) says yes (`saysYes`: a reply that starts with yes, ok, sure, go ahead
    and the like, and contains no no, don't, wait or stop). One yes makes one link (`useLinkConsent`). Anything else
    that starts a turn (a carry-on, a linked note, a compaction) clears it, so tool output, a file, another session's
    message and Max approval can never be consent.
  - **Standing:** "This session may link itself without asking first" (per session, Details) or `linksSelfAllowed` in
    settings (everything). Off by default; turned on at the computer only.
  - Either way the link is recorded and you are told at once in both sessions, with **Unlink**.
- Each session's Companion tool descriptions say that linking exists, what each tool is for, and to suggest a link when
  another open session is plainly where a piece of work belongs.

### On screen

- Details, Linked sessions: each link's name, purpose, open requests and unread count; its thread, with each request's
  reference and state (Sent, Delivered, In progress, Done, Blocked, Needs information); the per-link switch; Unlink; Link
  a session; the session's own standing setting; clearing declined pairs.
- Transcript lines for a link made, a linked message arriving (and whether it was held) and a message waiting.

### Scope

Sessions on the same computer. Two computers through CNW is a follow-up (handover note): the link would need an end on
each computer and the message carried by CNW's sync, sealed like rules are (ADR 0040).

## Consequences

- A link is only as strong as its two titles: two open sessions with the same folder and title are the same end.
- The untrusted framing tells Claude what the note is; it does not stop Claude being persuaded by it. What stops harm is
  that the receiving session's own calls still go through its floor, rules and your approvals, as for any untrusted text.
- Notes from a linked session are not scanned for prompt injection here; they come from a session you linked, not the
  web. A session that read the web carries its taint in its own calls as before.

## Tests

`apps/host/test/linked-sessions.test.ts`, with the real sessions, canUseTool, broker and audit (the fake SDK stands in
for Claude): reaching only linked sessions, by name, never by id; a request asks even in Max approval, a report does not;
a note is redacted, stripped of marks, untrusted, and held while the other session works; a closed session's note waits,
you are told, it is delivered when it opens, and the link survives the new session id; a suggestion asks, never links by
itself, and a Don't link is kept; create_link only with your own yes, for that one link, never from a note's yes, or with
the standing setting; and end to end, a request out, approved, a report back, the request done. Break checks (one for
each guard, 9 Dec): each fails the tests. `packages/policy/test/golden/07-mcp-unknown.yaml` covers the rules.
`docs/threat-model.md` T200 and T201.
