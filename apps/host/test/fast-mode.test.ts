// Fast mode (/fast): a flag setting of one key, recorded first because it is billed as extra usage.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { CLAUDE_CODE_RANGE } from "../src/claude-range.js"
import { buildStack, type Stack } from "./stack.js"

let s: Stack
beforeAll(async () => {
  s = await buildStack({ hardTimeoutMs: 1500, phoneExpiryMs: 800 })
}, 60000)
afterAll(() => s.stop())

describe("fast mode", () => {
  it("starts off, is switched with a flag setting of only fastMode, and each switch is recorded", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    expect(session.info().fast).toBeUndefined()
    await session.setFast(true)
    await session.setFast(false)
    expect(s.sdk.queries.at(-1)?.flags).toEqual([{ fastMode: true }, { fastMode: false }])
    expect(session.info().fast).toBeUndefined()
    const rules = s.records().filter((r) => r.event === "settings_changed" && r.tool === "fast")
    expect(rules.map((r) => r.verdict.ruleId)).toEqual(["fast-on", "fast-off"])
  })

  it("is not changed when the switch cannot be recorded", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    const original = s.audit.record.bind(s.audit)
    s.audit.record = async (e) => (e.tool === "fast" ? false : original(e))
    try {
      await expect(session.setFast(true)).rejects.toThrow(/could not be recorded/)
    } finally {
      s.audit.record = original
    }
    expect(s.sdk.queries.at(-1)?.flags).toEqual([])
    expect(session.info().fast).toBeUndefined()
  })

  it("is kept over a restart, and shows what Claude Code says of it", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    await session.setFast(true)
    expect(session.restartOptions().fast).toBe(true)
    const again = await s.manager.start({ ...session.restartOptions(), cwd: s.repo })
    expect(again.info().fast).toBe(true)
    expect(s.sdk.queries.at(-1)?.flags).toEqual([{ fastMode: true }])
    s.sdk.queries.at(-1)?.emit({
      type: "system",
      subtype: "init",
      claude_code_version: CLAUDE_CODE_RANGE.from,
      fast_mode_state: "off",
      fast_mode_disabled_reason: "extra_usage_disabled",
    })
    await vi.waitFor(() =>
      expect(again.info()).toMatchObject({ fastState: "off", fastUnavailable: "extra_usage_disabled" }),
    )
  })

  // Owner, 8 Dec: switching fast mode on is the SDK's opt-in, so "sdk opt in required" no longer shows once it is on;
  // any other reason stays until Claude Code says otherwise.
  it("drops the SDK opt-in reason once you switch it on, and keeps any other", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    const init = (reason: string) =>
      s.sdk.queries.at(-1)?.emit({ type: "system", subtype: "init", claude_code_version: CLAUDE_CODE_RANGE.from, fast_mode_state: "off", fast_mode_disabled_reason: reason })
    init("sdk_opt_in_required")
    await vi.waitFor(() => expect(session.info().fastUnavailable).toBe("sdk_opt_in_required"))
    await session.setFast(true)
    expect(session.info().fastUnavailable).toBeUndefined()
    await session.setFast(false)
    init("extra_usage_disabled")
    await vi.waitFor(() => expect(session.info().fastUnavailable).toBe("extra_usage_disabled"))
    await session.setFast(true)
    expect(session.info().fastUnavailable).toBe("extra_usage_disabled")
  })
})
