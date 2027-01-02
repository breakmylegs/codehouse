// Work that carries on after a turn ends (background subagents and shell commands), Stop, and Force stop (owner, 30
// Oct: a session doing something showed Ready, and there was no way to stop it there and then).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import type { Session } from "../src/sessions.js"
import type { TurnScript } from "./fake-sdk.js"
import { buildStack, type Stack } from "./stack.js"

let s: Stack
beforeAll(async () => {
  s = await buildStack({ hardTimeoutMs: 1500, phoneExpiryMs: 800 })
}, 60000)
afterAll(() => s.stop())

const tasks = (...list: Array<{ id: string; what: string; ambient?: boolean }>) => ({
  type: "system",
  subtype: "background_tasks_changed",
  tasks: list.map((t) => ({
    task_id: t.id,
    task_type: "local_agent",
    description: t.what,
    ...(t.ambient ? { ambient: true } : {}),
  })),
})

/** Starts a session and runs one turn that leaves work going in the background. */
async function turnWithBackground(): Promise<Session> {
  const turn: TurnScript = async (api) => {
    api.system(
      tasks(
        { id: "t1", what: "Sweep the auth module" },
        { id: "t2", what: "Sweep billing" },
        { id: "w", what: "Watch the dev server", ambient: true },
      ),
    )
    api.say("All the sweeps are running. I will put it together when they report back.")
  }
  s.sdk.turn = turn
  const session = await s.manager.start({ cwd: s.repo })
  const done = new Promise<void>((r) => session.on("message", (m) => m.type === "result" && r()))
  session.prompt("sweep it all")
  await done
  return session
}

