// A session no one is watching (a routine started it) is never left waiting for a person. R-506 (1 Jan 2027): with no
// Codehouse rules, what Claude Code's settings leave open is refused there; that is tested in auto-mode.test.ts, "with no
// Codehouse rules (R-506)". What stays here is what a routine's session is, and that questions and plans are refused.
import { describe, expect, it, vi } from "vitest"
import type { Verdict } from "@gatehouse/shared"
import { createCanUseTool, UNATTENDED_REFUSE_RULE, type CanUseDeps } from "../src/canuse.js"
import { routineSessionOptions } from "../src/routines.js"
import { UNATTENDED_GIT_ENV } from "../src/sessions.js"

function setup(o: { unattended: boolean }) {
  const request = vi.fn(async () => ({ outcome: "deny", channel: "desktop", waitedMs: 1 }))
  const records: Array<{ event: string; verdict: Verdict }> = []
  const deps = {
    sessionId: "s1",
    cwd: "C:/work/worker-1",
    project: "worker-1",
    broker: { request },
    audit: {
      record: async (r: { event: string; verdict: Verdict }) => {
        records.push(r)
        return true
      },
    },
    kill: () => false,
    decided: new Set<string>(),
    log: () => undefined,
    unattended: () => o.unattended,
  } as unknown as CanUseDeps
  const call = (tool: string, input: Record<string, unknown>) =>
    createCanUseTool(deps)(tool, input, { toolUseID: `t${Math.random()}`, signal: new AbortController().signal } as never)
  return { call, request, records }
}

describe("a session no one is watching", () => {
  it("is what a routine's session is", () => {
    expect(routineSessionOptions({ id: "r", name: "n", folder: "C:/work", prompt: "p" } as never)).toMatchObject({ unattended: true })
  })

  it("N1/N2: is refused a question or a plan at once, recorded, never shown to a person (Everworld, 29 Dec)", async () => {
    for (const tool of ["AskUserQuestion", "ExitPlanMode"]) {
      const s = setup({ unattended: true })
      const r = (await s.call(tool, { questions: [{ question: "Which?" }] })) as { behavior: string; message?: string }
      expect(r.behavior, tool).toBe("deny")
      expect(r.message, tool).toMatch(new RegExp(`No one is watching this session.*${UNATTENDED_REFUSE_RULE}`))
      expect(s.request, tool).not.toHaveBeenCalled()
      expect(s.records.map((x) => x.event), tool).toContain("unattended_refused")
    }
    // A session someone is watching still asks.
    const watched = setup({ unattended: false })
    await watched.call("AskUserQuestion", { questions: [{ question: "Which?" }] })
    expect(watched.request).toHaveBeenCalled()
  })

  it("N18: git in a session no one is watching never waits for a person (Everworld, 30 Dec)", () => {
    expect(UNATTENDED_GIT_ENV).toMatchObject({ GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_HTTP_LOW_SPEED_TIME: "30" })
    // Nothing that changes where git connects.
    expect(Object.keys(UNATTENDED_GIT_ENV).some((k) => /SSH|CONFIG|DIR|ASKPASS|PROXY/.test(k))).toBe(false)
  })

  it("N1/N3: an interval routine never runs under Max approval, so a run is one task (Everworld, 29 Dec)", () => {
    const base = { id: "r", name: "n", folder: "C:/work", prompt: "p", days: [], time: "00:00", enabled: true, extreme: true }
    expect(routineSessionOptions({ ...base, every: 5 } as never)).not.toHaveProperty("extreme")
    expect(routineSessionOptions(base as never)).toMatchObject({ extreme: true })
  })
})
