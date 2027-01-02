// N36, FI-163 (2 Jan 2027): programs started by worker threads, so their start does not hold the Host's event loop.
// The caller's side is execFile's; these check that it behaves as execFile does, with the workers forced on ("win32").
import { afterAll, describe, expect, it } from "vitest"
import { execFileOffThread, execFileOffThreadAsync, offThreadStarts, stopOffThreadWorkers, workerCount } from "../src/node/off-thread-exec.js"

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

  it("uses two workers unless told 1 to 4", () => {
    expect(workerCount({})).toBe(2)
    expect(workerCount({ GATEHOUSE_SPAWN_WORKERS: "4" })).toBe(4)
    expect(workerCount({ GATEHOUSE_SPAWN_WORKERS: "9" })).toBe(2)
  })
})
