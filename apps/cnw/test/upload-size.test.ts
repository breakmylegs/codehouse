// R-140 (owner, 21 Dec): a file or photo attached from a phone through CNW goes to the computer's API. The route takes
// up to 3.5 MB (a 2.5 MB file as base64), within the computer's 4 MB message; the rest of CNW keeps 1 MB.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-upload-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("a file attached through Neighbourhood Watch", () => {
  it("passes a 3 MB body to a computer's API, and still refuses one over 3.5 MB", async () => {
    const lines: string[] = []
    const { app } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none") })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const headers = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string, "content-type": "application/json" }
    const body = (mb: number) => JSON.stringify({ session: "s1", name: "photo.jpg", type: "image/jpeg", data: "A".repeat(Math.round(mb * 1024 * 1024)) })
    // No such computer: refused for that, not for its size (before, anything over 1 MB was 413).
    const ok = await app.inject({ method: "POST", url: "/c/nope/api/files/attach-data", headers, payload: body(3) })
    expect(ok.statusCode).not.toBe(413)
    const big = await app.inject({ method: "POST", url: "/c/nope/api/files/attach-data", headers, payload: body(4) })
    expect(big.statusCode).toBe(413)
    // Elsewhere CNW keeps its 1 MB.
    expect((await app.inject({ method: "POST", url: "/api/people/invite", headers, payload: body(2) })).statusCode).toBe(413)
    await app.close()
  })
})
