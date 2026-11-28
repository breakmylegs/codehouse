// Low, Medium and High per session (owner, 30 Oct), as the Host applies them: through the SDK's documented spawn
// hook, changed while a session runs, recorded, kept across a restart, and never at the cost of invariant 4.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { RESOURCE_LEVELS } from "@gatehouse/shared/ws-protocol"
import { LEVELS, type Limiter, type ResourceLevel } from "../src/limits.js"
import { SessionMetaStore } from "../src/session-meta.js"
import { buildStack, type Stack } from "./stack.js"

let s: Stack
const set = vi.fn(async (_job: string, _level: ResourceLevel) => undefined)
let started: { job: string; level: () => ResourceLevel; onStderr: (t: string) => void } | undefined
const fake: Limiter = {
  spawn: (job, level, onStderr) => {
    started = { job, level, onStderr }
    return (() => undefined) as never
  },
  set,
}

beforeAll(async () => {
  s = await buildStack({ hardTimeoutMs: 1500, phoneExpiryMs: 800 })
  s.deps.limiter = fake
}, 60000)
afterAll(() => s.stop())

describe("resources per session", () => {
  it("starts Claude Code through the limiter at the session's level, and says which level it has", async () => {
    const session = await s.manager.start({ cwd: s.repo, resources: "low" })
    expect(typeof s.sdk.queries.at(-1)?.options.spawnClaudeCodeProcess).toBe("function")
    expect(started?.level()).toBe("low")
    expect(session.info().resources).toBe("low")
  })

  it("has five levels, each allowing more than the one before, with Low, Medium and High as they always were", () => {
    expect(RESOURCE_LEVELS).toEqual(["lowest", "low", "medium", "higher", "high"])
    // An older version saved these three: they must keep their meaning.
    expect([LEVELS.low, LEVELS.medium, LEVELS.high]).toEqual([
      { cpu: 20, memoryMb: 2048, priority: "below" },
      { cpu: 50, memoryMb: 4096, priority: "below" },
      { cpu: 0, memoryMb: 0, priority: "normal" },
    ])
    const capped = RESOURCE_LEVELS.slice(0, -1).map((l) => LEVELS[l])
    for (let i = 1; i < capped.length; i++) {
      expect(capped[i]!.cpu).toBeGreaterThan(capped[i - 1]!.cpu)
      expect(capped[i]!.memoryMb).toBeGreaterThan(capped[i - 1]!.memoryMb)
    }
  })

  it("starts a session at Lowest, and keeps the level for Resume, dropping one it does not know", async () => {
    const session = await s.manager.start({ cwd: s.repo, resources: "lowest" })
    expect(started?.level()).toBe("lowest")
    expect(session.info().resources).toBe("lowest")
    const meta = new SessionMetaStore(
      path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gh-lv-")), "s.json"),
    )
    meta.keepSettings("a", { resources: "higher" })
    expect(meta.settings("a").resources).toBe("higher")
    meta.keepSettings("b", { resources: "turbo" as never })
    expect(meta.settings("b").resources).toBeUndefined()
  })

  it("changes the level of a running session at once, and records it", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    expect(session.info().resources).toBe("high")
    await session.setResources("medium")
    expect(set).toHaveBeenLastCalledWith(started?.job, "medium")
    expect(session.info().resources).toBe("medium")
    expect(started?.level()).toBe("medium")
    expect(
      s
        .records()
        .filter((r) => r.event === "resources_changed")
        .at(-1),
    ).toMatchObject({
      session: session.id,
      verdict: { ruleId: "resources-changed", decidedBy: "human-desktop" },
    })
  })

  // O60 (owner, 27 Nov): a session at Low raises its own level for a release, once you allowed raise_resources on a card,
  // and it goes back afterwards: when it says so, or as its turn ends.
  it("raises its own level only upwards, records it, and puts it back when asked", async () => {
    const session = await s.manager.start({ cwd: s.repo, resources: "low" })
    expect((await session.raiseResources("low", "a release")).text).toMatch(/already runs at low/)
    expect(session.info().resources).toBe("low")
    const r = await session.raiseResources("medium", "a release")
    expect(r.text).toMatch(/from low to medium/)
    expect(set).toHaveBeenLastCalledWith(started?.job, "medium")
    expect(session.info().resources).toBe("medium")
    // Higher again: it still goes back to where it started, not to Medium.
    await session.raiseResources("higher", "the web build too")
    expect(session.info().resources).toBe("higher")
    expect((await session.restoreResources()).text).toBe("Put back to low.")
    expect(set).toHaveBeenLastCalledWith(started?.job, "low")
    expect(session.info().resources).toBe("low")
    expect((await session.restoreResources()).text).toMatch(/Nothing to put back/)
    const events = s.records().filter((x) => x.session === session.id).map((x) => x.event)
    expect(events.filter((e) => e === "resources_raised")).toHaveLength(2)
    expect(events.filter((e) => e === "resources_restored")).toHaveLength(1)
  })

  it("puts a raised level back by itself as the turn ends, and keeps a level you chose over a raise", async () => {
    const session = await s.manager.start({ cwd: s.repo, resources: "low" })
    await session.raiseResources("high", "a release")
    s.sdk.queries.at(-1)!.emit({ type: "result", subtype: "success", usage: {}, total_cost_usd: 0 })
    await vi.waitFor(() => expect(session.info().resources).toBe("low"))
    await session.raiseResources("medium", "a release")
    await session.setResources("higher")
    s.sdk.queries.at(-1)!.emit({ type: "result", subtype: "success", usage: {}, total_cost_usd: 0 })
    await new Promise((r) => setTimeout(r, 200))
    expect(session.info().resources).toBe("higher")
  })

  it("still stops the session on the shadowing warning, which now comes through the limiter", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    started?.onStderr("warning CLAUDE_SDK_CAN_USE_TOOL_SHADOWED: canUseTool will not be called")
    expect(session.info().state).toBe("error")
  })

  it("keeps the level when the session is force-stopped and started again", async () => {
    const session = await s.manager.start({ cwd: s.repo, resources: "low" })
    const again = await s.manager.forceStop(session.id)
    expect(again.info().resources).toBe("low")
  })
})

describe("without the limiter", () => {
  it("leaves the SDK to start Claude Code itself, and offers no level", async () => {
    const before = s.deps.limiter
    delete s.deps.limiter
    try {
      const session = await s.manager.start({ cwd: s.repo })
      expect(s.sdk.queries.at(-1)?.options.spawnClaudeCodeProcess).toBeUndefined()
      expect(session.info().resources).toBeUndefined()
      await expect(session.setResources("low")).rejects.toThrow(/cannot limit/)
    } finally {
      s.deps.limiter = before
    }
  })
})
