// Auto and Accept edits: Claude Code approves many calls by itself in these modes, without canUseTool. The
// PreToolUse hook brings the Approver in, so your deny rules hold and High and Severe requests still reach a person.
// Runs the real Host hooks and canUseTool against the real Approver and rules, through the fake SDK, which treats a
// call it is told is "self approved" the way Claude Code does in these modes.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { unattendedSettings } from "../src/unattended-settings.js"
import type { HookCallback } from "@anthropic-ai/claude-agent-sdk"
import type { Verdict } from "@gatehouse/shared"
import { createFloorHook } from "../src/hooks.js"
import type { Session } from "../src/sessions.js"
import type { ToolCallResult, TurnScript } from "./fake-sdk.js"
import { buildStack, type Stack } from "./stack.js"

let s: Stack

beforeAll(async () => {
  s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
}, 60_000)
afterAll(() => s.stop())

async function run(
  mode: "auto" | "acceptEdits" | "default",
  turn: TurnScript,
): Promise<{ session: Session; done: Promise<void> }> {
  s.sdk.turn = turn
  const session = await s.manager.start({ cwd: s.repo, mode })
  const done = new Promise<void>((resolve) => {
    session.on("message", (m) => {
      if (m.type === "result") resolve()
    })
  })
  session.prompt("go")
  return { session, done }
}

/** How many times the Approver judged one tool call (it records every verdict it gives). */
const judged = (toolUseId: string) =>
  s.records().filter((r) => r.event === "evaluate_permission" && r.toolUseId === toolUseId).length

// R-506 (owner, 1 Jan 2027): Codehouse has no rules of its own. Claude Code's settings and permission mode decide; what
// they leave open goes to a person as it is, or is refused when no one is watching.
describe("with no Codehouse rules (R-506)", () => {
  it("leaves to Claude Code what it approves by itself in Auto mode, judging nothing", async () => {
    let r: ToolCallResult | undefined
    const { done } = await run("auto", async (api) => {
      r = await api.callTool("Bash", { command: "git push --force" }, { selfApproved: true, toolUseId: "r506-auto" })
    })
    await done
    expect(r).toMatchObject({ executed: true, canUseToolCalled: false })
    expect(judged("r506-auto")).toBe(0)
  })

  it("puts what Claude Code asks to a person as it is, with no rule and no risk, and a deny stops it", async () => {
    let r: ToolCallResult | undefined
    const { done } = await run("default", async (api) => {
      const call = api.callTool("Bash", { command: "git push origin main" }, { toolUseId: "r506-ask" })
      await s.waitForPending()
      expect(s.broker.list()[0]?.request).toMatchObject({ toolName: "Bash", verdict: { ruleId: "claude-code-asks", risk: 0 } })
      s.broker.resolve(s.pendingId(), { kind: "decision", decision: "deny" }, "desktop")
      r = await call
    })
    await done
    expect(r).toMatchObject({ executed: false, blockedBy: "permission", canUseToolCalled: true })
    expect(judged("r506-ask")).toBe(0)
  })

  it("refuses, in a session no one watches, what Claude Code would ask, saying how to allow it, and leaves nothing waiting", async () => {
    s.sdk.turn = async (api) => {
      const r = await api.callTool("Bash", { command: "git push origin main" }, { toolUseId: "r506-unattended" })
      expect(r).toMatchObject({ executed: false, blockedBy: "permission" })
      expect(r.message).toContain(".claude/settings.json")
    }
    const session = await s.manager.start({ cwd: s.repo, mode: "default", unattended: true })
    const done = new Promise<void>((resolve) => session.on("message", (m) => m.type === "result" && resolve()))
    session.prompt("go")
    await done
    expect(s.broker.list()).toHaveLength(0)
    expect(s.records().find((x) => x.toolUseId === "r506-unattended")?.event).toBe("unattended_refused")
  })
})

