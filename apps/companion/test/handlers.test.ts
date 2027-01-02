import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { loadPolicy, redact, type Policy } from "@gatehouse/policy"
import {
  CompanionHandlers,
  DEBUG_TOOLS,
  type DebugClient,
  NOTIFY_INTERVAL_MS,
  NOTIFY_MAX_CHARS,
  type HostClient,
  type NotifyMessage,
} from "../src/index.js"
import { SUMMARY_MAX_CHARS, summarisePolicy } from "../src/summary.js"
import { SEED_RULES } from "../../../packages/policy/test/helpers.js"

// Mac fork: a workspace folder in this system's own form.
const DEV = process.platform === "win32" ? "C:/dev" : "/dev"

let root: string
let n = 0
let policy: Policy

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "gh-companion-"))
  policy = loadPolicy({ rulesPath: SEED_RULES, workspaceRootsOverride: [DEV] })
})
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

class FakeHost implements HostClient {
  sent: NotifyMessage[] = []
  accept = true
  delayMs = 0
  async notify(m: NotifyMessage): Promise<boolean> {
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs))
    if (this.accept) this.sent.push(m)
    return this.accept
  }
}

function make(over: Partial<ConstructorParameters<typeof CompanionHandlers>[0]> = {}) {
  const host = new FakeHost()
  let clock = 1_000_000
  const handlers = new CompanionHandlers({
    sessionId: "sess-1",
    cwd: DEV,
    host,
    policy: () => policy,
    redact: (v) => redact(v, { terms: ["AcmeCorp"] }),
    now: () => clock,
    ...over,
  })
  return { host, handlers, advance: (ms: number) => (clock += ms) }
}

describe("notify_user", () => {
  it("sends a short message, redacted, with the session id", async () => {
    const { host, handlers } = make()
    const secret = "ghp_" + "Ab1Cd2Ef3G".repeat(4)
    const r = await handlers.notifyUser(`Done with AcmeCorp build, token ${secret}`)
    expect(r).toEqual({ text: "Sent." })
    expect(host.sent).toHaveLength(1)
    expect(host.sent[0]?.sessionId).toBe("sess-1")
    expect(host.sent[0]?.text).not.toContain(secret)
    expect(host.sent[0]?.text).not.toContain("AcmeCorp")
    expect(host.sent[0]?.text.length).toBeLessThanOrEqual(NOTIFY_MAX_CHARS)
  })

  it("allows 140 characters and refuses 141, and refuses an empty message", async () => {
    const { handlers, host } = make()
    expect((await handlers.notifyUser("x".repeat(141))).isError).toBe(true)
    expect((await handlers.notifyUser("   \n\t ")).isError).toBe(true)
    expect(host.sent).toHaveLength(0)
    expect((await handlers.notifyUser("x".repeat(140))).text).toBe("Sent.")
  })

  it("collapses newlines and control characters into spaces", async () => {
    const { handlers, host } = make()
    await handlers.notifyUser("line one\nline two\u0007  end")
    expect(host.sent[0]?.text).toBe("line one line two end")
  })

  it("allows one a minute per session, and tells the agent when to retry", async () => {
    const { handlers, host, advance } = make()
    expect((await handlers.notifyUser("first")).text).toBe("Sent.")
    advance(10_000)
    const second = await handlers.notifyUser("second")
    expect(second.text).toMatch(/only one notification a minute.*50 seconds/)
    expect(host.sent).toHaveLength(1)
    advance(NOTIFY_INTERVAL_MS)
    expect((await handlers.notifyUser("third")).text).toBe("Sent.")
    expect(host.sent.map((m) => m.text)).toEqual(["first", "third"])
  })

  it("lets only one of two simultaneous calls through", async () => {
    const { handlers, host } = make()
    host.delayMs = 30
    const results = await Promise.all([handlers.notifyUser("a"), handlers.notifyUser("b")])
    const texts = results.map((r) => r.text)
    expect(texts.filter((t) => t === "Sent.")).toHaveLength(1)
    expect(texts.filter((t) => t.includes("only one notification"))).toHaveLength(1)
    expect(host.sent).toHaveLength(1)
  })

  it("reports an unreachable host without throwing, and does not use up the minute", async () => {
    const { handlers, host } = make()
    host.accept = false
    expect((await handlers.notifyUser("hello")).text).toContain("could not be reached")
    host.accept = true
    expect((await handlers.notifyUser("hello again")).text).toBe("Sent.")
  })
})

