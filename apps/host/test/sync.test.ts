// E-003 (30 Nov; ADR 0040): your rules kept in step between your computers through Neighbourhood Watch. Sealed end to
// end with a key from your passphrase (a wrong key, a changed blob or another kind opens nothing); a change that only
// tightens is applied at once, anything that could allow more waits for you; an older version served again is not
// taken; and none of it can be changed through Neighbourhood Watch.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import Fastify from "fastify"
import { stringify as stringifyYaml } from "yaml"
import { afterAll, describe, expect, it } from "vitest"
import type { Rule, UserRules } from "@gatehouse/policy"
import { VIA_HEADER } from "../src/remote-context.js"
import { registerSyncRoutes } from "../src/sync/routes.js"
import { onlyTightens, openPayload, sealPayload, syncKey } from "../src/sync/sync-core.js"
import { SyncService } from "../src/sync/service.js"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-sync-"))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const rule = (id: string, tool = "Bash"): Rule => ({ id, tools: [tool], message: id })
const PASS = "correct horse battery staple"

describe("the sealed blob and what only tightens (E-003)", () => {
  it("opens only with the same key, unchanged, as the kind it was sealed for", () => {
    const key = syncKey(PASS)
    const blob = sealPayload(key, { kind: "rules", from: "PC", changedAt: "2026-11-30T10:00:00.000Z", content: "version: 1\n" })
    expect(openPayload(syncKey(PASS), "rules", blob)).toMatchObject({ from: "PC", content: "version: 1\n" })
    expect(openPayload(syncKey("another passphrase entirely"), "rules", blob)).toBeUndefined()
    const raw = Buffer.from(blob, "base64url")
    raw.writeUInt8(raw.readUInt8(raw.length - 1) ^ 1, raw.length - 1)
    expect(openPayload(key, "rules", raw.toString("base64url"))).toBeUndefined()
    expect(openPayload(key, "prompts" as never, blob)).toBeUndefined()
  })

  it("counts only more held or refused as tightening", () => {
    const base: UserRules = { version: 1, allow: [rule("my-read")], escalate: [rule("my-ask")], deny: [rule("my-no")], packs: ["p"], disabled: ["x"] }
    expect(onlyTightens(base, { ...base, deny: [rule("my-no"), rule("my-no-2")] })).toBe(true)
    expect(onlyTightens(base, { ...base, allow: [] })).toBe(true)
    expect(onlyTightens(base, { ...base, escalate: [rule("my-ask"), rule("my-ask-2")] })).toBe(true)
    expect(onlyTightens(base, { ...base, allow: [rule("my-read"), rule("my-more")] })).toBe(false)
    expect(onlyTightens(base, { ...base, allow: [rule("my-read", "Write")] })).toBe(false)
    expect(onlyTightens(base, { ...base, escalate: [] })).toBe(false)
    expect(onlyTightens(base, { ...base, deny: [rule("my-no", "Read")] })).toBe(false)
    expect(onlyTightens(base, { ...base, packs: ["p", "q"] })).toBe(false)
    expect(onlyTightens(base, { ...base, disabled: [] })).toBe(false)
    expect(onlyTightens(base, { ...base, disabled: ["x", "y"] })).toBe(false)
  })
})

/** A computer: its own data folder, its rules as text, and a save that records how it was made. */
function computer(name: string, id: string, box: Box, rules: UserRules) {
  const data = fs.mkdtempSync(path.join(dir, `${name}-`))
  const c = {
    text: stringifyYaml(rules),
    saves: [] as Array<{ auto: boolean; computer: string; confirm: unknown }>,
    events: [] as string[],
    service: undefined as unknown as SyncService,
  }
  c.service = new SyncService({
    dataDir: data,
    name,
    cnw: { saved: () => ({ computerId: id, on: true }), sync: (op, kind, blob) => box.call(id, op, kind, blob) },
    seal: async (b) => Buffer.from(b),
    open: async (b) => Buffer.from(b),
    readRules: () => c.text,
    applyRules: async (r, confirm, from) => {
      c.saves.push({ ...from, confirm })
      c.text = stringifyYaml(r)
      return { ok: true, hash: "h", changed: [], audited: true }
    },
    audit: { record: async (e) => (c.events.push(e.event), true) },
    log: () => undefined,
  })
  return c
}

