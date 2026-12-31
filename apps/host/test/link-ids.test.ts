// Owner, 29 Dec: "you can't track sessions properly because you do it based on name. It should be based on a unique
// session identifier." A link's end is bound to its session's Claude Code conversation, which outlives a restart and a
// new title; folder and title are only the way to it when that conversation is not open.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { LinkService, type LinkSession } from "../src/links-service.js"
import { LinkStore } from "../src/links.js"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-link-ids-"))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const fake = (id: string, cwd: string, title: string, conversation: string) => {
  const s = { id, cwd, title, state: "idle", conversation }
  const session = {
    id,
    cwd,
    info: () => ({ title: s.title, project: path.basename(cwd), state: s.state, kind: "code", sdkSessionId: s.conversation }),
    receiveLinked: () => "now" as const,
    emit: () => undefined,
  } as unknown as LinkSession
  return { s, session }
}

describe("a link follows its session's conversation, not its name", () => {
  it("binds each end, keeps a second session with the same folder and title off it, and finds it under a new title", async () => {
    const X = path.join(dir, "codehouse")
    const Y = path.join(dir, "home")
    const mine = fake("s1", X, "Codehouse", "conv-1")
    const twin = fake("s2", X, "Codehouse", "conv-2")
    const peer = fake("p", Y, "Home Ops", "conv-h")
    let live = [mine.session, twin.session, peer.session]
    const store = new LinkStore(path.join(dir, "links"))
    const svc = new LinkService({ store, sessions: () => live, record: async () => true, redact: (t) => t, strip: (t) => t, selfLinking: () => false, log: () => undefined })
    const l = store.add({ cwd: X, title: "Codehouse", conversation: "conv-1" }, { cwd: Y, title: "Home Ops" }, "deploys", "you")
    // The session it is bound to has it; the twin with the same folder and title does not.
    expect((await svc.client("s1").list()).text).toMatch(/Linked sessions:\n- .*Open/)
    expect((await svc.client("s2").list()).text).toMatch(/^No linked sessions yet/)
    // The other end is bound to its conversation as soon as it is found, and then found under a new title too.
    await svc.client("p").list()
    expect(store.get(l.id)!.b.conversation).toBe("conv-h")
    // N20: the list says which link and which session: its id, the folder, the conversation and what it is doing.
    expect((await svc.client("s1").list()).text).toContain(`[link ${l.id}; ${Y}, conversation conv-h, idle]`)
    peer.s.title = "Home Services"
    expect((await svc.client("s1").list()).text).toMatch(/: deploys\. Open/)
    // When the bound conversation is gone, the session now at that end takes it over, by folder and title, and is bound.
    live = [twin.session, peer.session]
    expect((await svc.client("s2").list()).text).toMatch(/Linked sessions:/)
    expect(store.get(l.id)!.a.conversation).toBe("conv-2")
  })

  // R-473 (Everworld, 31 Dec): after a forced restart every session came back as a new one. What one session sent another
  // and the other had not taken in is kept on disk, and reaches the session now at that end.
  it("keeps a request not yet received across a restart, for the session that comes back at that end", async () => {
    const X = path.join(dir, "hq")
    const Y = path.join(dir, "codehouse-2")
    const linksDir = path.join(dir, "links-restart")
    const before = new LinkStore(linksDir)
    const l = before.add({ cwd: X, title: "Everworld", conversation: "conv-e1" }, { cwd: Y, title: "Codehouse", conversation: "conv-c1" }, "work", "you")
    const sent = before.post(l.id, "a", { kind: "request" }, "please look at this")
    before.markQueued([sent.seq])
    // Codehouse restarts: the store is read again from disk, and both sessions are new conversations.
    const after = new LinkStore(linksDir)
    expect(after.pendingFor(l.id, "b").map((m) => m.ref)).toEqual([sent.ref])
    const hq = fake("e2", X, "Everworld", "conv-e2")
    const ch = fake("c2", Y, "Codehouse", "conv-c2")
    const svc = new LinkService({ store: after, sessions: () => [hq.session, ch.session], record: async () => true, redact: (t) => t, strip: (t) => t, selfLinking: () => false, log: () => undefined })
    expect((await svc.client("c2").thread("Everworld")).text).toContain(`${sent.ref} from them`)
    expect(after.get(l.id)!.b.conversation).toBe("conv-c2")
  })
})
