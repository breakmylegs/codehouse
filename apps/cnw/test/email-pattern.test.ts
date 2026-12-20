// Persona round, 20 Dec: the pattern lost its backslashes when written, so every address with an "s" in it was
// refused (set-up, sign-in by email, invites), and the tests' addresses had none. Real addresses, with and without.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { createCnw, EMAIL } from "../src/server.js"

let dir: string | undefined
afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
  dir = undefined
})

describe("an email address", () => {
  it("is accepted with any letters, an s included, and refused when it is not an address", () => {
    for (const ok of ["marcus@example.com", "sam.smith@schools.sch.uk", "peter.j.kelly@accenture.com", "ops+cnw@home.arpa"]) expect(EMAIL.test(ok), ok).toBe(true)
    for (const no of ["sam smith@example.com", "marcus@example", "marcus@examplexcom", "@example.com", "marcus@@example.com", "marcus@exa mple.com"])
      expect(EMAIL.test(no), no).toBe(false)
  })

  it("lets an owner with an s in their address set CNW up", async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-email-"))
    const lines: string[] = []
    const { app } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none") })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const r = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "marcus@example.com", password: "a long password here" } })
    expect(r.statusCode).toBe(200)
    await app.close()
  })
})
