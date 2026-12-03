import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { buildStack, type Stack } from "./stack.js"

describe("E-031: a session suggests side tasks", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
  }, 120_000)
  afterAll(() => s?.stop())

  it(
    "records each by its title only, tells the window, and keeps no more than ten",
    async () => {
      s.sdk.turn = async () => undefined
      const session = await s.manager.start({ cwd: s.repo, mode: "default" })
      const told: Array<Record<string, unknown>> = []
      session.on("event", (e) => e.type === "task_suggested" && told.push(e.data))
      const r = await session.suggestTask({ title: "Add a test", prompt: "Write the test for an empty cart, carefully." })
      expect(r.text).toMatch(/^Suggested/)
      expect(told).toEqual([expect.objectContaining({ title: "Add a test", prompt: "Write the test for an empty cart, carefully." })])
      const rec = s.records().find((x) => x.session === session.id && x.event === "task_suggested")
      expect(JSON.parse(rec?.inputJson ?? "{}")).toEqual({ title: "Add a test" })
      for (let i = 0; i < 9; i++) await session.suggestTask({ title: `t${i}`, prompt: "p" })
      expect((await session.suggestTask({ title: "eleventh", prompt: "p" })).text).toMatch(/^Not suggested: ten/)
      expect(told).toHaveLength(10)
    },
    180_000,
  )
})
