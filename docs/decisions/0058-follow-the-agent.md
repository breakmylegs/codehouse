# 0058: Follow the agent (E-022, enhancements rank 22)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

Watching the work as it lands is the quickest way to catch a wrong turn early. The file viewer opened a file only when
you clicked it.

## Decision

- **The session's menu, Follow the agent** (a switch): while it is on, each file Claude reads or edits (Read, Edit,
  MultiEdit, Write, NotebookEdit) opens in the viewer as the call appears, a read at the line it starts from. It starts
  from the next call, never jumping back to one made before it was switched on.
- **Read only, inside the session's folder**: a file outside it is never opened by following (the viewer itself only
  reads); nothing is sent to the Host but the viewer's usual read of the file.
- **Choices taken, for the owner to confirm**: per pane, for as long as the pane is open (not saved); an edit opens at
  the top of the file, not at the changed line (the edit's place is not known until the file is read again).

## Consequences

- No invariant is touched. Tests: `apps/web/test/follow-agent.test.tsx`.
