// 30 Dec: the first start of 2.0.1023 took 98 s to register @fastify/static on a busy laptop, past Fastify's 10 s
// default, so the Host stopped and the updater went back to 2.0.1021. A slow plugin must not stop the Host, and the
// limit must stay inside the 240 s the updater waits for a new version to say it is ready.
import Fastify from "fastify"
import { describe, expect, it } from "vitest"
import { PLUGIN_TIMEOUT_MS } from "../src/server.js"

describe("the Host's server starts slowly rather than not at all", () => {
  it("lets a plugin take longer than Fastify's 10 s default, within the updater's ready window", async () => {
    expect(PLUGIN_TIMEOUT_MS).toBeGreaterThanOrEqual(120_000)
    expect(PLUGIN_TIMEOUT_MS).toBeLessThan(240_000)
    const app = Fastify({ logger: false, pluginTimeout: PLUGIN_TIMEOUT_MS })
    await app.register(async () => {
      await new Promise((r) => setTimeout(r, 11_000))
    })
    await expect(app.ready()).resolves.toBeDefined()
    await app.close()
  }, 30_000)
})
