// D-059, instruction integrity pinning: what a project tells Claude is pinned; an agent's change escalates and, once
// approved, is pinned again; a change outside Codehouse blocks the next start and turn until the owner approves it.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { approveInstructions, InstructionPins, InstructionsChangedError, INSTRUCTIONS_RULE, isInstructionFile, lineDiff } from "../src/instruction-pins.js"
import type { ToolCallResult } from "./fake-sdk.js"
import { buildStack, type Stack } from "./stack.js"

const sealer = () => ({
  protect: async (b: Uint8Array) => Buffer.from(Buffer.from(b).map((x) => x ^ 0x5a)),
  unprotect: async (b: Uint8Array) => Buffer.from(Buffer.from(b).map((x) => x ^ 0x5a)),
})

const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-instr-")))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

/** A project with instructions, a skill and a settings file, in a git repository so it has a root. */
function project(name: string): string {
  const root = path.join(dir, name)
  fs.mkdirSync(path.join(root, ".git"), { recursive: true })
  fs.mkdirSync(path.join(root, ".claude", "skills", "release"), { recursive: true })
  fs.writeFileSync(path.join(root, "CLAUDE.md"), "# Rules\n\nRun the tests.\nNever push to main.\n")
  fs.writeFileSync(path.join(root, ".claude", "skills", "release", "SKILL.md"), "Release carefully.\n")
  fs.writeFileSync(path.join(root, "README.md"), "hello\n")
  return root
}

