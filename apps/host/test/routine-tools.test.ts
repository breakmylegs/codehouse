// Owner, 4 Dec: Claude lists, sets up and edits your routines. Each change reaches the Host only once you allowed it
// (rule routine-change), is recorded as the session's, runs on the session's account, and never sets Max approval,
// a phone start or a trigger; an edit changes only what it names.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { ROUTINE_TOOLS } from "@gatehouse/companion"
import { routineClient } from "../src/routine-tools.js"
import { RoutineStore } from "../src/routines.js"

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})
function setup() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-rtools-"))
  dirs.push(d)
  const store = new RoutineStore(path.join(d, "routines.json"))
  const records: Array<{ event: string; input: Record<string, unknown> }> = []
  const cwd = path.resolve(path.sep, "dev", "shop")
  const client = routineClient({
    store,
    audit: { record: async (r: never) => (records.push(r), true) },
    sessionId: "s1",
    cwd,
    account: () => "33ad44be",
    redact: (t) => t.replace(/AKIA\w+/g, "[REDACTED]"),
    policyHash: () => "h",
  })
  return { store, records, client, cwd }
}

describe("routines set up by Claude", () => {
  it("are made in the session's folder on its account, without Max approval or a phone start, and recorded", async () => {
    const t = setup()
    const r = await t.client.save({ name: "Nightly", prompt: "Run the tests", time: "23:00", days: ["mon", "wed"] })
    expect(r.text).toMatch(/^Saved: Nightly \(id .+\), at 23:00 on Mon, Wed, in .+shop, on\.$/)
    expect(t.store.list()[0]).toMatchObject({ folder: t.cwd, account: "33ad44be", enabled: true })
    expect(t.store.list()[0]).not.toHaveProperty("extreme")
    expect(t.store.list()[0]).not.toHaveProperty("phone")
    expect(t.records).toMatchObject([{ event: "routine_saved", input: { name: "Nightly", by: "session" } }])
    // Even slipped into the call, Max approval and a phone start are not Claude's to set.
    await t.client.save({ name: "Sly", prompt: "p", time: "01:00", days: ["sun"], extreme: true, phone: true } as never)
    expect(t.store.list().find((x) => x.name === "Sly")).not.toHaveProperty("extreme")
    expect(t.store.list().find((x) => x.name === "Sly")).not.toHaveProperty("phone")
  })

  it("are listed with when they run and why one did not start, the prompt redacted", async () => {
    const t = setup()
    const r = await t.store.put({ name: "Key check", folder: t.cwd, prompt: "Rotate AKIA" + "ABCDEFGHIJKLMNOP", once: "2026-12-05T09:00" })
    await t.store.failed(r.id, "You are not signed in.")
    const list = (await t.client.list()).text
    expect(list).toContain(`Key check (id ${r.id}): once, at 2026-12-05 09:00`)
    expect(list).toContain("did not start at")
    expect(list).toContain("You are not signed in.")
    expect(list).toContain("[REDACTED]")
    expect(list).not.toContain("AKIA")
  })

  it("are changed only where the edit says, keeping what is yours to set, and a schedule replaces the other kind", async () => {
    const t = setup()
    const r = await t.store.put({ name: "Release", folder: t.cwd, prompt: "Release it", time: "07:00", days: ["fri"], extreme: true, phone: true })
    await t.client.save({ id: r.id, once: "2026-12-06T08:30" })
    expect(t.store.list()[0]).toMatchObject({ id: r.id, name: "Release", prompt: "Release it", once: "2026-12-06T08:30", days: [], extreme: true, phone: true })
    await t.client.save({ id: r.id, time: "06:00", days: ["sat"], enabled: false })
    expect(t.store.list()[0]).toMatchObject({ time: "06:00", days: ["sat"], enabled: false })
    expect(t.store.list()[0]).not.toHaveProperty("once")
    expect((await t.client.save({ id: "nope", name: "x" })).isError).toBe(true)
    expect((await t.client.save({ name: "Bad", prompt: "x", time: "25:00", days: ["mon"] })).text).toMatch(/^Not saved: A routine needs a time/)
  })

  it("are removed by id, recorded, and the tools offer nothing for Max approval, phones or triggers", async () => {
    const t = setup()
    const r = await t.store.put({ name: "Old", folder: t.cwd, prompt: "p", time: "07:00", days: ["mon"] })
    expect((await t.client.remove(r.id)).text).toBe("Removed: Old.")
    expect(t.store.list()).toEqual([])
    expect(t.records.at(-1)).toMatchObject({ event: "routine_removed", input: { name: "Old", by: "session" } })
    expect((await t.client.remove(r.id)).isError).toBe(true)
    const save = ROUTINE_TOOLS.find((x) => x.name === "save_routine")!
    expect(Object.keys(save.shape)).not.toEqual(expect.arrayContaining(["extreme"]))
    for (const k of ["extreme", "phone", "trigger", "account"]) expect(save.shape).not.toHaveProperty(k)
  })
})
