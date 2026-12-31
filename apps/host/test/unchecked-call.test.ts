// REV-021 R1 (QA-006, 31 Dec): when the floor hook cannot finish its checks (its deadline, or a commit or push secret scan
// that cannot complete), it asks, and canUseTool, which allows what the rules allow and does not repeat the scan, must
// never then allow it: a watched session is asked, one no one watches or one on Max approval is refused (retryable).
import { describe, expect, it, vi } from "vitest"
import { createCanUseTool, UNCHECKED_RULE, type CanUseDeps } from "../src/canuse.js"
import { createFloorHook } from "../src/hooks.js"

const allow = { outcome: "allow" as const, ruleId: "safe-shell", reason: "ok", risk: 10, decidedBy: "rules" as const, policyHash: "h" }

function canUseWith(o: { unchecked: Map<string, string>; extreme?: boolean; unattended?: boolean; verdict?: typeof allow | { outcome: "deny"; ruleId: string; reason: string; risk: number; decidedBy: "rules"; policyHash: string } }) {
  const request = vi.fn(async () => ({ outcome: "deny", channel: "desktop", waitedMs: 1 }))
  const records: Array<{ event: string }> = []
  const deps = {
    sessionId: "s1",
    cwd: "C:/p",
    project: "proj",
    approver: { evaluate: async () => o.verdict ?? allow },
    broker: { request },
    audit: { record: async (r: { event: string }) => (records.push(r), true) },
    kill: () => false,
    policy: () => undefined,
    engine: {},
    pwsh: undefined,
    decided: new Set<string>(),
    uncheckedCalls: o.unchecked,
    extreme: () => o.extreme === true,
    refuseUnattended: () => o.unattended === true,
    log: () => undefined,
  } as unknown as CanUseDeps
  const canUse = createCanUseTool(deps)
  const call = () => canUse("Bash", { command: "git push origin main" }, { toolUseID: "t1", signal: new AbortController().signal } as never)
  return { call, request, records }
}

describe("a call the floor hook could not finish checking (REV-021 R1)", () => {
  it("is marked by the hook when its secret scan cannot complete, and by its deadline", async () => {
    const unchecked = new Map<string, string>()
    const base = {
      mode: () => "auto",
      approver: { evaluate: async () => allow },
      verdicts: new Map(),
      sessionId: "s",
      cwd: process.cwd(),
      policy: () => undefined,
      pwsh: undefined,
      audit: { record: async () => true },
      kill: () => false,
      decided: new Set<string>(),
      onEvent: () => undefined,
      log: () => undefined,
      uncheckedCalls: unchecked,
    }
    const push = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git push origin main" }, tool_use_id: "scan-1", cwd: process.cwd(), session_id: "x" }
    const failing = createFloorHook({ ...base, commitScanner: async () => Promise.reject(new Error("could not read")) } as never)
    const out = (await failing(push as never, "scan-1", { signal: new AbortController().signal })) as { hookSpecificOutput?: { permissionDecision?: string } }
    expect(out.hookSpecificOutput?.permissionDecision).toBe("ask")
    expect(unchecked.get("scan-1")).toMatch(/secret scan/)
    // A scanner that never answers: the hook's deadline asks and marks it; the body finishing later does not clear it.
    let release: () => void = () => undefined
    const stalled = createFloorHook({ ...base, hookDeadlineMs: 100, commitScanner: () => new Promise((r) => (release = () => r([]))) } as never)
    const late = (await stalled({ ...push, tool_use_id: "scan-2" } as never, "scan-2", { signal: new AbortController().signal })) as { hookSpecificOutput?: { permissionDecision?: string } }
    expect(late.hookSpecificOutput?.permissionDecision).toBe("ask")
    release()
    await new Promise((r) => setTimeout(r, 50))
    expect(unchecked.get("scan-2")).toMatch(/time limit/)
  })

  // R-466 (Everworld, 31 Dec): on a busy computer one git step of the scan can be cut off. A scan that fails quickly is
  // tried once more, and the reason is logged; only a scan that fails both times is unchecked.
  it("tries a failed scan once more, and is unchecked only when that fails too", async () => {
    const unchecked = new Map<string, string>()
    const logged: string[] = []
    const base = {
      mode: () => "auto",
      approver: { evaluate: async () => allow },
      verdicts: new Map(),
      sessionId: "s",
      cwd: process.cwd(),
      policy: () => undefined,
      pwsh: undefined,
      audit: { record: async () => true },
      kill: () => false,
      decided: new Set<string>(),
      onEvent: () => undefined,
      log: (l: string) => logged.push(l),
      uncheckedCalls: unchecked,
    }
    const push = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git push origin main" }, tool_use_id: "retry-1", cwd: process.cwd(), session_id: "x" }
    let tries = 0
    const flaky = createFloorHook({ ...base, commitScanner: async () => (++tries === 1 ? Promise.reject(new Error("git did not answer in 20 seconds")) : []) } as never)
    await flaky(push as never, "retry-1", { signal: new AbortController().signal })
    expect(tries).toBe(2)
    expect(unchecked.has("retry-1")).toBe(false)
    expect(logged.join("\n")).toMatch(/not scanned in \d+ s \(git did not answer in 20 seconds\); trying once more/)
    let always = 0
    const broken = createFloorHook({ ...base, commitScanner: async () => (always++, Promise.reject(new Error("could not read"))) } as never)
    const out = (await broken({ ...push, tool_use_id: "retry-2" } as never, "retry-2", { signal: new AbortController().signal })) as { hookSpecificOutput?: { permissionDecision?: string } }
    expect(always).toBe(2)
    expect(out.hookSpecificOutput?.permissionDecision).toBe("ask")
    expect(unchecked.get("retry-2")).toMatch(/secret scan/)
  })

  it("is asked, never allowed, in a watched session, though the rules allow it", async () => {
    const t = canUseWith({ unchecked: new Map([["t1", "the secret scan of this commit or push could not be completed"]]) })
    await t.call()
    expect(t.request).toHaveBeenCalledTimes(1)
    expect((t.request.mock.calls[0] as unknown as [{ verdict: { ruleId: string } }])[0].verdict.ruleId).toBe(UNCHECKED_RULE)
  })

  it("is refused (retryable), never asked or allowed, on Max approval and in a session no one watches", async () => {
    for (const o of [{ extreme: true }, { unattended: true }]) {
      const t = canUseWith({ unchecked: new Map([["t1", "its checks ran past their time limit"]]), ...o })
      const r = await t.call()
      expect(r?.behavior, JSON.stringify(o)).toBe("deny")
      expect((r as { message?: string }).message).toMatch(/Try it again in a moment/)
      expect(t.request).not.toHaveBeenCalled()
      expect(t.records.map((x) => x.event)).toContain("unchecked_call_refused")
    }
  })

  it("leaves a deny from the rules a deny, and an unmarked call as before", async () => {
    const denied = canUseWith({ unchecked: new Map([["t1", "x"]]), verdict: { ...allow, outcome: "deny", ruleId: "destructive-shell" } })
    expect((await denied.call())?.behavior).toBe("deny")
    expect(denied.request).not.toHaveBeenCalled()
    const plain = canUseWith({ unchecked: new Map() })
    expect((await plain.call())?.behavior).toBe("allow")
  })
})