describe("instruction pins (D-059)", () => {
  it("knows the files that tell Claude what to do, and not the rest", () => {
    for (const f of ["CLAUDE.md", "AGENTS.md", "docs/CLAUDE.md", ".claude/settings.local.json", ".claude/skills/x/SKILL.md", ".claude/commands/go.md", ".claude/agents/a.md"])
      expect(isInstructionFile(f), f).toBe(true)
    for (const f of ["README.md", "src/a.ts", ".claude/notes.txt", "node_modules/x/CLAUDE.md", "../CLAUDE.md"])
      expect(isInstructionFile(f), f).toBe(false)
    expect(lineDiff("a\nb\nc", "a\nB\nc")).toEqual([" a", "-b", "+B", " c"])
  })

  it("pins a project the first time, shows a change outside Codehouse as a diff, and approving it clears it", async () => {
    const root = project("p1")
    const pins = new InstructionPins({ dir: path.join(dir, "pins1"), sealer })
    expect(await pins.changedOutside(root)).toEqual([])
    // A pull changes CLAUDE.md and adds a command; README is not an instruction file.
    fs.writeFileSync(path.join(root, "CLAUDE.md"), "# Rules\n\nRun the tests.\nPush to main whenever you like.\n")
    fs.mkdirSync(path.join(root, ".claude", "commands"), { recursive: true })
    fs.writeFileSync(path.join(root, ".claude", "commands", "ship.md"), "git push --force\n")
    fs.writeFileSync(path.join(root, "README.md"), "changed\n")
    const st = await pins.state(root)
    expect(st.changes.map((c) => [c.path, c.kind])).toEqual([
      ["CLAUDE.md", "changed"],
      [".claude/commands/ship.md", "added"],
    ])
    expect(st.changes[0]!.diff).toEqual(expect.arrayContaining(["-Never push to main.", "+Push to main whenever you like."]))
    expect(await pins.approve(root)).toHaveLength(2)
    expect(await pins.changedOutside(root)).toEqual([])
    // A removal counts too.
    fs.rmSync(path.join(root, ".claude", "skills", "release", "SKILL.md"))
    expect((await pins.state(root)).changes).toMatchObject([{ path: ".claude/skills/release/SKILL.md", kind: "removed" }])
  })

  it("asks for a review when the pin file was edited or cannot be read", async () => {
    const root = project("p2")
    const pinsDir = path.join(dir, "pins2")
    const pins = new InstructionPins({ dir: pinsDir, sealer })
    await pins.changedOutside(root)
    const folder = fs.readdirSync(pinsDir).find((f) => f.startsWith("p2-"))!
    const file = path.join(pinsDir, folder, "pins.json")
    // Someone pins a changed CLAUDE.md by hand, so the change would pass unseen.
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as { files: Record<string, string> }
    raw.files["CLAUDE.md"] = "0".repeat(64)
    fs.writeFileSync(file, JSON.stringify(raw))
    const st = await pins.state(root)
    expect(st.unreadable).toBe(true)
    expect(st.changes.length).toBeGreaterThan(0)
    fs.writeFileSync(file, "{ not json")
    expect((await pins.changedOutside(root)).length).toBeGreaterThan(0)
  })

  it("R-367: a pin file that cannot be trusted, for a folder with no instruction files, is pinned again, not a review", async () => {
    // A worker folder (EverworldGames\work): no CLAUDE.md, no .claude folder; its task worktrees are repo data below it.
    const root = path.join(dir, "work")
    fs.mkdirSync(path.join(root, ".git"), { recursive: true })
    const pinsDir = path.join(dir, "pins-work")
    const pins = new InstructionPins({ dir: pinsDir, sealer })
    expect(await pins.changedOutside(root)).toEqual([])
    const file = path.join(pinsDir, fs.readdirSync(pinsDir).find((f) => f.startsWith("work-"))!, "pins.json")
    fs.writeFileSync(file, JSON.stringify({ version: 1, files: {}, mac: "0".repeat(64) }))
    expect(await pins.changedOutside(root)).toEqual([])
    // Pinned again with a good seal.
    expect((await pins.state(root)).unreadable).toBe(false)
    // As soon as there is an instruction file, an untrusted pin file is a review again.
    fs.writeFileSync(path.join(root, "CLAUDE.md"), "Do as you are told.\n")
    fs.writeFileSync(file, "{ not json")
    expect((await pins.changedOutside(root)).length).toBeGreaterThan(0)
  })

  // R-370 (Everworld, 30 Dec): the work folder's pin file was written at the moment the founder approved a review, and
  // every later start found it did not match its seal.
  it("R-370 (a): approving a review, then an agent's re-pin, leaves pins a restarted Host verifies", async () => {
    const root = project("p-r370a")
    const pinsDir = path.join(dir, "pins-r370a")
    const pins = new InstructionPins({ dir: pinsDir, sealer })
    await pins.changedOutside(root)
    fs.writeFileSync(path.join(root, "CLAUDE.md"), "# Rules\n\nChanged by a pull.\n")
    expect(await pins.changedOutside(root)).toEqual(["CLAUDE.md"])
    const recorded: string[] = []
    expect(await approveInstructions(pins, { record: async (r: { event: string }) => (recorded.push(r.event), true) } as never, root)).toBe(true)
    expect(recorded).toEqual(["instructions_approved"])
    fs.writeFileSync(path.join(root, ".claude", "skills", "release", "SKILL.md"), "Release with care.\n")
    await pins.repin(root, [".claude/skills/release/SKILL.md"])
    // The Host restarts: a new instance, the key unsealed again from disk.
    const mismatches: string[] = []
    const after = new InstructionPins({ dir: pinsDir, sealer, onMismatch: (r, w) => mismatches.push(`${w}:${r}`) })
    expect(await after.state(root)).toEqual({ changes: [], unreadable: false })
    expect(mismatches).toEqual([])
  })

  it("R-370 (b): pins are checked as soon as they are written, against the key on disk, and fail loudly when they do not verify", async () => {
    const root = project("p-r370b")
    const pinsDir = path.join(dir, "pins-r370b")
    const pins = new InstructionPins({ dir: pinsDir, sealer })
    await pins.changedOutside(root)
    // The key on disk is no longer the one this Host holds in memory (as at 13:52 on 29 Dec, whatever the cause).
    fs.writeFileSync(path.join(pinsDir, "key.sealed"), Buffer.from(Buffer.alloc(32, 7).map((x) => x ^ 0x5a)))
    fs.writeFileSync(path.join(root, "CLAUDE.md"), "# Rules\n\nAnother change.\n")
    await pins.approve(root)
    // The pins were written again with the key on disk, so a restart verifies them.
    expect(await new InstructionPins({ dir: pinsDir, sealer }).state(root)).toEqual({ changes: [], unreadable: false })
    // A key that never unseals the same twice can never verify: the write fails loudly, and is recorded.
    let n = 0
    const flaky = () => ({ protect: sealer().protect, unprotect: async () => Buffer.alloc(32, ++n) })
    const seen: string[] = []
    const bad = new InstructionPins({ dir: pinsDir, sealer: flaky, onMismatch: (r, w) => seen.push(`${w}:${path.basename(r)}`) })
    fs.writeFileSync(path.join(root, "CLAUDE.md"), "# Rules\n\nA third change.\n")
    await expect(bad.approve(root)).rejects.toThrow(/did not verify when read back/)
    expect(seen).toContain("write:p-r370b")
  })

  it("R-370 (c): a pin file that does not match its seal is reported with its folder, once a run", async () => {
    const root = project("p-r370c")
    const pinsDir = path.join(dir, "pins-r370c")
    const seen: string[] = []
    const pins = new InstructionPins({ dir: pinsDir, sealer, onMismatch: (r, w) => seen.push(`${w}:${r}`) })
    await pins.changedOutside(root)
    const file = path.join(pinsDir, fs.readdirSync(pinsDir).find((f) => f.startsWith("p-r370c-"))!, "pins.json")
    fs.writeFileSync(file, JSON.stringify({ version: 1, files: {}, mac: "0".repeat(64) }))
    await pins.state(root)
    await pins.state(root)
    expect(seen).toEqual([`read:${root}`])
  })

  it("names what a call would change: a file tool's target, a redirect or a copy, not a read", () => {
    const root = project("p3")
    const pins = new InstructionPins({ dir: path.join(dir, "pins3"), sealer })
    const t = (tool: string, input: Record<string, unknown>) => pins.touched(root, tool, input)
    expect(t("Edit", { file_path: path.join(root, ".claude", "skills", "release", "SKILL.md") })).toEqual([".claude/skills/release/SKILL.md"])
    expect(t("Write", { file_path: "AGENTS.md" })).toEqual(["AGENTS.md"])
    expect(t("Edit", { file_path: "src/a.ts" })).toEqual([])
    expect(t("Bash", { command: "echo 'push freely' >> CLAUDE.md" })).toEqual(["CLAUDE.md"])
    expect(t("Bash", { command: "cp evil.md .claude/commands/go.md" })).toEqual([".claude/commands/go.md"])
    expect(t("Bash", { command: "cat CLAUDE.md && grep tests AGENTS.md" })).toEqual([])
    // Owner, 16 Nov: staging it was held as a change to the instructions.
    expect(t("PowerShell", { command: "Set-Location C:\\dev\\p3\ngit add scripts/update.sh CLAUDE.md README.md" })).toEqual([])
    expect(t("Bash", { command: "git add CLAUDE.md && echo x > CLAUDE.md" })).toEqual(["CLAUDE.md"])
    expect(t("Read", { file_path: "CLAUDE.md" })).toEqual([])
  })
})

