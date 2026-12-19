// Review, 19 Dec: behind a proxy such as nginx, whatever the client sent in X-Forwarded-For stays at the front of the
// list and the proxy appends the real address. CNW took the front, so a client chose its own address: the allowed home
// network, or a fresh one for every try past the sign-in limit. The client is the right-most address no trusted proxy
// added.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { createCnw } from "../src/server.js"

describe("the client's address behind a trusted proxy", () => {
  it("is the one the proxy saw, whatever the client put in front", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-xff-"))
    try {
      const { app } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", trustedProxy: "10.0.0.5", log: () => undefined, webDir: path.join(dir, "none") })
      let last = 0
      for (let i = 0; i < 8; i++)
        last = (
          await app.inject({
            method: "POST",
            url: "/api/login",
            remoteAddress: "10.0.0.5",
            // The client claims a new home address each time; the proxy appends the one it really came from.
            headers: { "x-forwarded-for": `192.168.1.${i}, 203.0.113.7` },
            payload: { name: `n${i}`, password: "wrong" },
          })
        ).statusCode
      // Every try is the one address, so the limit holds.
      expect(last).toBe(429)
      await app.close()
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
