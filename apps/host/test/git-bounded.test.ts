// Fixed 30 Nov: a git command that starts helpers holding its output open (git ls-remote to a local remote, on
// Windows) hung a push decision, since execFile's own timeout stops only git. runBounded fails at its limit whatever
// the command does, and stops what it started as well as it can.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { runBounded } from "../src/commit-scan.js"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-bounded-"))
// The tree is stopped by taskkill in the starter thread, which a busy computer can take seconds to start, and the child
// runs in this folder until then: the answer never waits on it, so cleaning up does.
afterAll(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 40, retryDelay: 500 }), 30_000)

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

describe("a command that never answers", () => {
  it("fails at its limit, even when what it started holds its output open", async () => {
    const pidFile = path.join(dir, "grandchild.pid")
    const childFile = path.join(dir, "child.pid")
    // The child starts a grandchild that shares its output and sleeps two minutes, then sleeps two minutes itself.
    const script = `
      require("node:fs").writeFileSync(${JSON.stringify(childFile)}, String(process.pid))
      const { spawn } = require("node:child_process")
      const g = spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], { stdio: "inherit" })
      require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(g.pid))
      setTimeout(() => {}, 120000)
    `
    const t0 = Date.now()
    await expect(runBounded(process.execPath, ["-e", script], { cwd: dir }, 15_000)).rejects.toThrow(/did not answer in 15 seconds/)
    // Well before the two minutes the child would sleep (starting a process can itself be slow on a busy computer).
    expect(Date.now() - t0).toBeLessThan(75_000)
    // What it started is stopped as well as can be (taskkill /T on Windows, which a busy computer can be slow to run,
    // and which does not always reach a grandchild): the answer never waits on it. Whatever is left is cleared here.
    // The child too: run from a plain Node process it is stopped within seconds, but inside the test runner's fork it
    // has outlived the test, holding the folder.
    for (const f of [pidFile, childFile])
      if (fs.existsSync(f)) {
        const pid = Number(fs.readFileSync(f, "utf8"))
        if (alive(pid)) process.kill(pid)
      }
  }, 150_000)

  it("gives the output of one that answers", async () => {
    expect((await runBounded(process.execPath, ["-e", "process.stdout.write('ok')"], { cwd: dir })).trim()).toBe("ok")
  })
})
