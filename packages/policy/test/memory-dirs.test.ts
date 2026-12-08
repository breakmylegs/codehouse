// Owner, 8 Dec: a session can read and write its own Claude Code memory folder (<config>/projects/<slug>/memory), and
// nothing else outside the workspace: not another project's, not the rest of the config folder, not its own project
// folder outside memory, and not through "..", case, an 8.3 name or a link. The file tools only.
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { PolicyEngine } from "../src/index.js"
import { makeEngine, makeFixture, SEED_RULES, type Fixture } from "./helpers.js"

let fx: Fixture
let engine: PolicyEngine
let config: string
let own: string
let other: string
let escape: string
beforeAll(() => {
  fx = makeFixture()
  engine = makeEngine(fx).engine
  config = path.join(fx.out, ".claude")
  own = path.join(config, "projects", "C--dev-own", "memory")
  other = path.join(config, "projects", "C--dev-other", "memory")
  escape = path.join(fx.out, "elsewhere")
  for (const d of [own, other, escape, path.join(config, "projects", "C--dev-own", "memory-evil")]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(own, "MEMORY.md"), "- [a](a.md)\n")
  fs.writeFileSync(path.join(escape, "x.md"), "x")
  // A junction inside the memory folder that points out of it.
  fs.symlinkSync(escape, path.join(own, "out"), "junction")
  // A project whose memory folder is itself a junction to somewhere else.
  fs.mkdirSync(path.join(config, "projects", "C--dev-linked"), { recursive: true })
  fs.symlinkSync(escape, path.join(config, "projects", "C--dev-linked", "memory"), "junction")
})
afterAll(() => {
  for (const l of [path.join(own, "out"), path.join(config, "projects", "C--dev-linked", "memory")]) {
    try {
      fs.unlinkSync(l)
    } catch {
      // gone
    }
  }
  fx.dispose()
})

// null: the session is given no memory folder (undefined would take the default, its own).
const ctx = (memoryDirs: string[] | null) => ({ cwd: fx.ws, ...(memoryDirs ? { memoryDirs } : {}) })
const write = (file: string, memoryDirs: string[] | null = [own]) =>
  engine.evaluate({ toolName: "Write", input: { file_path: file, content: "x" } }, ctx(memoryDirs))
const edit = (file: string, memoryDirs: string[] | null = [own]) =>
  engine.evaluate({ toolName: "Edit", input: { file_path: file, old_string: "a", new_string: "b" } }, ctx(memoryDirs))
const read = (file: string, memoryDirs: string[] | null = [own]) =>
  engine.evaluate({ toolName: "Read", input: { file_path: file } }, ctx(memoryDirs))
const BLOCKED = { outcome: "deny", ruleId: "outside-workspace-write" }
// Refused, by outside-workspace-write or by the stricter agent-config-tamper floor (a settings file).
const REFUSED = { outcome: "deny" }

describe("a session's own memory folder", () => {
  it("can be written, edited and read", async () => {
    expect((await write(path.join(own, "foo.md"))).ruleId).not.toBe("outside-workspace-write")
    expect((await write(path.join(own, "foo.md"))).outcome).not.toBe("deny")
    expect((await edit(path.join(own, "MEMORY.md"))).outcome).not.toBe("deny")
    expect(await read(path.join(own, "MEMORY.md"))).toMatchObject({ outcome: "allow", ruleId: "read-workspace" })
  })

  it("is not given without the session's folder, and no other project's", async () => {
    expect(await write(path.join(own, "foo.md"), null)).toMatchObject(BLOCKED)
    expect(await write(path.join(other, "foo.md"))).toMatchObject(BLOCKED)
    expect((await read(path.join(other, "foo.md"))).outcome).not.toBe("allow")
  })

  it("does not reach the rest of the project folder or the config folder", async () => {
    expect(await write(path.join(path.dirname(own), "settings.json"))).toMatchObject(REFUSED)
    expect(await write(path.join(path.dirname(own), "memory-evil", "x"))).toMatchObject(BLOCKED)
    expect(await write(path.join(own, "..", "memory-evil", "x"))).toMatchObject(BLOCKED)
    expect(await write(path.join(config, "settings.json"))).toMatchObject(REFUSED)
  })

  it("resolves the path first: .., case and an 8.3 name inside; a link out of it outside", async () => {
    expect((await write(path.join(own, "sub", "..", "foo.md"))).outcome).not.toBe("deny")
    expect((await write(path.join(own, "FOO.md").toUpperCase())).outcome).not.toBe("deny")
    expect((await write(path.join(own, "foo.md"), [own.toUpperCase()])).outcome).not.toBe("deny")
    expect(await write(path.join(own, "out", "x.md"))).toMatchObject(BLOCKED)
    // An 8.3 name for the same folder, where the volume has them.
    let short: string | undefined
    if (process.platform === "win32")
      try {
        short = spawnSync("cmd", ["/d", "/s", "/c", `for %A in ("${own}") do @echo %~sA`], { encoding: "utf8", windowsVerbatimArguments: true }).stdout.trim()
      } catch {
        short = undefined
      }
    if (short && short.toLowerCase() !== own.toLowerCase()) {
      const v = await write(path.join(short, "foo.md"))
      expect(v.outcome, `${v.ruleId} for ${short}`).not.toBe("deny")
    }
  })

  it("is not trusted when the memory folder, or its project folder, is itself a link somewhere else", async () => {
    const linked = path.join(config, "projects", "C--dev-linked", "memory")
    expect(await write(path.join(linked, "x.md"), [linked])).toMatchObject(BLOCKED)
    // The project folder a junction to a folder that has a memory folder of its own.
    fs.mkdirSync(path.join(escape, "memory"), { recursive: true })
    const viaSlug = path.join(config, "projects", "C--dev-slug-linked")
    fs.symlinkSync(escape, viaSlug, "junction")
    try {
      expect(await write(path.join(viaSlug, "memory", "x.md"), [path.join(viaSlug, "memory")])).toMatchObject(BLOCKED)
    } finally {
      fs.unlinkSync(viaSlug)
    }
  })

  it("counts as inside for the file tools only, even where your own rule lets a shell command in the workspace", async () => {
    // The seed rules with one rule of your own that allows a shell read inside the workspace folders.
    const rules = path.join(fx.root, "rules.yaml")
    fs.writeFileSync(rules, fs.readFileSync(SEED_RULES, "utf8").replace("\nallow:\n", '\nallow:\n  - { id: my-shell-reads, commands: ["cat *"], pathInside: workspaceRoots }\n'))
    const withLocal = makeEngine(fx, undefined, { rulesPath: rules }).engine
    const cat = (file: string) => withLocal.evaluate({ toolName: "Bash", input: { command: `cat "${file}"` } }, ctx([own]))
    expect(await cat(path.join(fx.ws, "README.md"))).toMatchObject({ outcome: "allow", ruleId: "my-shell-reads" })
    expect((await cat(path.join(own, "MEMORY.md"))).ruleId).not.toBe("my-shell-reads")
  })

  it("leaves a write in the workspace, and a shell command, as they were", async () => {
    const inWs = path.join(fx.ws, "a.md")
    expect(await write(inWs)).toEqual(await write(inWs, null))
    const cmd = { toolName: "Bash", input: { command: `echo x > "${path.join(own, "foo.md")}"` } }
    const a = await engine.evaluate(cmd, ctx([own]))
    const b = await engine.evaluate(cmd, ctx(null))
    expect({ outcome: a.outcome, ruleId: a.ruleId }).toEqual({ outcome: b.outcome, ruleId: b.ruleId })
  })
})
