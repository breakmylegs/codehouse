# 0038: Pinning the tools of a server you built (E-004, enhancements rank 4)

Status: accepted, 30 Nov 2026 (the owner: "deep research 50 enhancements ... and then implement them"; the choices
below taken safety first, as the owner's standing rule says, and listed for the owner).

## Context

What an MCP server says about its tools (names, descriptions, input schemas, hints) goes straight into Claude's
context. A server that changes them after you trusted it can steer Claude without any call being unusual: the
"rug pull" in the research (`docs/plan/enhancements-50.md`, rank 4), where a description is rewritten to tell Claude to
read and send something. The rules see each call by tool name, so a reworded description passes them unchanged. The
servers you build in Codehouse (O39) are edited by a session, and can reach other systems (the Home Assistant servers
over ssh, for one), so they are where this matters here.

## Decision

- **Pinned on the first start**: Codehouse records a SHA-256 fingerprint of each tool's name, title, description,
  input schema and hints, in name order with object keys sorted, as `pinnedTools` in `mcp-servers.json` (added; older
  copies keep it untouched).
- **A change holds the server** (`runner.ts`, `bridge.ts`): a later start whose fingerprint differs keeps running, but
  sessions are shown none of its tools (so the changed text never reaches Claude) and every call is refused, saying
  why. The MCP page shows the tools it now offers, with their descriptions, and **Trust these tools**.
- **Trusting is at the computer only** (`POST /api/mcp-servers/:name/trust`): recorded first (invariant 13), refused
  for a request through Neighbourhood Watch, and only for a running server, so you trust what you can see.
- **Fail closed** (invariant 1): a first pin that cannot be saved holds the server too.
- **Choices taken, for the owner to confirm**: a builder session's own edits hold the server too, so after changing a
  server's tools you trust them once on the MCP page; and the hold covers only the servers you built, since every other
  MCP server reaches a session through Claude Code itself, which Codehouse does not stand between.

## Consequences

- Threat model T182. Tests: `apps/host/test/mcp-builder.test.ts`, the pin, hold and trust case and the fingerprint
  case.
