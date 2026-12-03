// E-047: the phone keeps the last requests and sessions exactly as the Relay sent them, sealed to its own key, and
// opens them only when there is no signal; nothing it keeps is plaintext.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { generateKeyPair, sealJson } from "@gatehouse/shared/e2e"

const kept = new Map<string, unknown>()
vi.mock("../src/storage", () => ({
  storage: {
    lastView: async () => kept.get("lastView"),
    setLastView: async (v: unknown) => void kept.set("lastView", v),
  },
}))
const { loadPending, loadSessions, readLastView } = await import("../src/core")

const reply = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch
const session = { token: "t", expiresAt: 0 }

beforeEach(() => kept.clear())
afterEach(() => vi.unstubAllGlobals())

describe("E-047: the phone's last view", () => {
  it("keeps only ciphertext, and opens it with the phone's key when offline", async () => {
    const keys = await generateKeyPair(false)
    const opened = { payload: { kind: "permission", toolName: "Bash", project: "atlas", verdict: { risk: 72 }, input: { command: "rm -rf build-secret-xyz" } }, payloadHash: "h", oversize: true }
    const pending = [{ id: "r1", sealed: await sealJson(opened, keys.publicKey, "r1"), expiresAt: "2026-12-03T12:00:00Z" }]
    vi.stubGlobal("fetch", reply(pending))
    await loadPending(session, keys as never)
    const snap = { at: "2026-12-03T11:00:00Z", sessions: [{ id: "s1", project: "atlas", title: "Basket work", state: "running", waiting: 1, latest: "You: add basket-secret-abc" }] }
    vi.stubGlobal("fetch", reply({ sealed: await sealJson(snap, keys.publicKey, "sessions"), at: snap.at }))
    await loadSessions(session, keys as never)
    await vi.waitFor(() => expect((kept.get("lastView") as { sessions?: unknown })?.sessions).toBeTruthy())
    const stored = JSON.stringify(kept.get("lastView"))
    for (const plain of ["build-secret-xyz", "basket-secret-abc", "Basket work", "atlas"]) expect(stored).not.toContain(plain)
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))))
    const last = await readLastView(keys as never)
    expect(last!.items[0]!.opened!.payload).toMatchObject({ project: "atlas", toolName: "Bash" })
    expect(last!.sessions!.sessions[0]!.title).toBe("Basket work")
    expect(Date.parse(last!.at)).toBeGreaterThan(0)
  })

  it("has nothing to show when nothing was kept, and another phone's key opens nothing", async () => {
    const keys = await generateKeyPair(false)
    expect(await readLastView(keys as never)).toBeUndefined()
    const other = await generateKeyPair(false)
    const snap = { at: "x", sessions: [] }
    vi.stubGlobal("fetch", reply({ sealed: await sealJson(snap, other.publicKey, "sessions"), at: "x" }))
    await expect(loadSessions(session, keys as never)).rejects.toThrow()
    await vi.waitFor(() => expect(kept.get("lastView")).toBeTruthy())
    expect((await readLastView(keys as never))?.sessions).toBeUndefined()
  })
})
