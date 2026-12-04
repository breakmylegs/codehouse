// Owner, 4 Dec: "I setup a routine and it failed to start." It was saved while working on an added account, started
// on the main one, which was not signed in, and said why only in the Host's log. A routine now keeps its account,
// one saved before that runs on the account your latest session used, and a failed start is kept on the routine.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { checkRoutine, routineSessionOptions, RoutineScheduler, RoutineStore, type Routine } from "../src/routines.js"

const folder = path.resolve(path.sep, "dev", "shop")
const base = { name: "Nightly", folder, prompt: "Run the tests", time: "23:00", days: ["wed" as const] }
const dirs: string[] = []
const file = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-routines-"))
  dirs.push(d)
  return path.join(d, "routines.json")
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

describe("a routine's account", () => {
  it("is kept when one is named, and only an account's id", () => {
    expect(checkRoutine({ ...base, account: "33ad44be" })).toMatchObject({ account: "33ad44be" })
    expect(checkRoutine({ ...base, account: "../../etc" })).not.toHaveProperty("account")
    expect(checkRoutine(base)).not.toHaveProperty("account")
  })

  it("is the one its sessions start on, else the one your latest session used, never named for the main one", () => {
    const r = { id: "r1", ...checkRoutine(base) } as Routine
    expect(routineSessionOptions({ ...r, account: "33ad44be" }, "other")).toMatchObject({ account: "33ad44be" })
    expect(routineSessionOptions(r, "33ad44be")).toMatchObject({ account: "33ad44be" })
    expect(routineSessionOptions(r, undefined)).not.toHaveProperty("account")
    expect(routineSessionOptions(r, "main")).not.toHaveProperty("account")
  })
})

describe("a routine that does not start", () => {
  it("keeps why, read back after a restart, until it next starts", async () => {
    const f = file()
    const store = new RoutineStore(f)
    const r = await store.put({ ...base, once: "2026-12-03T23:00" })
    const scheduler = new RoutineScheduler({
      store,
      log: () => undefined,
      start: async () => {
        throw new Error("You are not signed in.")
      },
      now: () => new Date("2026-12-03T23:00:30"),
    })
    await scheduler.check()
    expect(new RoutineStore(f).list()[0]).toMatchObject({ id: r.id, lastError: { message: "You are not signed in." } })
    await store.started(r.id)
    expect(new RoutineStore(f).list()[0]!.lastError).toBeUndefined()
  })
})
