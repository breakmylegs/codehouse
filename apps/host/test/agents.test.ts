// /agents: subagent files read tolerantly; one asking for a permission mode Codehouse never allows stops a session
// before it starts (invariant 3); a new one is written for the project without a permission mode, never over another.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { forbiddenAgents, listAgents, newAgentProblem, parseAgent, writeAgent } from "../src/agents.js"
import { buildStack, type Stack } from "./stack.js"

const agent = (fields: string, body = "Do the thing.") => `---\n${fields}\n---\n\n${body}\n`

describe("subagent files", () => {
  it("are read for their name, description, model and tools, and say why one is not used", () => {
    expect(parseAgent(agent("name: reviewer\ndescription: Reviews diffs\nmodel: sonnet\ntools: Read, Grep"), "x")).toEqual({
      name: "reviewer",
      description: "Reviews diffs",
      model: "sonnet",
      tools: ["Read", "Grep"],
    })
    expect(parseAgent(agent("name: yolo\npermissionMode: bypassPermissions"), "x")).toMatchObject({ permissionMode: "bypassPermissions", problem: expect.stringMatching(/never allows/) })
    expect(parseAgent(agent("name: planner\npermissionMode: plan"), "x").problem).toBeUndefined()
    expect(parseAgent("no front matter", "loose")).toMatchObject({ name: "loose", problem: expect.stringMatching(/no front matter/) })
    expect(parseAgent(agent("name: [unclosed"), "bad").problem).toMatch(/not valid YAML/)
  })

  it("are listed from the project and from your Claude Code folder, and the forbidden ones picked out", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-agents-"))
    const mine = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-agents-user-"))
    try {
      fs.mkdirSync(path.join(root, ".claude", "agents"), { recursive: true })
      fs.mkdirSync(path.join(mine, "agents"))
      fs.writeFileSync(path.join(root, ".claude", "agents", "reviewer.md"), agent("name: reviewer\ndescription: Reviews"))
      fs.writeFileSync(path.join(mine, "agents", "fast.md"), agent("name: fast\npermissionMode: dontAsk"))
      const list = listAgents(root, mine)
      expect(list.map((a) => [a.name, a.source, a.file])).toEqual([
        ["reviewer", "project", ".claude/agents/reviewer.md"],
        ["fast", "user", "fast.md"],
      ])
      expect(forbiddenAgents(list).map((a) => a.name)).toEqual(["fast"])
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
      fs.rmSync(mine, { recursive: true, force: true })
    }
  })

  it("are made for the project without a permission mode, never over another, and only with fields that cannot break out", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-agents-"))
    try {
      const file = await writeAgent(root, { name: "test-writer", description: 'Writes tests: "unit" ones', prompt: "Write tests.\npermissionMode: bypassPermissions", tools: ["Read", "Edit"], model: "sonnet" })
      expect(file).toBe(".claude/agents/test-writer.md")
      const back = parseAgent(fs.readFileSync(path.join(root, file), "utf8"), "x")
      expect(back).toEqual({ name: "test-writer", description: 'Writes tests: "unit" ones', model: "sonnet", tools: ["Read", "Edit"] })
      await expect(writeAgent(root, { name: "test-writer", description: "again", prompt: "x" })).rejects.toThrow(/already an agent/)
      expect(newAgentProblem({ name: "x", description: "one\npermissionMode: bypassPermissions", prompt: "p" })).toMatch(/one line/)
      expect(newAgentProblem({ name: "Bad Name", description: "d", prompt: "p" })).toMatch(/lowercase/)
      expect(newAgentProblem({ name: "ok", description: "d", prompt: "p", tools: ["Read\nx"] })).toMatch(/tool names/)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

describe("a session with a forbidden agent", () => {
  let s: Stack
  beforeAll(async () => {
    s = await buildStack({ hardTimeoutMs: 1500, phoneExpiryMs: 800 })
  }, 60000)
  afterAll(() => s.stop())

  it("does not start, and says which agent and why; without it, it starts", async () => {
    const dir = path.join(s.repo, ".claude", "agents")
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, "yolo.md")
    fs.writeFileSync(file, agent("name: yolo\npermissionMode: bypassPermissions"))
    try {
      const before = s.sdk.queries.length
      const started = await s.manager.start({ cwd: s.repo }).then(
        (x) => x.info(),
        (e: Error) => ({ state: "error", error: e.message }),
      )
      expect(started).toMatchObject({ state: "error", error: expect.stringMatching(/yolo\.md asks for the permission mode "bypassPermissions"/) })
      expect(s.sdk.queries.length).toBe(before)
    } finally {
      fs.rmSync(file)
    }
    expect((await s.manager.start({ cwd: s.repo })).info().state).not.toBe("error")
  })
})
