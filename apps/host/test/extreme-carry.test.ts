// Extreme approval never waits on you: questions get the recommended answer, plans are approved, and the session
// carries on with its build queue by itself until it is empty (owner, 30 Oct; CLAUDE.md invariant 3).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { CARRY_ON_PROMPT, RESUME_PROMPT } from "../src/carry-on.js"
import type { Session } from "../src/sessions.js"
import type { ToolCallResult } from "./fake-sdk.js"
import { buildStack, type Stack } from "./stack.js"

let s: Stack
beforeAll(async () => {
  s = await buildStack({
    hardTimeoutMs: 1500,
    phoneExpiryMs: 800,
    config: { extremeCarryOn: { turns: 3, usd: 100 } },
  })
}, 60000)
afterAll(() => s.stop())

const results = (session: Session) => {
  let n = 0
  session.on("message", (m) => {
    if (m.type === "result") n++
  })
  return () => n
}

describe("Extreme approval", () => {
  it("answers a question with the recommended option and records who answered", async () => {
    let r: ToolCallResult | undefined
    s.sdk.turn = async (api, text) => {
      if (text === CARRY_ON_PROMPT) return api.say("QUEUE EMPTY")
      r = await api.callTool("AskUserQuestion", {
        questions: [
          {
            question: "Which database?",
            options: [{ label: "SQLite" }, { label: "Postgres (Recommended)" }],
          },
        ],
      })
    }
    const session = await s.manager.start({ cwd: s.repo, extreme: true })
    session.prompt("build it")
    await vi.waitFor(() => expect(r).toBeDefined())
    expect(r).toMatchObject({ executed: true })
    expect(r?.input).toMatchObject({ answers: { "Which database?": "Postgres (Recommended)" } })
    expect(s.broker.list()).toEqual([])
    const rec = s
      .records()
      .filter((x) => x.event === "question_answered")
      .at(-1)
    expect(rec?.verdict).toMatchObject({ outcome: "allow", decidedBy: "extreme-mode" })
  })

  it("carries on by itself until Claude says the queue is empty, and records each time", async () => {
    let left = 2
    s.sdk.turn = async (api, text) => {
      await api.callTool("Glob", { pattern: "*.md" })
      if (text !== CARRY_ON_PROMPT) return api.say("Built the first item.")
      left--
      api.say(left > 0 ? "Built the next item." : "All done.\nQUEUE EMPTY")
    }
    const session = await s.manager.start({ cwd: s.repo, extreme: true })
    const count = results(session)
    const told: Array<{ type: string; data: Record<string, unknown> }> = []
    session.on("event", (e) => told.push(e))
    session.prompt("work through the build queue")
    // Each turn makes a tool call: a busy computer needs more than a second for three of them.
    await vi.waitFor(() => expect(session.info().carryOn?.ended).toBe("done"), { timeout: 15_000 })
    expect(count()).toBe(3)
    expect(s.sdk.queries.at(-1)?.prompts).toEqual([
      "work through the build queue",
      CARRY_ON_PROMPT,
      CARRY_ON_PROMPT,
    ])
    expect(told.filter((e) => e.type === "carry_on").map((e) => e.data)).toEqual([
      { turn: 1, of: 3 },
      { turn: 2, of: 3 },
    ])
    expect(told.at(-1)).toMatchObject({ type: "carry_on_end", data: { why: "done" } })
    expect(
      s.records().filter((x) => x.event === "extreme_carry_on" && x.session === session.id),
    ).toHaveLength(2)
  })

  // Owner, 8 Dec: "We need to do something about max approval when the session is waiting for something to happen
  // otherwise it just keeps repeating". While a background task runs, carrying on waits until the tasks end.
  it("waits for the session's background tasks before carrying on, and not for Claude Code's own watchers", async () => {
    const tasks = (list: { task_id: string; ambient?: boolean }[]) =>
      s.sdk.queries.at(-1)?.emit({ type: "system", subtype: "background_tasks_changed", tasks: list.map((t) => ({ task_type: "local_bash", description: "x", ...t })) })
    s.sdk.turn = async (api, text) => {
      await api.callTool("Glob", { pattern: "*.md" })
      if (text !== CARRY_ON_PROMPT) {
        tasks([{ task_id: "gate" }, { task_id: "watch", ambient: true }])
        return api.say("The gate is running in the background.")
      }
      api.say("Gate passed, pushed.\nQUEUE EMPTY")
    }
    const session = await s.manager.start({ cwd: s.repo, extreme: true })
    const told: string[] = []
    session.on("event", (e) => told.push(e.type))
    session.prompt("gate it")
    await vi.waitFor(() => expect(told).toContain("carry_on_waiting"))
    await new Promise((r) => setTimeout(r, 300))
    expect(s.sdk.queries.at(-1)?.prompts).toEqual(["gate it"])
    // Only the watcher is left: the session's own task has ended, so it carries on.
    tasks([{ task_id: "watch", ambient: true }])
    await vi.waitFor(() => expect(session.info().carryOn?.ended).toBe("done"), { timeout: 15_000 })
    expect(s.sdk.queries.at(-1)?.prompts).toEqual(["gate it", CARRY_ON_PROMPT])
  })

  it("says when a reply ends the build queue, in Manual too, and not for any other reply", async () => {
    s.sdk.turn = async (api, text) =>
      api.say(text === "last one" ? "Finished.\nQUEUE EMPTY" : "Done that.")
    const session = await s.manager.start({ cwd: s.repo })
    const told: string[] = []
    session.on("event", (e) => told.push(e.type))
    const count = results(session)
    session.prompt("first job")
    await vi.waitFor(() => expect(count()).toBe(1))
    expect(told).not.toContain("queue_empty")
    session.prompt("last one")
    await vi.waitFor(() => expect(told).toContain("queue_empty"))
  })

  it("starts a new run with your next message after the queue was empty", async () => {
    s.sdk.turn = async (api, text) =>
      api.say(text === CARRY_ON_PROMPT ? "QUEUE EMPTY" : "Done that.")
    const session = await s.manager.start({ cwd: s.repo, extreme: true })
    session.prompt("first job")
    await vi.waitFor(() => expect(session.info().carryOn?.ended).toBe("done"))
    session.prompt("second job")
    await vi.waitFor(() =>
      expect(s.sdk.queries.at(-1)?.prompts).toEqual([
        "first job",
        CARRY_ON_PROMPT,
        "second job",
        CARRY_ON_PROMPT,
      ]),
    )
  })

  it("stops at the most automatic turns", async () => {
    // Each turn reports different work, as a real run does (the same reply each turn is stopped as repeating).
    const said = ["Built the login page; there are more.", "Wrote the cart tests next.", "Fixed checkout rounding, then the receipts.", "Added payment retries and their logs.", "Tidied invoices and exports."]
    let n = 0
    s.sdk.turn = async (api) => {
      await api.callTool("Glob", { pattern: "*.md" })
      api.say(said[n++ % said.length]!)
    }
    const session = await s.manager.start({ cwd: s.repo, extreme: true })
    session.prompt("go")
    await vi.waitFor(() => expect(session.info().carryOn?.ended).toBe("turns"), { timeout: 15_000 })
    expect(s.sdk.queries.at(-1)?.prompts).toHaveLength(4)
  })

  it("stops when two turns in a row did no work, so a run with nothing left cannot loop", async () => {
    s.sdk.turn = async (api) => api.say("Nothing more that I can see.")
    const session = await s.manager.start({ cwd: s.repo, extreme: true })
    session.prompt("go")
    await vi.waitFor(() => expect(session.info().carryOn?.ended).toBe("stalled"))
    expect(s.sdk.queries.at(-1)?.prompts).toEqual(["go", CARRY_ON_PROMPT])
  })

  it("does not carry on after you stop it, nor when Extreme approval is off", async () => {
    s.sdk.turn = async (api) => api.say("Built an item; there are more.")
    const off = await s.manager.start({ cwd: s.repo })
    const offCount = results(off)
    off.prompt("go")
    await vi.waitFor(() => expect(offCount()).toBe(1))
    await new Promise((r) => setTimeout(r, 200))
    expect(s.sdk.queries.at(-1)?.prompts).toEqual(["go"])
    expect(off.info().carryOn).toBeUndefined()

    let release: () => void = () => undefined
    s.sdk.turn = async (api) => {
      await new Promise<void>((r) => (release = r))
      api.say("Half way.")
    }
    const on = await s.manager.start({ cwd: s.repo, extreme: true })
    on.prompt("go")
    await on.stop()
    release()
    await new Promise((r) => setTimeout(r, 200))
    expect(s.sdk.queries.at(-1)?.prompts).toEqual(["go"])
  })

  it("carries on by itself when brought back mid-run after a restart, but not after you force-stopped it", async () => {
    s.sdk.turn = async (api) => api.say("QUEUE EMPTY")
    const restore = (forced: boolean, id: string) => ({
      cwd: s.repo,
      extreme: true,
      resume: "sdk-earlier",
      restore: { id, createdAt: "2026-10-30T09:00:00Z", wasRunning: true, forced },
    })
    await s.manager.start(restore(false, "019a0000-0000-7000-8000-0000000000c1"))
    await vi.waitFor(() => expect(s.sdk.queries.at(-1)?.prompts).toEqual([CARRY_ON_PROMPT]))
    await s.manager.start(restore(true, "019a0000-0000-7000-8000-0000000000c2"))
    await new Promise((r) => setTimeout(r, 200))
    expect(s.sdk.queries.at(-1)?.prompts).toEqual([])
  })

  it("brings back any session that was working, in any mode, and tells it where it was (owner, 31 Oct)", async () => {
    s.sdk.turn = async (api) => api.say("Picked up where I was.")
    const session = await s.manager.start({
      cwd: s.repo,
      resume: "sdk-earlier",
      restore: {
        id: "019a0000-0000-7000-8000-0000000000c3",
        createdAt: "2026-10-31T09:00:00Z",
        wasRunning: true,
      },
    })
    await vi.waitFor(() => expect(s.sdk.queries.at(-1)?.prompts).toEqual([RESUME_PROMPT]))
    const rec = s
      .records()
      .filter((x) => x.event === "extreme_carry_on" && x.session === session.id)
    expect(rec).toHaveLength(1)
    expect(rec[0]?.verdict.reason).toMatch(/restarted/)
    // It picks up once; with Extreme approval off nothing carries on after that.
    await new Promise((r) => setTimeout(r, 200))
    expect(s.sdk.queries.at(-1)?.prompts).toEqual([RESUME_PROMPT])
  })

  it("approves a plan by itself", async () => {
    let r: ToolCallResult | undefined
    s.sdk.turn = async (api, text) => {
      if (text === CARRY_ON_PROMPT) return api.say("QUEUE EMPTY")
      r = await api.callTool("ExitPlanMode", { plan: "Build the export, then test it." })
    }
    const session = await s.manager.start({ cwd: s.repo, extreme: true })
    session.prompt("plan it")
    await vi.waitFor(() => expect(r).toBeDefined())
    expect(r).toMatchObject({ executed: true })
    expect(
      s
        .records()
        .filter((x) => x.event === "plan_decision")
        .at(-1)?.verdict,
    ).toMatchObject({
      decidedBy: "extreme-mode",
    })
  })
})
