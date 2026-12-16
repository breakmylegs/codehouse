// C-001: test files run one per process, as many at once as free memory allows; a failure is retried once and logged,
// and a file that fails twice fails the run.
import { describe, expect, it } from "vitest"
import {
  BATCH,
  jobPlan,
  listTestFiles,
  MAX_WORKERS,
  PER_FILE_BYTES,
  RESERVE_BYTES,
  runShards,
  workersFor,
} from "../../../scripts/test-shards.mjs"

const GB = 1024 ** 3

describe("memory-aware test sharding (C-001)", () => {
  it("caps how many files run at once by free memory and by cores, never below one", () => {
    expect(workersFor(1 * GB, 16)).toBe(1)
    expect(workersFor(RESERVE_BYTES + 3 * PER_FILE_BYTES, 16)).toBe(3)
    expect(workersFor(64 * GB, 4)).toBe(3)
    expect(workersFor(64 * GB, 1)).toBe(1)
  })

  it("never runs more than MAX_WORKERS at once, however many cores (owner's 24-core laptop, 16 Dec)", () => {
    expect(MAX_WORKERS).toBe(12)
    expect(workersFor(64 * GB, 24)).toBe(MAX_WORKERS)
    expect(workersFor(256 * GB, 64)).toBe(MAX_WORKERS)
    // A Mac or a smaller laptop is not affected.
    expect(workersFor(64 * GB, 10)).toBe(9)
  })

  it("never runs more at once than the memory free at each start allows", async () => {
    let running = 0
    let most = 0
    let free = RESERVE_BYTES + 2 * PER_FILE_BYTES
    const run = async () => {
      running++
      most = Math.max(most, running)
      await new Promise((r) => setTimeout(r, 20))
      running--
      return { ok: true, out: "" }
    }
    await runShards(["a", "b", "c", "d", "e"], { freemem: () => free, run, log: () => undefined })
    expect(most).toBe(2)
    // Under pressure: one at a time.
    most = 0
    free = 1 * GB
    await runShards(["a", "b", "c"], { freemem: () => free, run, log: () => undefined })
    expect(most).toBe(1)
  })

  // O60, 28 Nov: a gate at Low (2 GB job, 877 MB in use) started eight files in a process and died in 19 s.
  it("plans by the session's job: stops naming the level, one file at a time when tight, and as before with no cap", async () => {
    expect(jobPlan(undefined)).toEqual({ batch: BATCH })
    expect(jobPlan({ limitMb: 0, usedMb: 5000 })).toEqual({ batch: BATCH })
    const stop = jobPlan({ limitMb: 1024, usedMb: 300 })
    expect(stop.stop).toMatch(/Raise the session to Low/)
    expect(jobPlan({ limitMb: 2048, usedMb: 877 })).toMatchObject({ batch: 1, maxWorkers: 1 })
    expect(jobPlan({ limitMb: 2048, usedMb: 877 }).stop).toBeUndefined()
    expect(jobPlan({ limitMb: 8192, usedMb: 1000 })).toMatchObject({ batch: BATCH, maxWorkers: 4 })
    // The cap holds however much the computer has free.
    let running = 0
    let most = 0
    const run = async () => {
      most = Math.max(most, ++running)
      await new Promise((r) => setTimeout(r, 20))
      running--
      return { ok: true, out: "" }
    }
    await runShards(["a", "b", "c", "d"], { freemem: () => 64 * GB, run, log: () => undefined, maxWorkers: 1 })
    expect(most).toBe(1)
  })

  it("retries a failing file once and logs it; one that fails twice fails the run", async () => {
    const seen = new Map<string, number>()
    const logs: string[] = []
    const run = async (f: string) => {
      const n = (seen.get(f) ?? 0) + 1
      seen.set(f, n)
      // flaky.test.ts fails only the first time; broken.test.ts always fails (an injected failing test).
      return { ok: f === "fine.test.ts" || (f === "flaky.test.ts" && n > 1), out: `out of ${f}` }
    }
    const r = await runShards(["fine.test.ts", "flaky.test.ts", "broken.test.ts"], {
      freemem: () => 64 * GB,
      run,
      log: (l: string) => void logs.push(l),
    })
    expect(r.failed).toEqual(["broken.test.ts"])
    expect(r.passedOnRetry).toEqual(["flaky.test.ts"])
    expect(seen.get("broken.test.ts")).toBe(2)
    expect(seen.get("fine.test.ts")).toBe(1)
    expect(logs).toContain("[shards] retry once: flaky.test.ts")
  })

  it("runs files in batches; a failing batch reruns only the files it names as failing, each on its own", async () => {
    const calls: Array<string | string[]> = []
    const run = async (f: string | string[]) => {
      calls.push(f)
      if (Array.isArray(f)) return f.includes("b.test.ts") ? { ok: false, out: " FAIL  |host| b.test.ts > adds\n" } : { ok: true, out: "" }
      return { ok: f !== "b.test.ts", out: "" }
    }
    const r = await runShards(["a.test.ts", "b.test.ts", "c.test.ts", "d.test.ts"], { freemem: () => 1 * GB, run, log: () => undefined, batch: 3 })
    expect(calls).toEqual([["a.test.ts", "b.test.ts", "c.test.ts"], "b.test.ts", "d.test.ts"])
    expect(r.failed).toEqual(["b.test.ts"])
    expect(r.passedOnRetry).toEqual([])
    // A batch that crashes without naming a file: every file in it runs on its own.
    calls.length = 0
    await runShards(["a.test.ts", "c.test.ts"], { freemem: () => 1 * GB, run: async (f: string | string[]) => (calls.push(f), { ok: !Array.isArray(f), out: "Worker exited" }), log: () => undefined, batch: 2 })
    expect(calls).toEqual([["a.test.ts", "c.test.ts"], "a.test.ts", "c.test.ts"])
  })

  it("finds the workspaces' test files", () => {
    const files = listTestFiles()
    expect(files).toContain("apps/host/test/test-shards.test.ts")
    expect(files.every((f) => /^(apps|packages)\/[^/]+\/test\//.test(f))).toBe(true)
  })
})
