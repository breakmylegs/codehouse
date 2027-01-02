// R-506 S2a (2 Jan 2027): the kill switch is kept, and works with no Approver to tell (S2b stops starting it).
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { HostKillSwitch } from "../src/kill.js"

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true })
})

function killSwitch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kill-"))
  dirs.push(dir)
  const records: Array<Record<string, unknown>> = []
  const cancelAll = vi.fn()
  const interruptAll = vi.fn(async () => undefined)
  const k = new HostKillSwitch({
    broker: { cancelAll } as never,
    audit: { record: async (r: unknown) => (records.push(r as Record<string, unknown>), true) } as never,
    interruptAll,
    env: { GATEHOUSE_DATA_DIR: dir },
    log: () => undefined,
  })
  return { k, records, cancelAll, interruptAll, env: { GATEHOUSE_DATA_DIR: dir } }
}

describe("the kill switch with no Approver (R-506)", () => {
  it("engages at once: interrupts every session, cancels what waits, is recorded, and stays engaged after a restart", async () => {
    const t = killSwitch()
    const s = await t.k.engage("phone", "test")
    expect(s).toMatchObject({ engaged: true, by: "phone", approverConfirmed: true })
    expect(t.k.isEngaged()).toBe(true)
    expect(t.interruptAll).toHaveBeenCalledOnce()
    expect(t.cancelAll).toHaveBeenCalledOnce()
    expect(t.records.map((r) => r.event)).toEqual(["kill_switch_engaged"])
    // A new Host reads it back engaged.
    const again = new HostKillSwitch({ broker: { cancelAll: () => undefined } as never, audit: { record: async () => true } as never, interruptAll: async () => undefined, env: t.env, log: () => undefined })
    expect(again.isEngaged()).toBe(true)
  })

  it("is re-armed on the desktop only", async () => {
    const t = killSwitch()
    await t.k.engage("desktop")
    await expect(t.k.rearm("phone")).rejects.toThrow(/desktop/)
    expect(t.k.isEngaged()).toBe(true)
    expect(await t.k.rearm("desktop")).toMatchObject({ engaged: false, approverConfirmed: true })
  })
})
