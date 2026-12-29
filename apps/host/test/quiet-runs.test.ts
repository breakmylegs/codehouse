// R-337 (Everworld, 29 Dec): an interval routine's run that ends quietly is archived (kept, out of the list); a run that
// changed something, was refused, or waits on you stays.
import { describe, expect, it } from "vitest"
import { QuietRuns } from "../src/quiet-runs.js"

function setup() {
  const archived: string[] = []
  const counted: string[] = []
  const q = new QuietRuns({ archive: async (id) => void archived.push(id), counted: async (id) => void counted.push(id), log: () => undefined })
  const turn = async (id: string, records: Array<Parameters<QuietRuns["onRecord"]>[0]>, pending = 0) => {
    q.watch(id, "r1")
    await q.onSession({ id, state: "starting" })
    await q.onSession({ id, state: "running", sdkSessionId: `sdk-${id}` })
    for (const r of records) q.onRecord({ session: id, ...r })
    return q.onSession({ id, state: "idle", sdkSessionId: `sdk-${id}`, pendingApprovals: pending })
  }
  return { q, archived, counted, turn }
}

describe("an interval routine's quiet runs", () => {
  it("archives a run that only looked, and counts it", async () => {
    const s = setup()
    expect(await s.turn("a", [{ event: "evaluate_permission", tool: "PowerShell", inputJson: '{"command":"pwsh -File ew-worker.ps1 claim"}', verdict: { outcome: "allow" } }])).toBe("archived")
    expect(s.archived).toEqual(["sdk-a"])
    expect(s.counted).toEqual(["r1"])
  })

  it("keeps a run that changed something, was refused, or waits on you", async () => {
    const s = setup()
    expect(await s.turn("w", [{ event: "evaluate_permission", tool: "Write", verdict: { outcome: "allow" } }])).toBe("kept")
    expect(await s.turn("c", [{ event: "evaluate_permission", tool: "Bash", inputJson: '{"command":"cd hq && git commit -m x"}', verdict: { outcome: "allow" } }])).toBe("kept")
    expect(await s.turn("r", [{ event: "unattended_refused", tool: "Bash", verdict: { outcome: "deny" } }])).toBe("kept")
    expect(await s.turn("p", [], 1)).toBe("kept")
    expect(s.archived).toEqual([])
  })

  it("leaves alone a session it was not told about, and one that has not run yet", async () => {
    const s = setup()
    expect(await s.q.onSession({ id: "other", state: "idle", sdkSessionId: "x" })).toBeUndefined()
    s.q.watch("n", "r1")
    expect(await s.q.onSession({ id: "n", state: "idle", sdkSessionId: "y" })).toBeUndefined()
    expect(s.archived).toEqual([])
  })
})
