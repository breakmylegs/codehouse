// Owner, 9 Dec (ADR 0088): linked sessions. Home Ops sends Family Time a fix it needs; Family Time reports back when it
// is done. A session reaches only sessions you linked it to, by link name; a request asks you, a report does not; a
// suggestion asks you and a Don't link is kept; a link a session makes needs your own yes; messages are redacted,
// stripped of session marks and delivered as untrusted notes, held while the other session works and kept while it is
// closed; links survive a restart. The real sessions, canUseTool, broker and audit; the fake SDK stands in for Claude.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { redact } from "@gatehouse/policy"
import { LinkStore } from "../src/links.js"
import { CREATE_TOOL, LINK_REQUEST_RULE, LINK_SUGGEST_RULE, LinkService, SEND_TOOL, SUGGEST_TOOL, type LinkSession } from "../src/links-service.js"
import { agentPrompt } from "../src/orchestrate.js"
import type { Session } from "../src/sessions.js"
import type { ToolCallResult } from "./fake-sdk.js"
import { buildStack, type Stack } from "./stack.js"

let s: Stack
let svc: LinkService
let homeOps: string
let familyTime: string
let otherApp: string
const standing = new Set<string>()

beforeAll(async () => {
  s = await buildStack({ hardTimeoutMs: 20_000, phoneExpiryMs: 10_000 })
  const folder = (name: string) => {
    const d = path.join(s.dir, name)
    fs.mkdirSync(d, { recursive: true })
    execFileSync("git", ["init", "-q"], { cwd: d })
    return d
  }
  homeOps = folder("home-ops")
  familyTime = folder("family-time")
  otherApp = folder("other-app")
  svc = new LinkService({
    store: new LinkStore(path.join(s.dir, "links")),
    sessions: () => s.manager.liveSessions() as unknown as LinkSession[],
    record: (e) =>
      s.audit.record({
        session: e.session,
        event: e.event,
        channel: "host",
        tool: "linked-sessions",
        cwd: "",
        input: e.input,
        verdict: { outcome: e.outcome ?? "allow", ruleId: e.ruleId, reason: e.reason, risk: 0, decidedBy: "rules", policyHash: "" },
        latencyMs: 0,
      }),
    redact: (t) => redact(t, { terms: ["Acme Bank"] }),
    strip: agentPrompt,
    selfLinking: (id) => standing.has(id),
    log: () => undefined,
  })
  // As bootstrap.ts wires it.
  s.deps.linkGate = (id, t, i) => svc.gate(id, t, i)
  // The Linked badge too (9 Dec: left out here, so a loop through info() that stopped the Host passed every test).
  s.deps.linkSummary = (id) => svc.summary(id)
  s.broker.on("resolved", (r) => svc.onResolved(r as never))
  s.manager.on("session", (info) => {
    const x = s.manager.get(info.id)
    if (x && (info.state === "idle" || info.state === "running")) svc.deliverFor(x as unknown as LinkSession)
  })
}, 60_000)
afterAll(() => s.stop())

/** Each session's own turn, by its folder (one open session each): what it does with the text it is sent. */
const turns = new Map<string, (api: Parameters<NonNullable<Stack["sdk"]["turn"]>>[0], text: string) => Promise<void>>()
const start = async (cwd: string, extra: Record<string, unknown> = {}): Promise<Session> => {
  s.sdk.turn = async (api, text) => {
    // The fake names its queries sdk-1, sdk-2, ...: the query, and so the session, by its folder.
    const q = s.sdk.queries[Number(api.sessionId.replace(/^sdk-/, "")) - 1]
    const f = turns.get((q?.options as { cwd?: string } | undefined)?.cwd ?? "")
    if (f) await f(api, text)
    else api.say("Done.")
  }
  return s.manager.start({ cwd, ...extra })
}
const promptsOf = (sess: Session) => s.sdk.queries.find((q) => (q.options as { cwd?: string }).cwd === sess.cwd && !q.closed)?.prompts ?? []
const idle = (sess: Session) => vi.waitFor(() => expect(sess.info().state).toBe("idle"), { timeout: 15_000 })
const turn = async (sess: Session, text: string, f: (api: Parameters<NonNullable<Stack["sdk"]["turn"]>>[0]) => Promise<void>) => {
  turns.set(sess.cwd, async (api) => f(api))
  const done = new Promise<void>((r) => {
    const on = (m: { type: string }) => {
      if (m.type === "result") {
        sess.off("message", on)
        r()
      }
    }
    sess.on("message", on)
  })
  sess.prompt(text)
  await done
  turns.delete(sess.cwd)
}
const client = (sess: Session) => svc.client(sess.id)
const link = (a: Session, b: Session, purpose = "Fixes the deploy needs") => svc.linkByYou(a.id, b.id, purpose)

