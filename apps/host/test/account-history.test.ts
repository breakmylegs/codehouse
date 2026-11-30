// Past sessions of every account: a session on an added account shows its conversation again after a restart, because each added account's own Claude Code folder is read in a worker of its own.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it, vi } from "vitest"
import { AccountReader, everyAccount, type OtherAccount } from "../src/account-history.js"
import type { SessionSdk } from "../src/history.js"

const msg = (text: string) => ({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null })
const listed = (sessionId: string, lastModified: number) => ({ sessionId, summary: sessionId, lastModified })

function main(over: Partial<SessionSdk> = {}): SessionSdk {
  return {
    listSessions: async () => [listed("m1", 10)],
    getSessionMessages: async (id) => (id === "m1" ? [msg("main")] : []),
    renameSession: async (id) => {
      if (id !== "m1") throw new Error("no such session")
    },
    ...over,
  }
}
const other: OtherAccount = { id: "acct1", env: { CLAUDE_CONFIG_DIR: "/x" } }

describe("past sessions of every account", () => {
  it("reads a session's messages from the added account that has it, the main account first", async () => {
    const call = vi.fn(async (_a: OtherAccount, op: string, args: unknown[]) =>
      op === "getSessionMessages" && args[0] === "a1" ? [msg("added")] : [],
    )
    const sdk = everyAccount(main(), () => [other], { call } as never)
    expect(await sdk.getSessionMessages("a1", { dir: "/p" })).toEqual([msg("added")])
    expect(call).toHaveBeenCalledWith(other, "getSessionMessages", ["a1", { dir: "/p" }])
    call.mockClear()
    expect(await sdk.getSessionMessages("m1")).toEqual([msg("main")])
    expect(call).not.toHaveBeenCalled()
  })

  it("lists one account's sessions: the main one's, or the added one named, never another's", async () => {
    const call = vi.fn(async () => [listed("a1", 30)])
    const sdk = everyAccount(main(), () => [other], { call } as never)
    expect((await sdk.listSessions({ limit: 5 })).map((s) => s.sessionId)).toEqual(["m1"])
    expect(call).not.toHaveBeenCalled()
    expect((await sdk.listSessions({ limit: 5, account: "acct1" })).map((s) => s.sessionId)).toEqual(["a1"])
    expect(call).toHaveBeenCalledWith(other, "listSessions", [{ limit: 5 }])
    expect(await sdk.listSessions({ account: "gone" })).toEqual([])
  })

  it("keeps the main account's answer when an added one cannot be read, and says so in the log", async () => {
    const log = vi.fn()
    const sdk = everyAccount(main(), () => [other], { call: async () => Promise.reject(new Error("worker gone")) } as never, log)
    expect(await sdk.getSessionMessages("zz")).toEqual([])
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/could not be read \(worker gone\)/))
    // Before the accounts exist (asked during start-up), only the main account is read.
    const early = everyAccount(main(), () => {
      throw new ReferenceError("accounts is not ready")
    }, { call: vi.fn() } as never)
    expect(await early.getSessionMessages("m1")).toEqual([msg("main")])
  })

  it("renames a session in the account that has it", async () => {
    const call = vi.fn(async () => undefined)
    const sdk = everyAccount(main(), () => [other], { call } as never)
    await sdk.renameSession("a1", "Mine")
    expect(call).toHaveBeenCalledWith(other, "renameSession", ["a1", "Mine", undefined])
  })
})

describe("the added account's reader", () => {
  const reader = new AccountReader({ idleMs: 5_000 })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codehouse-acct-"))
  afterAll(() => {
    reader.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it("reads that account's folder in a worker, leaving the Host's own environment alone", async () => {
    const cwd = path.join(dir, "proj")
    fs.mkdirSync(cwd)
    const id = "3f2c6a52-1d1e-4c39-9a57-6b0d7c3e8f10"
    const projects = path.join(dir, "claude", "projects", fs.realpathSync(cwd).replace(/[^a-zA-Z0-9]/g, "-"))
    fs.mkdirSync(projects, { recursive: true })
    const line = (n: number, type: "user" | "assistant", content: unknown, parentUuid: string | null) =>
      JSON.stringify({
        type,
        uuid: `00000000-0000-4000-8000-00000000000${n}`,
        parentUuid,
        sessionId: id,
        cwd: fs.realpathSync(cwd),
        timestamp: new Date(Date.UTC(2026, 10, 30, 9, n)).toISOString(),
        isSidechain: false,
        userType: "external",
        version: "2.1.0",
        message: type === "user" ? { role: "user", content } : { role: "assistant", id: `msg_${n}`, type: "message", model: "m", content, stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } },
      })
    fs.writeFileSync(
      path.join(projects, `${id}.jsonl`),
      [line(1, "user", "Fix the cart", null), line(2, "assistant", [{ type: "text", text: "Fixed." }], "00000000-0000-4000-8000-000000000001")].join("\n") + "\n",
    )
    const before = process.env.CLAUDE_CONFIG_DIR
    const account = { id: "acct1", env: { PATH: process.env.PATH, CLAUDE_CONFIG_DIR: path.join(dir, "claude") } }
    const got = await reader.call(account, "getSessionMessages", [id, { dir: cwd }])
    expect(got.map((m) => m.type)).toEqual(["user", "assistant"])
    const list = await reader.call(account, "listSessions", [{ dir: cwd }])
    expect(list.map((s) => s.sessionId)).toEqual([id])
    expect(process.env.CLAUDE_CONFIG_DIR).toBe(before)
  }, 60_000)
})