/** CNW's box as the Host sees it: the newest blob, who put it and its number. */
class Box {
  item: { blob: string; from: string; seq: number } | undefined
  async call(from: string, op: "put" | "get", _kind: string, blob?: string) {
    if (op === "get") return { status: 200, json: this.item ? { ...this.item } : { seq: 0 } }
    this.item = { blob: blob!, from, seq: (this.item?.seq ?? 0) + 1 }
    return { status: 200, json: { seq: this.item.seq } }
  }
}

describe("keeping your rules in step (E-003)", () => {
  it("applies what only tightens at once, holds what could allow more for you, and takes no older version", async () => {
    const box = new Box()
    const pc = computer("PC", "c-pc", box, { version: 1, deny: [rule("my-no")] })
    const mac = computer("Mac", "c-mac", box, { version: 1 })
    await pc.service.setPassphrase(PASS)
    await mac.service.setPassphrase(PASS)

    await pc.service.tick()
    expect(box.item?.seq).toBe(1)
    const first = box.item!
    await mac.service.tick()
    expect(mac.saves).toEqual([{ computer: "PC", auto: true, confirm: undefined }])
    expect(mac.text).toBe(pc.text)
    // What it applied is not put back, and its own put is not taken again.
    await mac.service.tick()
    expect(box.item?.seq).toBe(1)

    pc.text = stringifyYaml({ version: 1, deny: [rule("my-no")], allow: [rule("my-yes")] })
    await pc.service.tick()
    await mac.service.tick()
    expect(mac.saves).toHaveLength(1)
    expect(mac.service.status().proposal).toMatchObject({ from: "PC", kind: "rules" })
    expect(mac.events).toContain("sync_proposed")
    expect(await mac.service.accept("the phrase")).toMatchObject({ ok: true })
    expect(mac.saves[1]).toEqual({ computer: "PC", auto: false, confirm: "the phrase" })
    expect(mac.service.status().proposal).toBeUndefined()

    // CNW serving the first version again, under a new number, changes nothing.
    box.item = { ...first, seq: 9 }
    const before = mac.text
    await mac.service.tick()
    expect(mac.text).toBe(before)
    expect(mac.service.status().proposal).toBeUndefined()
  })

  it("opens nothing with another passphrase, and says so", async () => {
    const box = new Box()
    const pc = computer("PC", "c-pc", box, { version: 1, deny: [rule("my-no")] })
    const mac = computer("Mac", "c-mac", box, { version: 1 })
    await pc.service.setPassphrase(PASS)
    await mac.service.setPassphrase("a different passphrase")
    await pc.service.tick()
    await mac.service.tick()
    expect(mac.saves).toEqual([])
    expect(mac.service.status().lastError).toMatch(/passphrase/)
    await expect(mac.service.setPassphrase("short")).rejects.toThrow(/at least 12/)
  })

  it("is changed at the computer only, never through Neighbourhood Watch", async () => {
    const box = new Box()
    const mac = computer("Mac", "c-mac", box, { version: 1 })
    const app = Fastify()
    registerSyncRoutes(app, mac.service)
    const via = { [VIA_HEADER]: JSON.stringify({ user: "ana", signedIn: true }) }
    for (const [method, url, payload] of [
      ["PUT", "/api/sync", { passphrase: PASS }],
      ["DELETE", "/api/sync", undefined],
      ["POST", "/api/sync/accept", { confirm: "x" }],
      ["POST", "/api/sync/discard", {}],
      ["POST", "/api/sync/now", {}],
    ] as const)
      expect((await app.inject({ method, url, headers: via, ...(payload ? { payload } : {}) })).statusCode).toBe(403)
    expect(mac.service.status().on).toBe(false)
    expect((await app.inject({ method: "PUT", url: "/api/sync", payload: { passphrase: PASS } })).json()).toMatchObject({ on: true })
    await app.close()
  })
})