describe("create_checkpoint", () => {
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim()
  function repo(): string {
    const dir = path.join(root, `repo${n++}`)
    fs.mkdirSync(dir)
    git(dir, "init", "-q")
    fs.writeFileSync(path.join(dir, "a.txt"), "one\n")
    git(dir, "add", ".")
    git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init")
    return dir
  }

  it("saves a checkpoint, leaves secrets out of it and does not touch the working tree", async () => {
    const dir = repo()
    fs.writeFileSync(path.join(dir, "a.txt"), "two\n")
    fs.writeFileSync(path.join(dir, ".env"), "SECRET=1\n")
    fs.writeFileSync(path.join(dir, "new.txt"), "n\n")
    const before = git(dir, "status", "--porcelain")
    const { handlers } = make({ cwd: dir })
    const r = await handlers.createCheckpoint("before AcmeCorp refactor")
    expect(r.isError).toBeUndefined()
    const ref = /as (refs\/gatehouse\/checkpoints\/[^ ]+)\./.exec(r.text)?.[1] as string
    expect(ref).toMatch(/^refs\/gatehouse\/checkpoints\/sess-1\//)
    const files = git(dir, "ls-tree", "-r", "--name-only", ref).split("\n")
    expect(files).toEqual(expect.arrayContaining(["a.txt", "new.txt"]))
    expect(files).not.toContain(".env")
    expect(git(dir, "status", "--porcelain")).toBe(before)
    expect(git(dir, "log", "-1", "--format=%s", ref)).not.toContain("AcmeCorp")
  })

  it("explains itself outside a git repository and without a policy", async () => {
    const plain = fs.mkdtempSync(path.join(root, "plain-"))
    const outside = await make({ cwd: plain }).handlers.createCheckpoint("x")
    expect(outside.isError).toBe(true)
    expect(outside.text).toContain("No checkpoint")
    const noPolicy = await make({ policy: () => undefined }).handlers.createCheckpoint("x")
    expect(noPolicy).toMatchObject({ isError: true })
    expect(noPolicy.text).toContain("no policy is loaded")
  })
})

// R-506 (1 Jan 2027): the get_policy_summary tool is gone; summarisePolicy stays until S3 removes packages/policy.
describe("summarisePolicy", () => {
  it("keeps what always waits for approval, shortening the list instead, when there are many rules", () => {
    const many: Policy = {
      ...policy,
      rules: {
        ...policy.rules,
        allow: [
          ...policy.rules.allow,
          ...Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, commands: [`tool-number-${i} --with-some-flags*`] })),
        ],
      },
    } as Policy
    const text = summarisePolicy(many, DEV)
    expect(text).toContain("Variables, substitutions, heredocs and output redirection always need approval")
    expect(text).toMatch(/- and \d+ more\./)
    expect(text.length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS)
  })

  it("says so when no policy is loaded and notes a project overlay", () => {
    expect(summarisePolicy(undefined, DEV)).toContain("No policy is loaded")
    const withOverlay: Policy = {
      ...policy,
      overlays: { dev: { version: 1, removeAllow: ["safe-shell"] } },
    }
    const text = summarisePolicy(withOverlay, DEV)
    expect(text).not.toContain("git status*")
    expect(text).toContain("extra restrictions")
  })

  it("is cut to the size limit", () => {
    const big: Policy = {
      ...policy,
      rules: { ...policy.rules, allow: [{ id: "huge", commands: ["x".repeat(3000)] }] },
    }
    const text = summarisePolicy(big, DEV)
    expect(text.length).toBe(SUMMARY_MAX_CHARS)
    expect(text.endsWith("...")).toBe(true)
  })
})

describe("the debug tools (G37)", () => {
  function debugFake() {
    const calls: unknown[][] = []
    const client: DebugClient = {
      start: async (o) => (calls.push(["start", o]), { text: "Stopped" }),
      breakpoints: async (file, lines) => (calls.push(["breakpoints", file, lines]), { text: "Placed" }),
      step: async (kind) => (calls.push(["step", kind]), { text: "Stepped" }),
      state: async () => (calls.push(["state"]), { text: "Running" }),
      stop: async () => (calls.push(["stop"]), { text: "Stopped" }),
    }
    return { calls, client }
  }

  it("passes each call to the Host's debugger, breakpoints gathered by file and bad ones left out", async () => {
    const { calls, client } = debugFake()
    const { handlers } = make({ debug: client })
    const run = (name: string, a: Record<string, unknown>) => DEBUG_TOOLS.find((t) => t.name === name)!.run(handlers, a)
    await run("debug_start", { adapter: "Python", program: "app.py", args: ["--fast", 3], breakpoints: [{ file: "app.py", line: 3 }, { file: "app.py", line: 9 }, { file: "lib.py", line: 1 }, { file: "x.py", line: 1.5 }] })
    await run("debug_set_breakpoints", { file: "lib.py", lines: [4, -1, 6] })
    await run("debug_step", { kind: "stepIn" })
    expect(await run("debug_step", { kind: "evaluate" })).toMatchObject({ isError: true })
    await run("debug_state", {})
    await run("debug_stop", {})
    expect(calls).toEqual([
      ["start", { adapter: "Python", program: "app.py", args: ["--fast"], breakpoints: { "app.py": [3, 9], "lib.py": [1] } }],
      ["breakpoints", "lib.py", [4, 6]],
      ["step", "stepIn"],
      ["state"],
      ["stop"],
    ])
  })

  it("says the debugger is not available when no adapter is named, and offers no tool to evaluate anything", async () => {
    const { handlers } = make()
    expect(await handlers.debug("state", {})).toMatchObject({ isError: true, text: expect.stringMatching(/No debug adapter/) })
    expect(DEBUG_TOOLS.map((t) => t.name)).toEqual(["debug_start", "debug_set_breakpoints", "debug_step", "debug_state", "debug_stop"])
  })
})