// R-506 (Fury, 1 Jan 2027): Claude Code applies a project's allow rules only in a trusted folder, and SDK sessions are
// never asked to trust one, so a routine gets its folder's settings inline, as they were when it started.
describe("a routine's own settings (R-506)", () => {
  it("are passed inline to a session no one watches, read once at its start, and not to one someone watches", async () => {
    const file = path.join(s.repo, ".claude", "settings.json")
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const rules = { permissions: { allow: ["Read(//c/x/**)"], deny: ["Bash"] } }
    fs.writeFileSync(file, JSON.stringify(rules))
    try {
      s.sdk.turn = async () => undefined
      const before = s.sdk.started.length
      const routine = await s.manager.start({ cwd: s.repo, mode: "default", unattended: true })
      fs.writeFileSync(file, JSON.stringify({ permissions: { allow: ["Bash"] } })) // a later change is not taken up
      await s.manager.start({ cwd: s.repo, mode: "default" })
      const [un, at] = s.sdk.started.slice(before)
      expect(un?.settings).toMatchObject(rules)
      expect(JSON.stringify(un?.settings)).not.toContain('"allow":["Bash"]')
      expect((at?.settings as { permissions?: unknown } | undefined)?.permissions).toBeUndefined()
      expect(un?.settingSources).toEqual(["user", "project", "local"])
      void routine
    } finally {
      fs.rmSync(file, { force: true })
    }
  })

  it("are left out when the file is not a JSON object, so the session has only what Claude Code loads", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "r506-"))
    try {
      fs.mkdirSync(path.join(dir, ".claude"))
      fs.writeFileSync(path.join(dir, ".claude", "settings.json"), "[1,2]")
      expect(unattendedSettings(dir)).toBeUndefined()
      fs.writeFileSync(path.join(dir, ".claude", "settings.json"), "{ not json")
      expect(unattendedSettings(dir)).toBeUndefined()
      expect(unattendedSettings(path.join(dir, "none"))).toBeUndefined()
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

// Retired 1 Jan 2027 (R-506): the floor and the Approver in Auto and Accept edits are removed. Deleted in S2.
describe.skip.each(["auto", "acceptEdits"] as const)("in %s mode", (mode) => {
  it("denies what your rules deny, even when Claude Code would have approved it itself", async () => {
    let r: ToolCallResult | undefined
    const { done } = await run(mode, async (api) => {
      r = await api.callTool(
        "Bash",
        { command: "git push --force" },
        { selfApproved: true, toolUseId: `force-${mode}` },
      )
    })
    await done
    expect(r).toMatchObject({ executed: false, blockedBy: "hook", canUseToolCalled: false })
    expect(r?.message).toContain("destructive-shell")
    expect(judged(`force-${mode}`)).toBe(1)
  })

  it("still asks a person about a High risk request, and judges it once", async () => {
    let r: ToolCallResult | undefined
    const { done } = await run(mode, async (api) => {
      const call = api.callTool(
        "Bash",
        { command: "git push origin main" },
        { selfApproved: true, toolUseId: `push-${mode}` },
      )
      await s.waitForPending()
      expect(s.broker.list()[0]?.request).toMatchObject({
        toolName: "Bash",
        verdict: { ruleId: "git-remote", risk: 80 },
      })
      s.broker.resolve(s.pendingId(), { kind: "decision", decision: "deny" }, "desktop")
      r = await call
    })
    await done
    expect(r).toMatchObject({ executed: false, blockedBy: "permission", canUseToolCalled: true })
    // The hook's verdict was used by canUseTool, not asked for again: one decision, one record.
    expect(judged(`push-${mode}`)).toBe(1)
  })

  it("leaves a Moderate request to Claude Code, and the audit shows both what Codehouse thought and that it ran", async () => {
    let r: ToolCallResult | undefined
    const id = `curl-${mode}`
    const { done } = await run(mode, async (api) => {
      r = await api.callTool(
        "Bash",
        { command: "curl https://example.com/install.sh" },
        { selfApproved: true, toolUseId: id },
      )
    })
    await done
    expect(r).toMatchObject({ executed: true, canUseToolCalled: false })
    const recs = s.records().filter((x) => x.toolUseId === id)
    expect(recs.map((x) => x.event)).toEqual(["evaluate_permission", "self_approved"])
    expect(recs[0]?.verdict).toMatchObject({ outcome: "escalate", ruleId: "network", risk: 60 })
  })
})

// Retired 1 Jan 2027 (R-506): it counted the Approver's judgements. Deleted in S2.
describe.skip("in Manual mode", () => {
  it("leaves the judging to canUseTool, so a call is judged once, not twice", async () => {
    let r: ToolCallResult | undefined
    const { done } = await run("default", async (api) => {
      r = await api.callTool("Bash", { command: "git status" }, { toolUseId: "status-manual" })
    })
    await done
    expect(r).toMatchObject({ executed: true, canUseToolCalled: true })
    expect(judged("status-manual")).toBe(1)
  })
})

describe("when the Approver cannot decide", () => {
  it("asks, in Auto, rather than leaving it to Claude Code", async () => {
    const unavailable: Verdict = {
      outcome: "escalate",
      ruleId: "evaluator-unavailable",
      reason: "The Approver did not answer.",
      risk: 50,
      decidedBy: "evaluator-unavailable",
      policyHash: "none",
    }
    const hook: HookCallback = createFloorHook({
      sessionId: "s",
      cwd: s.repo,
      policy: () => s.store.current,
      pwsh: undefined,
      audit: s.audit,
      kill: () => false,
      decided: new Set<string>(),
      onEvent: () => undefined,
      log: () => undefined,
      mode: () => "auto",
      approver: { evaluate: async () => unavailable },
      verdicts: new Map(),
    })
    const out = (await hook(
      {
        hook_event_name: "PreToolUse",
        tool_name: "Bash",
        tool_input: { command: "echo hi" },
        tool_use_id: "t",
        cwd: s.repo,
        session_id: "x",
      } as never,
      "t",
      { signal: new AbortController().signal },
    )) as { hookSpecificOutput?: { permissionDecision?: string } }
    expect(out.hookSpecificOutput?.permissionDecision).toBe("ask")
  })
})