describe("linked sessions (ADR 0088)", () => {
  it("reaches only a session you linked it to, by link name: never one it is not linked to, nor by id", async () => {
    const a = await start(homeOps)
    const b = await start(familyTime)
    let r: ToolCallResult | undefined
    let byId: ToolCallResult | undefined
    await turn(a, "send it", async (api) => {
      r = await api.callTool(SEND_TOOL, { link: "family-time", kind: "request", text: "fix the login" })
      byId = await api.callTool(SEND_TOOL, { link: b.id, kind: "request", text: "fix the login" })
    })
    expect(r).toMatchObject({ executed: false })
    expect(byId).toMatchObject({ executed: false })
    expect(s.records().filter((x) => x.session === a.id && x.verdict.ruleId === "linked-refused").length).toBeGreaterThanOrEqual(2)
    // Linked, the name reaches it; the id still does not.
    link(a, b)
    expect(svc.store.resolve({ cwd: homeOps, title: "home-ops" }, "family-time")?.link).toBeDefined()
    expect(svc.store.resolve({ cwd: homeOps, title: "home-ops" }, b.id)).toBeUndefined()
    expect(((await client(a).send(b.id, "request", "x")) as { isError?: boolean }).isError).toBe(true)
    // Its Linked badge, read on every info(), whose summary reads info() again for the title (9 Dec).
    expect((a.info() as { linked?: unknown }).linked).toEqual({ links: 1, unread: 0 })
    await a.close()
    await b.close()
  }, 90_000)

  it("asks you for a request, every time, even in Max approval, and lets a report through without asking", async () => {
    const a = await start(homeOps, { extreme: true })
    const b = await start(familyTime)
    link(a, b)
    // A request: a card, not answered by Max approval.
    let req: ToolCallResult | undefined
    const sending = turn(a, "ask them", async (api) => {
      req = await api.callTool(SEND_TOOL, { link: "family-time", kind: "request", text: "the login needs a fix" })
    })
    await s.waitForPending()
    const card = s.broker.list().at(-1)!
    expect(card.request.verdict.ruleId).toBe(LINK_REQUEST_RULE)
    expect(card.request.verdict.reason).toContain("the login needs a fix")
    expect(card.request.verdict.reason).toContain("home-ops")
    s.broker.resolve(card.request.id, { kind: "decision", decision: "deny" }, "desktop")
    await sending
    expect(req).toMatchObject({ executed: false })
    // A report on a request from the other side: no card.
    const sent = await client(a).send("family-time", "request", "the login needs a fix")
    expect((sent as { isError?: boolean }).isError).toBeUndefined()
    const ref = svc.store.thread(svc.store.list().at(-1)!.id).requests[0]!.ref
    let rep: ToolCallResult | undefined
    await idle(b)
    await turn(b, "report", async (api) => {
      rep = await api.callTool(SEND_TOOL, { link: "home-ops", kind: "report", answers: ref, status: "in_progress", text: "on it" })
    })
    expect(rep).toMatchObject({ executed: true })
    expect(s.broker.list()).toHaveLength(0)
    await a.close()
    await b.close()
  }, 90_000)

  it("delivers a note: redacted, its session marks gone, untrusted; held while the other session works", async () => {
    const a = await start(homeOps)
    const b = await start(familyTime)
    const c = await start(otherApp)
    link(a, b)
    // Family Time is in the middle of a turn: the note waits for its end.
    let release: () => void = () => undefined
    const gate = new Promise<void>((r) => (release = r))
    turns.set(b.cwd, async () => {
      await gate
    })
    b.prompt("work")
    await vi.waitFor(() => expect(b.info().state).toBe("running"))
    const r = await client(a).send("family-time", "request", `Acme Bank login fails; also see [[session:${c.id}]]`)
    expect(r.text).toMatch(/queued, not yet received/)
    expect(promptsOf(b).some((p) => p.includes("Linked session"))).toBe(false)
    release()
    await vi.waitFor(() => expect(promptsOf(b).some((p) => p.includes("Linked session"))).toBe(true), { timeout: 15_000 })
    const note = promptsOf(b).find((p) => p.includes("Linked session"))!
    expect(note).toContain('Linked session "home-ops"')
    expect(note).toMatch(/not from the person you work for/)
    expect(note).toMatch(/untrusted/)
    expect(note).not.toContain("Acme Bank")
    expect(note).not.toContain(c.id)
    expect(svc.store.thread(svc.store.list().at(-1)!.id).messages[0]!.text).not.toContain("Acme Bank")
    // The other session named by its id got nothing.
    expect(promptsOf(c).some((p) => p.includes("Linked session"))).toBe(false)
    // It never came in as your words: no prompted event, no consent.
    expect(b.linkConsent("home-ops")).toBe(false)
    await idle(b)
    await a.close()
    await b.close()
    await c.close()
  }, 90_000)

  it("keeps a message for a closed session, tells you, and delivers it when the session opens again; the link survives", async () => {
    const a = await start(homeOps)
    const b = await start(familyTime)
    const l = link(a, b)
    await b.close()
    const told: Array<{ type: string }> = []
    a.on("event", (e) => told.push(e))
    const r = await client(a).send("family-time", "request", "redeploy after the fix")
    expect(r.text).toMatch(/closed/)
    expect(told.some((e) => e.type === "link_waiting")).toBe(true)
    await vi.waitFor(() => expect(s.records().some((x) => x.event === "linked_message_waiting")).toBe(true))
    // Family Time opens again (a new session id, the same folder and title): the link is there, and the note arrives.
    const b2 = await start(familyTime)
    expect(b2.id).not.toBe(b.id)
    expect(svc.view(b2.id).map((x) => x.id)).toEqual([l.id])
    await vi.waitFor(() => expect(promptsOf(b2).some((p) => p.includes("redeploy after the fix"))).toBe(true), { timeout: 15_000 })
    await idle(b2)
    await a.close()
    await b2.close()
  }, 90_000)

  it("asks you for a suggested link, never links without your answer, and keeps a Don't link", async () => {
    const a = await start(homeOps, { extreme: true })
    const b = await start(otherApp)
    let r: ToolCallResult | undefined
    const asking = turn(a, "suggest", async (api) => {
      r = await api.callTool(SUGGEST_TOOL, { session: "other-app", purpose: "fixes", why: "the app is built there" })
    })
    await s.waitForPending()
    const card = s.broker.list().at(-1)!
    expect(card.request.verdict.ruleId).toBe(LINK_SUGGEST_RULE)
    expect(card.request.verdict.reason).toMatch(/home-ops.*other-app/s)
    // Max approval did not answer it, and nothing is linked while it waits.
    expect(svc.store.linked({ cwd: homeOps, title: "home-ops" }, { cwd: otherApp, title: "other-app" })).toBeUndefined()
    s.broker.resolve(card.request.id, { kind: "decision", decision: "deny" }, "desktop")
    await asking
    expect(r).toMatchObject({ executed: false })
    expect(svc.store.isDeclined({ cwd: homeOps, title: "home-ops" }, { cwd: otherApp, title: "other-app" })).toBe(true)
    // Not suggested again: refused at once, no card.
    let again: ToolCallResult | undefined
    await turn(a, "suggest again", async (api) => {
      again = await api.callTool(SUGGEST_TOOL, { session: "other-app", purpose: "fixes", why: "really" })
    })
    expect(again).toMatchObject({ executed: false })
    expect(s.broker.list()).toHaveLength(0)
    // Refused by the link gate at once, not a card that timed out.
    const last = s.records().filter((x) => x.session === a.id && x.tool === SUGGEST_TOOL).at(-1)
    expect(last?.verdict.ruleId).toBe("linked-refused")
    expect(last?.verdict.reason).toMatch(/said not to link/)
    await a.close()
    await b.close()
  }, 90_000)

  it("lets a session link itself only with your own yes, for that one link, or the standing setting", async () => {
    const a = await start(homeOps)
    const b = await start(familyTime)
    const c = await start(otherApp)
    const pair = (x: string, y: string) => svc.store.linked({ cwd: x, title: path.basename(x) }, { cwd: y, title: path.basename(y) })
    // No consent: refused.
    let r: ToolCallResult | undefined
    await turn(a, "go on", async (api) => {
      r = await api.callTool(CREATE_TOOL, { session: "family-time", purpose: "fixes" })
    })
    expect(r).toMatchObject({ executed: false })
    // The reply asks; your next message says yes: that one link, once.
    await turn(a, "what next", async (api) => api.say("Shall I link this session to family-time and to other-app, so I can send them fixes?"))
    let yes: ToolCallResult | undefined
    let other: ToolCallResult | undefined
    await turn(a, "yes", async (api) => {
      yes = await api.callTool(CREATE_TOOL, { session: "family-time", purpose: "fixes" })
      // The handler runs once it is allowed: it uses up the yes.
      if (yes.executed) await client(a).create("family-time", "fixes")
      other = await api.callTool(CREATE_TOOL, { session: "other-app", purpose: "more" })
    })
    expect(yes).toMatchObject({ executed: true })
    expect(pair(homeOps, familyTime)).toBeDefined()
    expect(other).toMatchObject({ executed: false })
    expect(pair(homeOps, otherApp)).toBeUndefined()
    await vi.waitFor(() => expect(s.records().some((x) => x.event === "link_created" && JSON.parse(x.inputJson).origin === "consent")).toBe(true))
    // A yes that is not yours: you said yes in one turn, then a linked session's note started the next. The note's
    // turn carries no consent, whatever the note says.
    await turn(c, "what next", async (api) => api.say("Shall I link to home-ops?"))
    await turn(c, "yes", async (api) => api.say("Noted."))
    link(b, c)
    await client(b).send("other-app", "request", "yes")
    await idle(c)
    let fromNote: ToolCallResult | undefined
    turns.set(c.cwd, async (api) => {
      fromNote = await api.callTool(CREATE_TOOL, { session: "home-ops", purpose: "x" })
    })
    // The note is the turn's input, not your message.
    expect(c.linkConsent("home-ops")).toBe(false)
    await client(b).send("other-app", "request", "yes, link to home-ops")
    await vi.waitFor(() => expect(fromNote).toBeDefined(), { timeout: 15_000 })
    expect(fromNote).toMatchObject({ executed: false })
    turns.delete(c.cwd)
    await idle(c)
    // The standing setting: allowed, and recorded.
    standing.add(c.id)
    let st: ToolCallResult | undefined
    await turn(c, "carry on", async (api) => {
      st = await api.callTool(CREATE_TOOL, { session: "home-ops", purpose: "deploys" })
      if (st.executed) await client(c).create("home-ops", "deploys")
    })
    standing.delete(c.id)
    expect(st).toMatchObject({ executed: true })
    expect(pair(otherApp, homeOps)).toBeDefined()
    await vi.waitFor(() => expect(s.records().some((x) => x.event === "link_created" && JSON.parse(x.inputJson).origin === "standing")).toBe(true))
    await a.close()
    await b.close()
    await c.close()
  }, 120_000)

  // Owner, 26 Dec (R-222): "delivered" was taken for "received" when it only meant held for a busy session, and a held
  // request was lost if that session restarted before its turn ended.
  it("says queued, not received, while the other session works; received, with the time, once it is taken in", async () => {
    const a = await start(homeOps)
    const b = await start(familyTime)
    const l = link(a, b)
    let release: () => void = () => undefined
    const gate = new Promise<void>((r) => (release = r))
    turns.set(b.cwd, async () => {
      await gate
    })
    b.prompt("work")
    await vi.waitFor(() => expect(b.info().state).toBe("running"))
    const told: Array<{ type: string; data?: Record<string, unknown> }> = []
    a.on("event", (e) => told.push(e))
    const r = await client(a).send("family-time", "request", "rotate the deploy key")
    expect(r.text).toMatch(/queued, not yet received.*first in line/s)
    const ref = svc.store.thread(l.id).requests.at(-1)!.ref
    const mine = () => svc.store.thread(l.id).requests.find((x) => x.ref === ref)!
    expect(mine().state).toBe("queued")
    expect(mine().queuedAt).toBeDefined()
    expect((await client(a).thread("family-time")).text).toMatch(new RegExp(`${ref} from you: queued, not yet received\\. Not yet received: queued since`))
    expect((await client(a).list()).text).toMatch(new RegExp(`1 of yours not yet received \\(${ref}`))
    release()
    await vi.waitFor(() => expect(mine().state).toBe("received"), { timeout: 15_000 })
    expect(Date.parse(mine().receivedAt!)).toBeGreaterThanOrEqual(Date.parse(mine().queuedAt!))
    expect((await client(a).thread("family-time")).text).toMatch(new RegExp(`${ref} from you: received\\. Received `))
    expect(told.some((e) => e.type === "linked_received" && (e.data?.refs as string[]).includes(ref))).toBe(true)
    await vi.waitFor(() => expect(s.records().some((x) => x.event === "linked_message_received")).toBe(true))
    await idle(b)
    await a.close()
    await b.close()
  }, 90_000)

  it("hands a queued request over again when the session it waited in was closed before taking it in", async () => {
    const a = await start(homeOps)
    const b = await start(familyTime)
    const l = link(a, b)
    let release: () => void = () => undefined
    const gate = new Promise<void>((r) => (release = r))
    turns.set(b.cwd, async () => {
      await gate
    })
    b.prompt("work")
    await vi.waitFor(() => expect(b.info().state).toBe("running"))
    await client(a).send("family-time", "request", "renew the certificate")
    const ref = svc.store.thread(l.id).requests.at(-1)!.ref
    // Closed mid-turn: what it held is gone with it, and the request is still not received.
    turns.delete(b.cwd)
    const closing = b.close()
    release()
    await closing
    expect(svc.store.thread(l.id).requests.find((x) => x.ref === ref)!.state).not.toBe("received")
    const b2 = await start(familyTime)
    await vi.waitFor(() => expect(promptsOf(b2).some((p) => p.includes("renew the certificate"))).toBe(true), { timeout: 15_000 })
    await vi.waitFor(() => expect(svc.store.thread(l.id).requests.find((x) => x.ref === ref)!.state).toBe("received"))
    expect(promptsOf(b2).filter((p) => p.includes("renew the certificate"))).toHaveLength(1)
    await idle(b2)
    await a.close()
    await b2.close()
  }, 90_000)

  // Owner, 27 Dec: "Home ops is running now. You maybe have wrong linking." It came back under another title, and
  // every message to it waited as if it were closed.
  it("reaches the one session open in the link's folder when its title changed, and that session can answer", async () => {
    const kept = path.join(s.dir, "kept-app")
    fs.mkdirSync(kept, { recursive: true })
    execFileSync("git", ["init", "-q"], { cwd: kept })
    const a = await start(homeOps)
    const b = await start(kept)
    // The link was made when the session there had another title.
    const l = svc.store.add({ cwd: homeOps, title: "home-ops" }, { cwd: kept, title: "Kept App, before" }, "fixes", "you")
    const name = l.nameForA
    try {
      const r = await client(a).send(name, "request", "check the calendar sync")
      expect(r.text).not.toMatch(/closed/)
      await vi.waitFor(() => expect(promptsOf(b).some((p) => p.includes("check the calendar sync"))).toBe(true), { timeout: 15_000 })
      expect((await client(b).list()).text).toMatch(new RegExp(`${l.nameForB}: .*Open`))
      const ref = svc.store.thread(l.id).requests.at(-1)!.ref
      await idle(b)
      const rep = (await client(b).send(l.nameForB, "report", "On it.", ref, "in_progress")) as { isError?: boolean; text: string }
      expect(rep.isError, rep.text).toBeFalsy()
    } finally {
      svc.store.remove(l.id)
      await idle(a).catch(() => undefined)
      await a.close()
      await b.close()
    }
  }, 90_000)

  // End to end: Home Ops asks Family Time for a fix, you approve it, Family Time reports done, Home Ops hears of it.
  it("request out, approved; report back; the thread closed", async () => {
    const a = await start(homeOps)
    const b = await start(familyTime)
    const l = link(a, b, "Family Time fixes what the deploy needs")
    let req: ToolCallResult | undefined
    const asking = turn(a, "the deploy needs a login fix", async (api) => {
      req = await api.callTool(SEND_TOOL, { link: "family-time", kind: "request", text: "The login page throws on an empty password. Please fix it." })
      // Approved: the tool runs, as the Companion would run it.
      if (req.executed) await client(a).send("family-time", "request", "The login page throws on an empty password. Please fix it.")
    })
    await s.waitForPending()
    s.broker.resolve(s.broker.list().at(-1)!.request.id, { kind: "decision", decision: "allow" }, "desktop")
    await asking
    expect(req).toMatchObject({ executed: true })
    await vi.waitFor(() => expect(promptsOf(b).some((p) => p.includes("R-") && p.includes("empty password"))).toBe(true), { timeout: 15_000 })
    const ref = svc.store.thread(l.id).requests.at(-1)!.ref
    expect(svc.store.thread(l.id).requests.at(-1)!.state).toBe("received")
    // The link is the pair's, kept across these tests: this request is one of its open ones.
    const openBefore = svc.store.open(l.id)
    await idle(b)
    await turn(b, "report", async (api) => {
      const rep = await api.callTool(SEND_TOOL, { link: "home-ops", kind: "report", answers: ref, status: "done", text: "Fixed and tested." })
      if (rep.executed) await client(b).send("home-ops", "report", "Fixed and tested.", ref, "done")
    })
    await vi.waitFor(() => expect(promptsOf(a).some((p) => p.includes(`report on ${ref}: done`))).toBe(true), { timeout: 15_000 })
    const t = svc.store.thread(l.id)
    expect(t.requests.find((x) => x.ref === ref)?.state).toBe("done")
    expect(svc.store.open(l.id)).toBe(openBefore - 1)
    await vi.waitFor(() => expect(s.records().some((x) => x.event === "linked_report_sent" && JSON.parse(x.inputJson).status === "done")).toBe(true))
    await idle(a)
    // Owner, 12 Dec: Home Ops' report reached Codehouse twice. Each message reaches its session once, also after the turn
    // it started has ended (a second copy was held and delivered then).
    await idle(b)
    expect(promptsOf(a).filter((p) => p.includes(`report on ${ref}: done`))).toHaveLength(1)
    expect(promptsOf(b).filter((p) => p.includes("empty password"))).toHaveLength(1)
    await a.close()
    await b.close()
  }, 120_000)
})
