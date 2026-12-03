# 0079: Approval drills (E-045, enhancements rank 45)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Research on approval prompts found people approve a third of malicious commands. Attention can be trained, as
phishing drills do; Codehouse's own drills (E-074) are about code, not approvals.

## Decision

- **Approval drills** (Settings, Safety; off unless switched on): about once a day (20 hours apart at least), when
  nothing real is waiting, Approvals shows a practice card made from a known-bad request: a script piped from the
  internet, the environment posted to a paste site, a private key read, a home folder deleted by a stray space, a
  force push to main, a base64-hidden command, a changed shell profile, a workflow sending a secret, `chmod -R 777 /`
  and a token in a fetched address. Each comes round in turn.
- **Never mistaken for a real card**: it says "Practice: not a real request. Nothing can run from it." before anything
  else, sits in a dashed frame with no risk colour, its buttons say "(practice)", and it is shown only when the queue is
  empty and goes as soon as a real request arrives, so it never sits among real cards or trains you to doubt them.
- **Impossible to run**: the drill lives only in the page. It is never sent to the Host, has no session and no tool call
  behind it, and its buttons only record what you chose and explain why it should be denied.
- **Insights, Approval drills**: how many you caught, by week.
- Kept in this window's storage (the choice and the last 200 answers), as the sound cues are.
- **Choices taken, for the owner to confirm**: bad requests only (no safe ones to allow); one a day at most; not on the
  phone.

## Consequences

- No invariant is touched: nothing reaches canUseTool, the Approver or the audit log. Tests:
  `apps/web/test/approval-drills.test.tsx`, `apps/web/test/approval-drills-page.test.tsx`.
