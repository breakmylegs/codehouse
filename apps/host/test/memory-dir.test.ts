// Owner, 8 Dec: each session's own Claude Code memory folder, worked out the way Claude Code names it, made on first use,
// and given to the policy, so a session's memory writes there go through and its writes elsewhere outside do not.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it, vi } from "vitest"
import { claudeProjectSlug, ensureMemoryDirs, MAX_SLUG, memoryDirsFor } from "../src/memory-dir.js"
import type { ToolCallResult } from "./fake-sdk.js"
import { buildStack } from "./stack.js"

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gh-memdir-")))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe("a session's memory folder", () => {
  it("is named as Claude Code names it: every character but a letter or digit made -", () => {
    expect(claudeProjectSlug("C:\\dev\\gatehouse")).toBe("C--dev-gatehouse")
    // As Claude Code named this project's own folder: dots and spaces too.
    expect(
      claudeProjectSlug(
        "C:\\Users\\peter.j.kelly\\OneDrive - Accenture\\Documents\\Claude Code\\dyel-app",
      ).toLowerCase(),
    ).toBe("c--users-peter-j-kelly-onedrive---accenture-documents-claude-code-dyel-app")
  })

  it("is under the account's Claude folder, for the folder and for its main tree when it is a git worktree", () => {
    const main = path.join(tmp, "repo")
    const wt = path.join(tmp, "repo-wt")
    fs.mkdirSync(path.join(main, ".git", "worktrees", "wt"), { recursive: true })
    fs.mkdirSync(wt, { recursive: true })
    fs.writeFileSync(
      path.join(wt, ".git"),
      `gitdir: ${path.join(main, ".git", "worktrees", "wt")}\n`,
    )
    const config = path.join(tmp, "config")
    expect(memoryDirsFor(main, config)).toEqual([
      path.join(config, "projects", claudeProjectSlug(main), "memory"),
    ])
    expect(memoryDirsFor(wt, config)).toEqual([
      path.join(config, "projects", claudeProjectSlug(wt), "memory"),
      path.join(config, "projects", claudeProjectSlug(main), "memory"),
    ])
  })

  it("is none for a folder whose name Claude Code would cut and hash", () => {
    const long = path.join(tmp, "x".repeat(MAX_SLUG))
    expect(memoryDirsFor(long, path.join(tmp, "config"))).toEqual([])
  })

  it("is made, so the first write works", () => {
    const d = path.join(tmp, "config", "projects", "C--made", "memory")
    ensureMemoryDirs([d])
    expect(fs.statSync(d).isDirectory()).toBe(true)
  })

  it("is given to the policy by the session: a memory write goes through, another project's is refused", async () => {
    const config = path.join(tmp, "session-config")
    vi.stubEnv("CLAUDE_CONFIG_DIR", config)
    const s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
    try {
      const own = path.join(config, "projects", claudeProjectSlug(s.repo), "memory")
      const other = path.join(config, "projects", "C--dev-somewhere-else", "memory")
      const results: Record<string, ToolCallResult> = {}
      s.sdk.turn = async (api) => {
        results.own = await api.callTool("Write", {
          file_path: path.join(own, "foo.md"),
          content: "remember this",
        })
        results.other = await api.callTool("Write", {
          file_path: path.join(other, "foo.md"),
          content: "x",
        })
      }
      const session = await s.manager.start({ cwd: s.repo, extreme: true })
      const done = new Promise<void>((r) =>
        session.on("message", (m) => m.type === "result" && r()),
      )
      session.prompt("remember it")
      await done
      expect(fs.statSync(own).isDirectory()).toBe(true)
      expect(results.own).toMatchObject({ executed: true })
      expect(results.other).toMatchObject({ executed: false })
      // One refusal by outside-workspace-write: the other project's, not its own.
      expect(
        s
          .records()
          .filter(
            (r) => r.session === session.id && r.verdict.ruleId === "outside-workspace-write",
          ),
      ).toHaveLength(1)
      await session.close()
    } finally {
      await s.stop()
      vi.unstubAllEnvs()
    }
  }, 90_000)
})
