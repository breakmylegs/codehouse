# 0066: Work done twice for nothing (E-030, enhancements rank 30)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Re-reading an unchanged file, running the same search again and running the tests again with nothing changed cost
tokens in every session, and a line in CLAUDE.md fixes it once. D-077 covers unused instructions, not this.

## Decision

- **The session's menu, Duplicate work**: from the conversation on screen, a file read again with nothing changed
  since (the same file, offset and limit), the same Grep or Glob again, and the same test command again, each with
  how many times and roughly the tokens it cost to read again (about four characters a token).
- **"Nothing changed"** is judged safely: an edit or write ends every repeat of a search or test run and every read of
  that file; any other shell command (a checkout, a build) ends them all; a failed call is never counted.
- **For CLAUDE.md**: one line for each kind found, shown and copied on your click; nothing is written to the project.
- **Choices taken, for the owner to confirm**: the current conversation only (not across sessions or projects yet);
  subagent calls left out.

## Consequences

- No invariant is touched; nothing is sent or recorded. Tests: `apps/web/test/duplicates.test.tsx`.