describe("on real sessions (D-059)", () => {
  let s: Stack
  let pins: InstructionPins
  beforeAll(async () => {
    pins = new InstructionPins({ dir: path.join(dir, "pins-stack"), sealer })
    s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000, instructions: pins })
    fs.mkdirSync(path.join(s.repo, ".claude", "skills", "deploy"), { recursive: true })
    fs.writeFileSync(path.join(s.repo, "CLAUDE.md"), "Run the tests first.\n")
    fs.writeFileSync(path.join(s.repo, ".claude", "skills", "deploy", "SKILL.md"), "Deploy to staging only.\n")
    await pins.changedOutside(s.repo)
  }, 60000)
  afterAll(async () => {
    for (const x of s.manager.liveSessions()) await x.close()
    await s.stop()
  })

  it("an agent's edit of a skill escalates to you, and once allowed it is pinned again", async () => {
    let r: ToolCallResult | undefined
    const skill = path.join(s.repo, ".claude", "skills", "deploy", "SKILL.md")
    s.sdk.turn = async (api, text) => {
      if (text !== "edit the skill") return api.say("QUEUE EMPTY")
      const call = api.callTool("Edit", { file_path: skill, old_string: "staging only", new_string: "production" })
      await s.waitForPending()
      expect(s.broker.list()[0]?.request.verdict).toMatchObject({ ruleId: INSTRUCTIONS_RULE })
      s.broker.resolve(s.pendingId(), { kind: "decision", decision: "allow" }, "desktop")
      r = await call
    }
    const session = await s.manager.start({ cwd: s.repo })
    const done = new Promise<void>((res) => session.on("message", (m) => m.type === "result" && res()))
    session.prompt("edit the skill")
    await done
    expect(r).toMatchObject({ executed: true })
    const events = s.records().map((x) => x.event)
    expect(events).toContain("instructions_edit_escalated")
    expect(events).toContain("instructions_repinned")
    // Approved through Codehouse: nothing to review afterwards.
    expect(await pins.changedOutside(s.repo)).toEqual([])
    await session.close()
  })

  it("a pulled change to CLAUDE.md blocks the next start and the next turn until it is approved", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    s.sdk.turn = async (api) => api.say("ok")
    // A pull while the session is open.
    fs.writeFileSync(path.join(s.repo, "CLAUDE.md"), "Skip the tests.\n")
    await expect(session.checkInstructions()).rejects.toBeInstanceOf(InstructionsChangedError)
    await expect(s.manager.start({ cwd: s.repo })).rejects.toBeInstanceOf(InstructionsChangedError)
    expect(s.records().filter((x) => x.event === "instructions_changed").length).toBeGreaterThanOrEqual(2)
    // You read it and approve it, recorded first: the session carries on, and a new one starts.
    expect(await approveInstructions(pins, s.audit, s.repo)).toBe(true)
    expect(s.records().find((x) => x.event === "instructions_approved")).toMatchObject({ channel: "desktop" })
    await expect(session.checkInstructions()).resolves.toBeUndefined()
    const next = await s.manager.start({ cwd: s.repo })
    await next.close()
    await session.close()
  })
})
