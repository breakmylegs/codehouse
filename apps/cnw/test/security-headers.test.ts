// Home Ops, 18 Dec: after the Host gained security headers, CNW's own answers (through edge and direct) still carried
// none. CNW faces the internet, so it carries the same set: the page, the API and a refusal alike.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { SECURITY_HEADERS } from "@gatehouse/shared/security-headers"
import { createCnw } from "../src/server.js"

let dir: string
let app: Awaited<ReturnType<typeof createCnw>>["app"]
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-headers-"))
  const web = path.join(dir, "web")
  fs.mkdirSync(web, { recursive: true })
  fs.writeFileSync(path.join(web, "index.html"), "<!doctype html><title>CNW</title>")
  ;({ app } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: () => undefined, webDir: web }))
}, 30_000)
afterAll(async () => {
  await app.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe("CNW's security headers", () => {
  it("are on the page, the API and a refusal", async () => {
    for (const r of [
      await app.inject({ method: "GET", url: "/app/" }),
      await app.inject({ method: "GET", url: "/api/me" }),
      await app.inject({ method: "POST", url: "/api/logout", headers: { origin: "https://evil.example" } }),
    ])
      for (const [name, value] of SECURITY_HEADERS) expect(r.headers[name], `${r.statusCode} ${name}`).toBe(value)
  })
})
