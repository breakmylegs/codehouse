# Linked sessions (ADR 0088)

Owner, 9 Dec: two long-running code sessions send each other requests and reports. Home Ops deploys and maintains the
apps at home; Family Time builds one of them. Home Ops sends Family Time a fix it needs; Family Time reports back when it
is done; Home Ops redeploys. The decisions and their reasons are in `docs/decisions/0088-linked-sessions.md`.

## For the person

- **Link two sessions** on a session's Details panel, under Linked sessions: choose the other session and say in a line
  what the link is for. Each side then knows the other by a link name (the other's title). Unlink there too.
- **Requests ask you.** When Home Ops sends Family Time a request, you get a card (on the desktop, the paired phone and
  CNW's Inbox) with both sessions and the whole request. Allow sends it; Deny does not. Max approval never answers it.
  "Let requests through without asking" on a link turns that off for that link only.
- **Reports do not ask.** Family Time's report on a request (in progress, done, blocked, needs information) goes
  straight back, and is in the thread and the audit log.
- **The thread** (Details, Linked sessions, Thread) lists each request with its reference (R-12) and state: Sent,
  Delivered, In progress, Done, Blocked, Needs information, with the latest report.
- **A busy session** gets a message when its turn ends; **a closed one** gets it when it opens again, and the sending
  session tells you it is waiting. Links survive restarts: they join sessions by folder and title.
- **Sessions may suggest a link.** You get a card: Link or Don't link. Don't link is remembered for that pair until you
  choose "Let declined links be suggested again".
- **A session may link itself** only if you say yes to that link in your own next message after it asked, or if you
  turned on "This session may link itself without asking first" (Details) or `linksSelfAllowed` (settings). You are told
  at once, with an Unlink button. Max approval is never consent.

## For a session (Companion tools)

| Tool | Does | Asks the person |
|---|---|---|
| `list_linked_sessions` | Your links (name, purpose, open or closed, open requests) and the other open sessions | No |
| `send_to_linked_session` | A request, or a report on a request it sent you, to a link by name | A request, unless the link allows |
| `read_linked_thread` | The thread with a link: each request, its state and latest report | No |
| `suggest_link` | Proposes a link to another open session, with the purpose and why | Always, on a card |
| `create_link` | Links to another open session, with the person's yes or standing consent | Refused without consent |

A message from a linked session arrives as a note marked as from that session and untrusted, never as the person's words.

## How it is built

- `apps/host/src/links.ts`: the store (`links.json`): links by folder and title, threads, references, declined pairs,
  standing consent, unread counts; `linkNote`, the delivered note; `saysYes`; `LINK_HABIT`, the line in each session's
  guidance.
- `apps/host/src/links-service.ts`: the gate canUseTool calls after the rules, the tools, delivery, and the answers to
  suggestions.
- `apps/host/src/links-routes.ts`: the Details panel's routes.
- `apps/host/src/sessions.ts`: held delivery at the turn's end (`receiveLinked`), and consent from your own message
  (`linkConsent`, `useLinkConsent`).
- `apps/web/src/components/LinkedSessions.tsx`: the Details panel's section.

## Not yet

Sessions on two computers, through CNW: noted in the handover as a follow-up.
