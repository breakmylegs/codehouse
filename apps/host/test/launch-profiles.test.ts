// E-011 (30 Nov; ADR 0044): launch profiles. Kept tolerantly, never carrying Extreme approval or a mode above Auto,
// changed at the computer only and recorded first.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { afterAll, describe, expect, it } from "vitest"
import { blanksOf, LaunchProfiles, registerLaunchProfileRoutes } from "../src/launch-profiles.js"
import { VIA_HEADER } from "../src/remote-context.js"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-profiles-"))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("launch profiles (E-011)", () => {
  it("finds a prompt's blanks, and keeps what a newer copy wrote", async () => {
    expect(blanksOf("Fix issue {url} in {area}, see {url}")).toEqual(["url", "area"])
    expect(blanksOf(undefined)).toEqual([])
    const data = path.join(dir, "d1")
    fs.mkdirSync(data)
    fs.writeFileSync(path.join(data, "launch-profiles.json"), JSON.stringify({ later: 1, profiles: [{ id: "a", name: "Fix", cwd: "C:/dev/shop", colour: "red" }, { id: "b", name: "Bad", cwd: "C:/x", mode: "bypassPermissions" }] }))
    const store = new LaunchProfiles(data)
    expect(store.list().map((p) => p.id)).toEqual(["a"])
    await store.save({ name: "Fix it", cwd: "C:/dev/shop", mode: "plan" }, "a")
    const raw = JSON.parse(fs.readFileSync(path.join(data, "launch-profiles.json"), "utf8"))
    expect(raw.later).toBe(1)
    expect(raw.profiles[0]).toMatchObject({ id: "a", name: "Fix it", colour: "red", mode: "plan" })
    expect(raw.profiles[1].id).toBe("b")
  })

  it("refuses Extreme approval and any mode above Auto, records each change first, and only at the computer", async () => {
    const events: string[] = []
    let recorded = true
    const app = Fastify()
    registerLaunchProfileRoutes(app, { profiles: new LaunchProfiles(path.join(dir, "d2")), audit: { record: async (e) => (events.push(e.event), recorded) } })
    for (const mode of ["bypassPermissions", "dontAsk", "extreme"])
      expect((await app.inject({ method: "POST", url: "/api/launch-profiles", payload: { name: "x", cwd: "C:/x", mode } })).statusCode).toBe(422)
    expect((await app.inject({ method: "POST", url: "/api/launch-profiles", payload: { name: "x", cwd: "C:/x", extreme: true } })).json()).not.toHaveProperty("extreme")
    const via = { [VIA_HEADER]: JSON.stringify({ user: "ana", signedIn: true }) }
    expect((await app.inject({ method: "POST", url: "/api/launch-profiles", headers: via, payload: { name: "y", cwd: "C:/y" } })).statusCode).toBe(403)
    recorded = false
    expect((await app.inject({ method: "POST", url: "/api/launch-profiles", payload: { name: "z", cwd: "C:/z" } })).statusCode).toBe(503)
    recorded = true
    const list = (await app.inject({ method: "GET", url: "/api/launch-profiles" })).json().profiles as Array<{ id: string; name: string }>
    expect(list.map((p) => p.name)).toEqual(["x"])
    expect((await app.inject({ method: "DELETE", url: `/api/launch-profiles/${list[0]!.id}`, headers: via })).statusCode).toBe(403)
    expect((await app.inject({ method: "DELETE", url: `/api/launch-profiles/${list[0]!.id}` })).statusCode).toBe(200)
    expect(events).toEqual(["launch_profile_added", "launch_profile_added", "launch_profile_removed"])
    await app.close()
  })
})
