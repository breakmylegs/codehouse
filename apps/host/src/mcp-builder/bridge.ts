/**
 * O39: a server you built, as an in-process MCP server a session can load (type "sdk"; this computer's policy loads
 * no stdio or http server in a session). It passes the tool list and each call to the running server as they are, so
 * nothing about its tools is rewritten here. Each call still reaches canUseTool as mcp__built-<name>__<tool>, so the
 * floor, the rules and the audit decide it like any other server's (an unknown server asks), and what it returns counts
 * as untrusted (provenance.ts).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk"
import type { McpRunner } from "./runner.js"

/** The name a session knows a built server by: never the Companion's, never another source's. */
export const bridgeName = (name: string) => `built-${name}`

/** The bridges sessions hold now, by server, so each can say when its tools change. */
const live = new Map<string, Set<McpServer>>()
const made = new WeakMap<McpServer, number>()

/**
 * Owner, 7 Dec: a server that started, or whose tools changed, tells each session holding it (tools/list_changed), so
 * Claude Code lists its tools again: one that was stopped when the session began shows its tools once it runs.
 */
export function toolsChanged(name: string): number {
  let told = 0
  for (const mcp of live.get(name) ?? []) {
    if (!mcp.isConnected()) {
      // One the SDK kept no use for (it keeps the instance it has by that name) never connects: let it go.
      if (Date.now() - (made.get(mcp) ?? 0) > 60_000) live.get(name)?.delete(mcp)
      continue
    }
    void mcp.server.sendToolListChanged().catch(() => undefined)
    told++
  }
  return told
}

/** A fresh in-process server for one session (an instance connects once). */
/** Owner, 8 Dec: how long a call waits for a server that is starting again after a drop, before it fails. */
export const RECONNECT_WAIT_MS = 30_000
/** A call's own time: longer than the MCP client's 60 s, since a write commits the server's config first. */
export const CALL_TIMEOUT_MS = 300_000

export function bridgeFor(runner: Pick<McpRunner, "client"> & Partial<Pick<McpRunner, "waitForRunning">>, name: string): McpSdkServerConfigWithInstance {
  const mcp = new McpServer({ name: bridgeName(name), version: "1" }, { capabilities: { tools: { listChanged: true } } })
  const set = live.get(name) ?? new Set<McpServer>()
  live.set(name, set)
  for (const old of set) if (!old.isConnected() && Date.now() - (made.get(old) ?? 0) > 60_000) set.delete(old)
  set.add(mcp)
  made.set(mcp, Date.now())
  mcp.server.onclose = () => set.delete(mcp)
  // E-004 (ADR 0038): while its tools differ from the ones you trusted, Claude is shown none of them (a changed
  // description never reaches it) and every call is refused, saying why.
  mcp.server.setRequestHandler(ListToolsRequestSchema, async () => {
    const live = runner.client(name)
    return { tools: live && !live.held ? live.tools : [] }
  })
  mcp.server.setRequestHandler(CallToolRequestSchema, async (req) => {
    // Owner, 8 Dec: one that dropped and is starting again by itself is waited for, so the call goes through once it is back.
    if (!runner.client(name) && runner.waitForRunning) await runner.waitForRunning(name, RECONNECT_WAIT_MS)
    const live = runner.client(name)
    if (!live)
      return {
        isError: true,
        content: [{ type: "text" as const, text: `The MCP server ${name} is not running. Start it with mcp__companion__start_mcp_server, or in Codehouse, MCP.` }],
      }
    if (live.held)
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: `The MCP server ${name} offers changed tools that Codehouse could not record, so it refuses its calls. Accept them in Codehouse, MCP.`,
          },
        ],
      }
    try {
      return await live.client.callTool({ name: req.params.name, arguments: req.params.arguments ?? {} }, undefined, {
        timeout: CALL_TIMEOUT_MS,
        resetTimeoutOnProgress: true,
      })
    } catch (e) {
      // Never sent again by itself: a write may have run before the connection broke.
      if (runner.client(name)?.client === live.client) throw e
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: `The connection to the MCP server ${name} broke during this call (${(e as Error).message}). It may or may not have run. Codehouse is connecting again by itself: check what the call should have changed before trying it again.`,
          },
        ],
      }
    }
  })
  return { type: "sdk", name: bridgeName(name), instance: mcp }
}
