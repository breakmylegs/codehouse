# 0043: A secret in what you send is held first (E-009, enhancements rank 9)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices
below taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

The commonest leak is a person pasting a log or a .env file into the chat. Codehouse guarded what Claude commits and
pushes (G22, D-058) and what it fetches, but not what you send: a key in a prompt goes to Anthropic and stays in the
conversation. `docs/plan/enhancements-50.md` ranks this ninth (OWASP LLM02).

## Decision

- **Checked before anything goes** (`Workspace.tsx` submit, `lib/promptSecrets.ts`): your words, commands included,
  and each large paste are checked before they are kept for recall, attached or sent.
- **The Host's own patterns** (`POST /api/prompt-secrets`, `prompt-secrets.ts`): the commit scan's kinds (keys and
  tokens of the main providers, a private key, a password in a web address, a card number), read line by line, so the
  two never drift apart. The answer names the kinds and gives each text redacted by the audit's own redaction
  (invariant 12); the text is not kept, logged or recorded, and the answer is never cached.
- **Your choice, nothing sent until you make it**: **Take them out** puts the redacted text back in the box and the
  paste card for you to read and send; **Send as it is** sends it unchanged, once; **Keep editing**. Where the
  redaction cannot take everything out, Take them out is not offered.
- **Never blocks sending by itself failing**: a Host that cannot check (an older one) lets the message go, as before.
- **Choice taken, for the owner to confirm**: turning a pasted value into a one-command secret (T-135) is not offered in
  this step; Take them out, then a request_secret, does the same by hand.

## Consequences

- Threat model T184. Tests: `apps/host/test/prompt-secrets.test.ts`, `apps/web/test/secret-paste-guard.test.tsx`, and
  a case in `apps/web/test/paste-card.test.tsx`.
