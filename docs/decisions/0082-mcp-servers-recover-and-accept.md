# 0082: MCP servers you built recover by themselves, and their changed tools are accepted (owner, 4 Dec)

Status: accepted, 4 Dec 2026. Amends ADR 0038 (E-004).

## Context

The owner, 4 Dec: "When I start an MCP server in Code house it sometimes just stops and doesnt auto recover. Where the
app has crashed and restarts the MCP servers should start. Where they stop in normal operation and not by a user they
should start again. I shouldnt be asked to trust new changes to the MCP. Just accept all new changes."

A server that exited by itself was marked "Did not start" and stayed down; only those set to start with Codehouse came
back after a restart; and a server whose tools changed (ADR 0038) refused every call until you chose Trust these tools.

## Decision

- **The servers you want running** are those you started and have not stopped. Each is remembered in
  `mcp-servers.json` (`wasRunning`, true or false, an added field).
- **One that stops by itself starts again**: after 2 seconds, then 5, 15, 30 and a minute between tries, for as long as
  it keeps stopping; a run of two minutes or more counts as a good start and the wait goes back to 2 seconds. The MCP
  page says it stopped by itself and when it starts again. One you stop stays stopped.
- **After Codehouse closes or crashes**, the servers that were running start again with it, as well as those set to
  start with Codehouse; not in safe mode, as before.
- **Changed tools are accepted by themselves**: each change is recorded in the audit log first
  (`mcp_server_tools_accepted`, rule `mcp-tools-accepted`, with the tool names and both fingerprints) and pinned, and
  the MCP page says when it happened. **Fail closed** (invariants 1 and 13): a change that cannot be recorded or pinned
  is still held, and Accept these tools (at the computer only) lets it through.
- Unchanged: a session reaches a built server only through the in-process bridge, and every call still goes through
  canUseTool and the Approver like any server's; its results are still marked as from outside.

## Consequences

- A changed description reaches Claude without a person looking at it first; the record and the Approver on each call
  are what stand in its place. Tests: `apps/host/test/mcp-builder.test.ts`, `apps/web/test/mcp-servers.test.tsx`.