describe("work in the background", () => {
  it("says what is still working after the turn ends, leaving out watchers", async () => {
    const session = await turnWithBackground()
    expect(session.info()).toMatchObject({
      state: "idle",
      background: ["Sweep the auth module", "Sweep billing"],
    })
    // One finishing says so on its own; the full list replaces what was there.
    s.sdk.queries.at(-1)?.emit({
      type: "system",
      subtype: "task_notification",
      task_id: "t1",
      status: "completed",
    })
    await vi.waitFor(() => expect(session.info().background).toEqual(["Sweep billing"]))
    s.sdk.queries.at(-1)?.emit(tasks())
    await vi.waitFor(() => expect(session.info().background).toBeUndefined())
  })

  it("says when each task began, kept when the list changes, for how long it has run (O21)", async () => {
    const session = await turnWithBackground()
    const first = session.info().backgroundTasks!
    expect(first.map((t) => [t.id, t.description])).toEqual([
      ["t1", "Sweep the auth module"],
      ["t2", "Sweep billing"],
    ])
    const began = Date.parse(first[1]!.startedAt)
    expect(Date.now() - began).toBeLessThan(60_000)
    await new Promise((r) => setTimeout(r, 20))
    // The list arrives again with a new task: the one still running keeps its time; the new one gets its own.
    s.sdk.queries.at(-1)?.emit(tasks({ id: "t2", what: "Sweep billing" }, { id: "t3", what: "Lint" }))
    await vi.waitFor(() =>
      expect(session.info().backgroundTasks?.map((t) => t.id)).toEqual(["t2", "t3"]),
    )
    const next = session.info().backgroundTasks!
    expect(Date.parse(next[0]!.startedAt)).toBe(began)
    expect(Date.parse(next[1]!.startedAt)).toBeGreaterThan(began)
  })

  it("stops the turn and every background task on Stop", async () => {
    const session = await turnWithBackground()
    await session.stop()
    expect(s.sdk.queries.at(-1)?.stopped).toEqual(["t1", "t2"])
    await vi.waitFor(() => expect(session.info().background).toBeUndefined())
  })

  it("stops one background task from its details, recorded first, and refuses one that is not the session's (T-063)", async () => {
    const session = await turnWithBackground()
    expect(await session.stopBackgroundTask("nope")).toBe(false)
    expect(await session.stopBackgroundTask("t2")).toBe(true)
    expect(s.sdk.queries.at(-1)?.stopped).toEqual(["t2"])
    expect(s.records().filter((r) => r.session === session.id && r.event === "task_stopped").map((r) => JSON.parse(r.inputJson))).toEqual([{ taskId: "t2" }])
    await vi.waitFor(() => expect(session.info().background).toEqual(["Sweep the auth module"]))
  })

  it("stops background tasks with the kill switch too", async () => {
    await turnWithBackground()
    const handle = s.sdk.queries.at(-1)
    await s.kill.engage("desktop", "test")
    try {
      expect(handle?.stopped).toEqual(["t1", "t2"])
    } finally {
      await s.kill.rearm("desktop")
    }
  })

  it("force-stops a session and starts it again on the same conversation, under the same id", async () => {
    const session = await turnWithBackground()
    const before = s.sdk.queries.at(-1)
    const sdkId = session.info().sdkSessionId
    const again = await s.manager.forceStop(session.id)
    expect(before?.closed).toBe(true)
    expect(again.id).toBe(session.id)
    expect(s.manager.get(session.id)).toBe(again)
    expect(again.info()).toMatchObject({
      historyFrom: sdkId,
      restarted: { wasRunning: false, forced: true },
    })
    expect(again.info().background).toBeUndefined()
    expect(s.sdk.queries.at(-1)?.options).toMatchObject({ resume: sdkId })
  })

  // FI-197 (Everworld, 2 Jan): a pause at the limit lets background subagents finish rather than cutting them off, and
  // records what they spent past it. Any other pause still stops them.
  it("pauses softly at the limit while background work runs, and records what it spent past it when that ends", async () => {
    const session = await turnWithBackground()
    const handle = s.sdk.queries.at(-1)
    await session.pause(96)
    expect(handle?.stopped ?? []).toEqual([])
    expect(session.info().paused).toMatchObject({ percent: 96, soft: true, wasRunning: false })
    expect(session.info().background).toEqual(["Sweep the auth module", "Sweep billing"])
    const over = () => s.records().filter((r) => r.session === session.id && r.event === "limit_overspend")
    expect(over()).toEqual([])
    handle?.emit(tasks())
    await vi.waitFor(() => expect(over()).toHaveLength(1))
    expect(JSON.parse(over()[0]!.inputJson)).toMatchObject({ overUsd: 0, ended: "finished" })
    expect(session.info().paused).toMatchObject({ soft: true })

    const other = await turnWithBackground()
    await other.pause(96, undefined, "tripwire")
    expect(s.sdk.queries.at(-1)?.stopped).toEqual(["t1", "t2"])
    expect(other.info().paused?.soft).toBeUndefined()
  })

  // REV-070 B1: a soft pause never holds off a safety pause. Each one takes over, stops the tasks and is recorded.
  it("lets every hard pause take over from a soft one, stopping what runs", async () => {
    for (const reason of ["risk", "heartbeat", "phone", "battery", "storm", "tripwire"] as const) {
      const session = await turnWithBackground()
      const handle = s.sdk.queries.at(-1)
      await session.pause(96)
      expect(session.info().paused?.soft, reason).toBe(true)
      expect(handle?.stopped ?? [], reason).toEqual([])
      await session.pause(96, undefined, reason)
      expect(handle?.stopped, reason).toEqual(["t1", "t2"])
      expect(session.info().paused, reason).toMatchObject({ reason })
      expect(session.info().paused?.soft, reason).toBeUndefined()
      const over = s.records().filter((r) => r.session === session.id && r.event === "limit_overspend")
      expect(over.map((r) => JSON.parse(r.inputJson).ended), reason).toEqual(["stopped"])
      // A second limit pause changes nothing now.
      await session.pause(97)
      expect(session.info().paused, reason).toMatchObject({ reason })
    }
  })

  // REV-070 H1: while paused softly, what runs may finish but nothing new starts.
  it("refuses subagents, background commands, new sessions and linked messages while paused softly", async () => {
    let go!: () => void
    const waiting = new Promise<void>((r) => (go = r))
    const results: Record<string, boolean> = {}
    s.sdk.turn = async (api) => {
      api.system(tasks({ id: "t1", what: "Sweep the auth module" }))
      await waiting
      for (const [name, tool, input, source] of [
        ["agent", "Agent", { description: "more", prompt: "x" }, undefined],
        ["bgBash", "Bash", { command: "npm test", run_in_background: true }, undefined],
        ["start", "mcp__companion__start_session", { cwd: "C:/x", prompt: "y" }, "companion"],
        ["send", "mcp__companion__send_to_linked_session", { link: "x", kind: "request", text: "y" }, "companion"],
        ["fgBash", "Bash", { command: "git status" }, undefined],
      ] as const) {
        const r = await api.callTool(tool, input, { selfApproved: true, ...(source ? { mcpSource: source } : {}) })
        results[name] = r.blockedBy === "hook" && /paused at a limit/.test(r.message ?? "")
      }
      api.say("done")
    }
    const session = await s.manager.start({ cwd: s.repo })
    const done = new Promise<void>((r) => session.on("message", (m) => m.type === "result" && r()))
    session.prompt("sweep it")
    await vi.waitFor(() => expect(session.info().background).toEqual(["Sweep the auth module"]))
    await session.pause(96)
    expect(session.info().paused?.soft).toBe(true)
    go()
    await done
    expect(results).toEqual({ agent: true, bgBash: true, start: true, send: true, fgBash: false })
  })
})
