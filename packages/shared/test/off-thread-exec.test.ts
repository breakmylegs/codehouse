// N36, FI-163 (2 Jan 2027): programs started by worker threads, so their start does not hold the Host's event loop.
// The caller's side is execFile's; these check that it behaves as execFile does, with the workers forced on ("win32").
import { afterAll, describe, expect, it } from "vitest"
import {
  DEADLINE_GRACE_MS,
  DEFAULT_DEADLINE_MS,
  deadlineFor,
  execFileOffThread,
  execFileOffThreadAsync,
  offThreadStarts,
  stopOffThreadWorkers,
  windowsEnv,
  workerCount,
} from "../src/node/off-thread-exec.js"

const node = process.execPath
const run = (args: string[], opts: Parameters<typeof execFileOffThread>[2] = {}) =>
  new Promise<{ err: (Error & { code?: unknown; killed?: boolean; signal?: unknown }) | null; stdout: string | Buffer; stderr: string | Buffer; child: ReturnType<typeof execFileOffThread> }>((resolve) => {
    const child = execFileOffThread(node, args, opts, (err, stdout, stderr) => resolve({ err, stdout, stderr, child }), "win32")
  })

afterAll(() => stopOffThreadWorkers())

describe("programs started off the event loop", () => {
  it("gives what execFile gives: the output, and the exit code of a program that fails", async () => {
    const before = offThreadStarts()
    const ok = await run(["-e", "console.log('hi'); console.error('there')"])
    expect(ok.err).toBeNull()
    expect(String(ok.stdout).trim()).toBe("hi")
    expect(String(ok.stderr).trim()).toBe("there")
    const bad = await run(["-e", "process.exit(3)"])
    expect(bad.err?.code).toBe(3)
    expect(offThreadStarts()).toBe(before + 2)
  })

  it("stops a program at its time limit, and on kill, and closes its input when asked", async () => {
    const late = await run(["-e", "setTimeout(() => {}, 20000)"], { timeout: 300 })
    expect(late.err?.killed).toBe(true)
    const killed = new Promise<{ err: { signal?: unknown; killed?: boolean } | null }>((resolve) => {
      const c = execFileOffThread(node, ["-e", "setTimeout(() => {}, 20000)"], {}, (err) => resolve({ err }), "win32")
      setTimeout(() => c.kill(), 300)
    })
    expect((await killed).err).not.toBeNull()
    const reads = await new Promise<string>((resolve) => {
      const c = execFileOffThread(node, ["-e", "let n = 0; process.stdin.on('data', (d) => (n += d.length)); process.stdin.on('end', () => console.log('ended ' + n))"], {}, (_e, out) => resolve(String(out).trim()), "win32")
      setTimeout(() => c.stdin?.end(), 200)
    })
    expect(reads).toBe("ended 0")
  }, 30_000)

  it("gives bytes when asked, and the reason when the program is not there", async () => {
    const bytes = await run(["-e", "process.stdout.write(Buffer.from([0, 1, 2]))"], { encoding: "buffer" })
    expect(Buffer.isBuffer(bytes.stdout)).toBe(true)
    expect([...(bytes.stdout as Buffer)]).toEqual([0, 1, 2])
    await expect(execFileOffThreadAsync("no-such-program-codehouse-test", [])).rejects.toMatchObject({ code: "ENOENT" })
  })

  // Everworld R9: a worker's own environment is a plain copy, which on Windows can hold Path and PATH both, or lose one.
  it("finds a program by name with the Host's own path, and keeps each environment name once", async () => {
    const byName = await new Promise<{ err: unknown; out: string }>((resolve) =>
      execFileOffThread("node", ["-e", "console.log('found')"], {}, (err, out) => resolve({ err, out: String(out).trim() }), "win32"),
    )
    expect(byName).toEqual({ err: null, out: "found" })
    expect(windowsEnv({ Path: "C:/a", PATH: "C:/b", HOME: "h", GONE: undefined })).toEqual({ Path: "C:/a", HOME: "h" })
  })

  // REV-067 F1: a timeout could fire before the pid reached this thread, so no kill reached the program. The starter
  // thread kills it instead, as it knows the pid the moment it starts.
  it("stops a program told to at once, before its pid has reached this thread, and keeps a deadline of its own", async () => {
    const stopped = await new Promise<{ err: { killed?: boolean; code?: unknown } | null; ms: number }>((resolve) => {
      const t0 = Date.now()
      const c = execFileOffThread(node, ["-e", "setTimeout(() => {}, 20000)"], {}, (err) => resolve({ err, ms: Date.now() - t0 }), "win32")
      expect(c.pid).toBeUndefined()
      c.killTree()
    })
    expect(stopped.err).not.toBeNull()
    expect(stopped.ms).toBeLessThan(15_000)
    expect(deadlineFor(5_000)).toBe(5_000 + DEADLINE_GRACE_MS)
    expect(deadlineFor(undefined)).toBe(DEFAULT_DEADLINE_MS)
    expect(deadlineFor(0)).toBe(DEFAULT_DEADLINE_MS)
  }, 30_000)

  // REV-067 F2: the health readings have a worker of their own, so they never wait behind slow git starts.
  it("runs a health reading on its own lane while the other workers are busy", async () => {
    const quick = () =>
      new Promise<string>((resolve) =>
        execFileOffThread(node, ["-e", "console.log('quick')"], { lane: "fast" }, (_e, out) => resolve(String(out).trim()), "win32"),
      )
    await quick() // the lane's worker made, so what follows measures waiting, not its first start
    let busyDone = 0
    const kids: Array<ReturnType<typeof execFileOffThread>> = []
    const busy = [0, 1, 2].map(
      () =>
        new Promise<void>((resolve) => {
          kids.push(execFileOffThread(node, ["-e", "setTimeout(() => {}, 20000)"], {}, () => (busyDone++, resolve()), "win32"))
        }),
    )
    expect(await quick()).toBe("quick")
    // It came back while slow ones were still running: three on two workers, so at least one waits its turn. Measured on
    // Fury (2 Jan): a warmed start about 3.3 s alone, 3.7 s on its lane beside three others, and a queued one 6.8 s.
    expect(busyDone).toBeLessThan(3)
    for (const k of kids) k.killTree()
    await Promise.all(busy)
  }, 60_000)

  it("uses two workers unless told 1 to 4", () => {
    expect(workerCount({})).toBe(2)
    expect(workerCount({ GATEHOUSE_SPAWN_WORKERS: "4" })).toBe(4)
    expect(workerCount({ GATEHOUSE_SPAWN_WORKERS: "9" })).toBe(2)
  })
})
