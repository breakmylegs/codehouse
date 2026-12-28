// Owner, 27 Dec (R-284): "When CNW is updated the iOS Home Screen app should detect that and offer a button to update."
// The server says what its pages are built from, never cached; an open page compares that with what it loaded and offers
// Update once it differs.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCnw } from "../src/server.js"

const here = path.dirname(fileURLToPath(import.meta.url))
let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-update-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

async function buildWith(web: string) {
  const { app } = await createCnw({ dataDir: path.join(dir, "data"), publicUrl: "https://cnw.home.arpa", log: () => undefined, webDir: web })
  const r = await app.inject({ method: "GET", url: "/api/version" })
  await app.close()
  return r
}

describe("an open CNW page learns the server has been updated", () => {
  it("is told what the pages are built from, uncached, and told something else once they change", async () => {
    const web = path.join(dir, "web")
    fs.mkdirSync(web)
    fs.writeFileSync(path.join(web, "index.html"), "<!doctype html>one")
    const first = await buildWith(web)
    expect(first.statusCode).toBe(200)
    expect(first.headers["cache-control"]).toBe("no-store")
    const build = (first.json() as { build?: unknown }).build
    expect(build).toMatch(/^[0-9a-f]{16}$/)
    // The same files: the same answer, so a restart alone offers nothing.
    expect((await buildWith(web)).json()).toMatchObject({ build })
    fs.writeFileSync(path.join(web, "index.html"), "<!doctype html>two")
    expect((await buildWith(web)).json().build).not.toBe(build)
  }, 60_000)

  it("has the notice and its Update button on the page, and checks when it comes back into view", () => {
    const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
    expect(html).toMatch(/id="update"[^>]*hidden/)
    expect(html).toContain('id="update-now"')
    const js = fs.readFileSync(path.join(here, "../public/cnw.js"), "utf8")
    expect(js).toContain('fetch("/api/version", { cache: "no-store" })')
    expect(js).toMatch(/visibilitychange[\s\S]{0,120}checkForUpdate/)
    // A waiting service worker is told to take over, and only for that message.
    expect(fs.readFileSync(path.join(here, "../public/sw.js"), "utf8")).toMatch(/skip-waiting[\s\S]{0,40}skipWaiting\(\)/)
  })
})
