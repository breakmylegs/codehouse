// O56, feature 6 (owner, 25 Nov; ADR 0034): a backup kept off the server. Daily after the owner's hour (UTC), the same
// encrypted backup goes to a WebDAV folder as ciphertext only; it opens with the passphrase and holds the newer stores;
// the passphrase and password stay sealed; the store is never inside CNW's own network; only an owner who signed in
// recently sets it; a failure is recorded and said.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { checkOffsite, offsiteDue } from "../src/backup-offsite.js"
import { openBackup } from "../src/backup.js"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-offsite-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("the backup kept off the server (O56, 6)", () => {
  it("checks the store and is due once a day after its hour (UTC)", () => {
    expect(checkOffsite({ url: "http://nas.example/dav/" })).toMatch(/plain https/)
    expect(checkOffsite({ url: "https://updater:8090/x" })).toMatch(/own network/)
    expect(checkOffsite({ url: "https://nas.example/dav", hour: 2 })).toEqual({ url: "https://nas.example/dav/", hour: 2 })
    const c = { url: "https://nas.example/dav/", hour: 3 }
    expect(offsiteDue(c, undefined, new Date("2026-11-29T02:59:00Z"))).toBeUndefined()
    expect(offsiteDue(c, undefined, new Date("2026-11-29T03:00:00Z"))).toBe("2026-11-29")
    expect(offsiteDue(c, "2026-11-29", new Date("2026-11-29T23:00:00Z"))).toBeUndefined()
  })

  it("puts the encrypted backup on the store, opens with the passphrase, keeps secrets sealed, owner only", async () => {
    let now = Date.parse("2026-11-29T12:00:00Z")
    const lines: string[] = []
    const puts: Array<{ url: string; headers: Record<string, string>; body: Buffer }> = []
    let status = 201
    const { app, offsiteRun } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), now: () => now, lookup: async () => [{ address: "203.0.113.5" }], post: async (url, init) => (puts.push({ url, headers: init.headers, body: init.body }), { status }) })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    // Something in a newer store, to find in the backup.
    expect((await app.inject({ method: "POST", url: "/api/budgets", headers: owner, payload: { scope: "all", period: 30, usd: 100 } })).statusCode).toBe(200)
    // No passphrase at all, too short a passphrase, then a good one.
    expect((await app.inject({ method: "PUT", url: "/api/backup/offsite", headers: owner, payload: { url: "https://nas.example/dav/" } })).statusCode).toBe(422)
    expect((await app.inject({ method: "PUT", url: "/api/backup/offsite", headers: owner, payload: { url: "https://nas.example/dav/", user: "ana", pass: "dav-secret-pw", passphrase: "short" } })).statusCode).toBe(422)
    const set = await app.inject({ method: "PUT", url: "/api/backup/offsite", headers: owner, payload: { url: "https://nas.example/dav/", user: "ana", pass: "dav-secret-pw", passphrase: "a passphrase kept elsewhere", hour: 3 } })
    expect(set.json()).toMatchObject({ on: true, url: "https://nas.example/dav/", user: "ana", hour: 3, passSet: true })
    const stored = fs.readFileSync(path.join(dir, "offsite.json"), "utf8")
    expect(stored).not.toContain("dav-secret-pw")
    expect(stored).not.toContain("a passphrase kept elsewhere")
    expect(JSON.stringify(set.json())).not.toMatch(/dav-secret-pw|passphrase kept/)

    // Due today: put once, ciphertext only, opening with the passphrase, with the newer stores in it.
    expect(await offsiteRun()).toMatchObject({ ok: true })
    expect(puts).toHaveLength(1)
    expect(puts[0]!.url).toBe("https://nas.example/dav/neighbourhood-watch-2026-11-29.cnwbackup")
    expect(puts[0]!.headers.authorization).toBe(`Basic ${Buffer.from("ana:dav-secret-pw").toString("base64")}`)
    const text = puts[0]!.body.toString("utf8")
    expect(text).toMatch(/^cnw-backup\.v1\./)
    expect(text).not.toContain("ana@example.com")
    expect(Object.keys(openBackup(text, "a passphrase kept elsewhere").files)).toEqual(expect.arrayContaining(["users.json", "budgets.json", "offsite.json"]))
    expect(await offsiteRun()).toMatchObject({ ok: false, message: "Nothing is due." })

    // A store that refuses it: said and kept, tried again the next day.
    now = Date.parse("2026-11-30T12:00:00Z")
    status = 401
    expect(await offsiteRun()).toMatchObject({ ok: false, message: "The store refused the user or password." })
    now = Date.parse("2026-11-29T12:00:00Z")
    expect((await app.inject({ method: "GET", url: "/api/backup/offsite", headers: { cookie: owner.cookie } })).json().lastError).toMatch(/2026-11-30: The store refused/)

    // An admin cannot set it.
    now = Date.parse("2026-11-29T12:00:00Z")
    const inv = await app.inject({ method: "POST", url: "/api/people/invite", headers: owner, payload: { email: "ad@example.com", role: "admin" } })
    const acc = await app.inject({ method: "POST", url: "/api/invite/accept", payload: { token: new URL(inv.json().link).hash.slice(8), password: "a long password here" } })
    const ad = { cookie: String(acc.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": acc.json().csrf as string }
    expect((await app.inject({ method: "PUT", url: "/api/backup/offsite", headers: ad, payload: { url: "https://evil.example/dav/", passphrase: "a passphrase kept elsewhere" } })).statusCode).toBe(403)
    await app.close()
  })
})
