# 0065: Which lines an agent session wrote, in the Agent Trace format (E-029, enhancements rank 29)

Status: accepted, 2 Dec 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices below
taken as the owner's standing rule says, and listed for the owner).

## Context

D-030 notes each session commit with its session and audit record, per commit. Nothing said which lines in it came
from the agent, in a form other tools read. Agent Trace (agent-trace.dev, an open RFC from January 2026, schema v1) is
the emerging cross-tool format.

## Decision

- **After each commit a session makes**, right after D-030's note: an Agent Trace record as a git note on the commit,
  under `refs/notes/agent-trace`, made the same way as D-030's (no credentials, Codehouse as the notes author, never
  pushed). Storage is left to implementers by the spec; git notes keep it beside the commit.
- **What it holds**: the schema's fields only (version "1.0", a random id, the time, `vcs` git and the commit,
  `tool` Codehouse, `files`), and `metadata` naming the Codehouse session. Each file's added and changed lines as
  1-based, inclusive ranges from git's diff of the commit, each with a short SHA-256 of its text. A file the session
  wrote or edited with its own tools is `ai` with the model (`anthropic/<model>`); any other file in the commit is
  `unknown`, never claimed. Never a prompt, a transcript or the lines' text (invariant 12).
- **Where it shows**: "Why is line N like this?" (D-081) adds what the record says of the line, cited to the note.
- **Choices taken, for the owner to confirm**: `ai` is per file (a person's edit to a file the session also wrote in the
  same commit is counted as the agent's); `tool.version` says "unknown" for now; the file view's own gutter does not
  mark lines yet (Why is line N does).

## Consequences

- No invariant is touched (the record is ranges, hashes and names). Tests: `apps/host/test/agent-trace.test.ts`;
  regressions `apps/host/test/why.test.ts`, `apps/host/test/lineage.test.ts`.
