# 0070: A shared scratchpad per project (E-034, enhancements rank 34)

Status: accepted, 3 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

Parallel sessions repeat each other's discoveries and step on each other's work. E-050's locks and E-055's handover
notes are per session; nothing was shared between the sessions working in one project.

## Decision

- **Notes per project**: the Companion's `read_project_notes` and `add_project_note` (at most 1000 characters, "never a
  secret"), and the session's menu, Project notes, where you read, add and remove them (adding and removing at the
  computer only, recorded). A session adding a note is recorded by its length and taint, not its words.
- **One project's, never another's**: kept in Codehouse's data folder by the project's real folder (a hash of its
  path), so two projects of the same name never share; a worktree counts as the main repository it came from, so the
  sessions in a project's worktrees share its notes. At most 200 notes, each redacted; writes are queued so two
  sessions adding at once never lose a note.
- **A note carries its writer's taint** (D-016, D-017): each note is marked with the session's taint when written. A
  session that reads a note another session wrote while tainted counts as having read untrusted content (the notes'
  words become values from outside), so a note cannot launder an injection into a session that never read it.
- **Choices taken, for the owner to confirm**: not shown on the phone; a note you add is untainted; chats have no notes.

## Consequences

- Threat model T193. Tests: `apps/host/test/scratchpad.test.ts`, `apps/companion/test/notes.test.ts`,
  `apps/web/test/project-notes.test.tsx`.
