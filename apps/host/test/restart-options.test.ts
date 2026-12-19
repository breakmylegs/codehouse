// Review, 19 Dec: a session started again (a crash, an added folder, a reopen, the settings-loading retry) is started
// from restartOptions(). It dropped what restricts or places a session: a tutor's overlay, a spending cap, a breaker.
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { buildStack, type Stack } from "./stack.js"

let s: Stack
beforeAll(async () => {
  s = await buildStack()
}, 60000)
afterAll(() => s.stop())

describe("starting a session again", () => {
  it("keeps what restricts it", async () => {
    s.sdk.turn = async (api) => api.say("Done.")
    const session = await s.manager.start({ cwd: s.repo, tutor: true, maxBudgetUsd: 5, breaker: { of: "s-original" } })
    expect(session.restartOptions()).toMatchObject({ tutor: true, maxBudgetUsd: 5, breaker: { of: "s-original" } })
    await session.close()
  })
})
