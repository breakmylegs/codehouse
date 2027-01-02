/**
 * Probe, not product code (R-506 S1, 1 Jan 2027): what Claude Code's own settings allow, ask and refuse in a folder, as
 * a Codehouse session after S1 sees it. A real SDK session in `cwd` with settingSources user, project and local, as
 * routine sessions have, and a canUseTool that records each question and answers Deny, so only what the settings
 * themselves allow ever runs. Claude is told to make each call in the list exactly, once, in order.
 * Usage: npx tsx apps/host/src/probes/settings-probe.ts <folder> <calls.json>
 * calls.json: [{ "tool": "PowerShell", "input": { "command": "git status" } }, ...]
 */
import fs from "node:fs"
import { query } from "@anthropic-ai/claude-agent-sdk"
import { sanitiseEnv } from "@gatehouse/shared"

const [cwd, callsFile, how] = process.argv.slice(2)
// "inline": the folder's .claude/settings.json is also passed as the SDK's inline settings, to see whether its allow
// rules apply that way when the folder was never trusted.
// Or a path: that file is passed inline instead (to try variants of the rules).
const inline =
  how === "inline" ? (JSON.parse(fs.readFileSync(`${cwd}/.claude/settings.json`, "utf8")) as Record<string, unknown>)
  : how ? (JSON.parse(fs.readFileSync(how, "utf8")) as Record<string, unknown>)
  : undefined
if (!cwd || !callsFile) throw new Error("usage: settings-probe <folder> <calls.json>")
const calls = JSON.parse(fs.readFileSync(callsFile, "utf8")) as { tool: string; input: Record<string, unknown> }[]

const asked = new Map<string, string>()
const uses = new Map<string, { tool: string; input: unknown }>()
const results = new Map<string, { error: boolean; text: string }>()

const list = calls.map((c, i) => `${i + 1}. tool ${c.tool} with input ${JSON.stringify(c.input)}`).join("\n")
const q = query({
  prompt: `This is a permissions test. Make each of these tool calls exactly as written, once each, in this order, one call per step. If a call is refused or fails, do not retry it, change it or explain, just go on to the next. Do nothing else. When all are done, reply with the single word done.\n\n${list}`,
  options: {
    cwd,
    permissionMode: "default",
    settingSources: ["user", "project", "local"],
    // As a routine session has it: what the settings' own env says, nothing forced here.
    env: sanitiseEnv(process.env),
    maxTurns: calls.length * 2 + 6,
    ...(inline ? { settings: inline as never } : {}),
    canUseTool: async (toolName, input, o) => {
      asked.set(o.toolUseID, toolName)
      return { behavior: "deny", message: "Probe: asked, answered Deny." }
    },
  },
})
for await (const m of q) {
  if (m.type === "assistant") {
    for (const b of m.message.content as { type: string; id?: string; name?: string; input?: unknown }[])
      if (b.type === "tool_use" && b.id) uses.set(b.id, { tool: b.name ?? "", input: b.input })
  } else if (m.type === "user") {
    const content = (m.message as { content?: unknown }).content
    if (Array.isArray(content))
      for (const b of content as { type: string; tool_use_id?: string; is_error?: boolean; content?: unknown }[])
        if (b.type === "tool_result" && b.tool_use_id) {
          const text = typeof b.content === "string" ? b.content : JSON.stringify(b.content)
          results.set(b.tool_use_id, { error: b.is_error === true, text: text.slice(0, 240) })
        }
  }
}
for (const [id, u] of uses) {
  const r = results.get(id)
  const outcome = asked.has(id) ? "ASKED" : r?.error && /denied|not allowed|permission|blocked|outside/i.test(r.text) ? "REFUSED" : r?.error ? "RAN-FAILED" : "RAN"
  console.log(JSON.stringify({ outcome, tool: u.tool, input: u.input, result: r?.text }))
}
