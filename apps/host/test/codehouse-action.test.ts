// Section 6: a command Codehouse runs itself runs with no credential, at the session's level, stops on the kill switch,
// and is recorded with its outcome.
import { EventEmitter } from "node:events"
import { describe, expect, it } from "vitest"
import { runCodehouseAction, withoutCredentials, type ActionDeps } from "../src/codehouse-action.js"

/** A child that ends with the given code after a moment, and can be killed. */
function child(code: number, ms = 30) {
  const c = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; kill: () => void }
  c.stdout = new EventEmitter()
  c.stderr = new EventEmitter()
  const t = setTimeout(() => c.emit("close", code), ms)
  c.kill = () => {
    clearTimeout(t)
    c.emit("close", null)
  }
  setTimeout(() => c.stdout.emit("data", Buffer.from("out\n")), 5)
  return c
}

function setup(o: { kill?: () => boolean } = {}) {
  const records: Array<Record<string, unknown>> = []
  const started: Array<{ command: string; env: NodeJS.ProcessEnv; level: string }> = []
  const deps: ActionDeps = {
    audit: { record: async (r) => (records.push(r as unknown as Record<string, unknown>), true) },
    kill: { isEngaged: o.kill ?? (() => false) },
    env: { PATH: "C:/bin", ANTHROPIC_API_KEY: "sk", GH_TOKEN: "t", AWS_SECRET_ACCESS_KEY: "s", MY_PASSWORD: "p" },
    start: (command, _cwd, env, level) => {
      started.push({ command, env, level })
      return child(command.includes("fail") ? 1 : 0, command.includes("slow") ? 5000 : 30) as never
    },
  }
  const run = (command = "npm test") =>
    runCodehouseAction({ sessionId: "s1", cwd: "C:/p", project: "p", command, why: "a check", level: "low" }, deps)
  return { run, records, started }
}

describe("Codehouse's own actions (section 6)", () => {
  it("runs a command with no credential in its environment, at the session's level, and records it", async () => {
    const t = setup()
    const r = await t.run()
    expect(r).toMatchObject({ ran: true, exitCode: 0, killed: false, timedOut: false })
    expect(r.output).toContain("out")
    expect(t.started[0]!.level).toBe("low")
    expect(t.started[0]!.env).toEqual({ PATH: "C:/bin" })
    expect(t.records[0]).toMatchObject({ event: "codehouse_action", input: { command: "npm test", ran: true, exitCode: 0 } })
    expect(withoutCredentials({ CLAUDE_CODE_OAUTH_TOKEN: "x", NPM_CONFIG__AUTH: "y", HOME: "h" })).toEqual({ HOME: "h" })
  })

  // R-506 (owner, 1 Jan 2027): there are no Codehouse rules, so Codehouse's own action is neither judged nor put to a
  // person: it runs, recorded as Codehouse's.
  it("runs without asking anyone, and records that Codehouse ran it", async () => {
    const t = setup()
    expect(await t.run("rm -rf build")).toMatchObject({ ran: true })
    expect(t.records[0]).toMatchObject({ event: "codehouse_action", verdict: { decidedBy: "codehouse", outcome: "allow" } })
  })

  it("does not start while the kill switch is engaged, and stops when it is engaged mid-run", async () => {
    const off = setup({ kill: () => true })
    expect(await off.run()).toMatchObject({ ran: false, refused: "the kill switch is engaged" })
    expect(off.started).toHaveLength(0)
    let engaged = false
    const mid = setup({ kill: () => engaged })
    const p = mid.run("slow")
    setTimeout(() => (engaged = true), 5)
    const r = await p
    // Stopped long before the five seconds it would have run.
    expect(r).toMatchObject({ ran: true, killed: true, exitCode: null })
    expect(r.ms).toBeLessThan(2000)
  })
})
