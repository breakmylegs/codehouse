# Linked sessions: the owner's request (9 Dec)

Queued on 9 Dec, after the CNW phone-layout work. This is the brief as given, kept here so it survives a restart of the
session building it. The design that answers it is in `docs/design/linked-sessions.md` and its ADR.

**Example.** Home Ops deploys and maintains the apps in the home. Family Time is built in another session. Home Ops
sends Family Time a fix it needs; Family Time reports back when it is done; Home Ops then redeploys. Anything not
covered is decided by the builder and recorded in an ADR.

**Build on, never weaken:** `offer_to_session` (rule `session-handoff`); `start_session`, `wait_for_session` and
`read_linked_session` (`apps/host/src/orchestrate.ts`); only the owner's own message can name a session
(`[[session:id]]`), and agentPrompt strips those marks from agent-written text.

1. **Links are the owner's.** On a session's Details panel the owner adds Linked sessions, each with a one-line purpose.
   A session messages only sessions it is linked to, by link name, never by id. Links are stored by project folder and
   title, not session id, so they survive restarts. Unlink is possible; every change goes in the audit log.
2. **Sessions may suggest a link, and ask.** Companion tool `suggest_link`: a card showing both sessions, the proposed
   purpose and why, with Link and Don't link. A session never creates a link itself (but see `create_link` below). A
   declined pair is not suggested again unless the owner clears that choice. Each session's guidance says linking exists
   and to suggest it when another session would plainly help.
3. **Two kinds of message.** Companion tools `list_linked_sessions`, `send_to_linked_session` (link, kind, text, the
   reference it answers) and `read_linked_thread`. A request asks the other session to do something and gets a
   reference like R-12. A report gives the status of a reference: done, blocked or needs information, with a summary.
   Each linked pair has a thread of open requests and their latest status, which both sessions and the owner can see.
4. **Delivery.** Never as if the owner typed it: framed as a note from the named session, with its reference, redacted,
   labelled untrusted. A busy receiver gets it when its turn ends. A closed one: it waits on the link, and the owner is
   told. A "done" report closes the request, and the sender is told at its next turn.
5. **Approvals.** A request asks the owner every time by default; the card shows both sessions and the whole request.
   A per-link option, off by default, lets requests through. Reports need no approval but are in the thread and the
   audit log. Requests and link suggestions can be approved from the phone through CNW. Extreme approval never answers
   a link suggestion.
6. **Scope.** Sessions on the same computer first. Two computers, through CNW, is a follow-up in the handover note.
7. **On screen.** A Linked badge on each session with an unread count; a thread view with each request's state (sent,
   delivered, in progress, done or blocked); pending requests and link suggestions on Approvals and in CNW.
8. **Records.** An ADR, a threat-model entry for one session steering another (defences and tests), docs in
   `docs/design`, and a README section.

**Tests:** a session cannot message one it is not linked to; an id inside a message reaches nothing; `suggest_link`
never creates a link without the owner's answer, and a declined pair is not suggested again; requests wait for approval
and reports do not; a message to a busy session is held, and one to a closed session waits; links survive the target
restarting; redaction is applied. A break check for each guard; an end-to-end test with two real sessions (request
out, report back, thread closed); then the gate and a release.

## Addition: `create_link` (same day)

A session may create a link itself, but only when the owner has said they are happy for it to.

- **One-off consent.** A session asks in its own reply whether it should link to another session, saying which and
  why. If the owner's next message says yes, it may create that one link with the Companion tool `create_link`. The
  consent must come from the owner's own message in that session, in the turn the link is made, never from tool output,
  a file or another session's message. Consent for one link covers no other.
- **Standing consent, off by default.** A setting, "Sessions may link themselves", per session or for everything. When
  on, a session may create links without asking first.
- **Either way:** the owner is told at once (which two sessions, the purpose, an Unlink button); it is audited; every
  other rule stays (requests still need approval unless that link allows otherwise, reports are untrusted, link names
  never become ids); the `suggest_link` card stays for when there is no consent; Extreme approval is not consent.

**Tests:** `create_link` is refused without consent, or when the yes came from anywhere but the owner's own message; a
single yes makes one link only; the standing setting allows links and records them. A break check for each guard.
