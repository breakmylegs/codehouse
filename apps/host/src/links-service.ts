/**
 * Owner, 9 Dec (ADR 0088): linked sessions on this computer. What each link tool may do (gate, called by canUseTool
 * after the rules), the tools themselves (client), delivery to the other session, and the answers to link suggestions.
 *
 * - A session reaches only sessions it is linked to, by link name; an id, a title it is not linked to, or a mark in the
 *   text reaches nothing.
 * - A request asks you each time (rule linked-request) unless that link lets requests through; Max approval never
 *   answers it. A report needs no approval and is recorded.
 * - suggest_link always asks you (rule link-suggestion), never answered by Max approval; Don't link stops that pair
 *   being suggested again. create_link needs your consent: your own yes in this session, this turn, to the session the
 *   reply asked about, or the standing setting. Anything else is refused.
 * - A message is redacted, its session marks taken out, and delivered as an untrusted note from the named session:
 *   now if the other session is idle, at the end of its turn if it is busy, and when it opens if it is closed.
 */
import type { Verdict } from "@gatehouse/shared"
import { cleanName, endpointKey, linkNote, REPORT_STATUSES, STATE_WORDS, type Endpoint, type Link, type LinkStore, type ReportStatus, type Side } from "./links.js"

export const LINK_TOOL_PREFIX = "mcp__companion__"
export const SEND_TOOL = "mcp__companion__send_to_linked_session"
export const SUGGEST_TOOL = "mcp__companion__suggest_link"
export const CREATE_TOOL = "mcp__companion__create_link"
export const LINK_REQUEST_RULE = "linked-request"
export const LINK_SUGGEST_RULE = "link-suggestion"
export const LINK_REFUSED_RULE = "linked-refused"
export const LINK_REPORT_RULE = "linked-report"
export const LINK_AUTO_RULE = "linked-request-allowed"
export const LINK_CONSENT_RULE = "link-consent"

/** What the service needs of a session. */
export interface LinkSession {
  readonly id: string
  readonly cwd: string
  info(): { title?: string; project: string; state: string; kind?: string; sdkSessionId?: string }
  /**
   * Delivers a note: "now" if it started a turn, "held" until its turn ends. taken runs once it is in the session's
   * conversation (owner, 26 Dec: received, not only held).
   */
  receiveLinked(note: string, seqs?: number[], taken?: () => void): "now" | "held"
  /** Whether a link message is already queued in this session. */
  holdsLinked?(seq: number): boolean
  /** How many linked notes wait in this session for its turn to end. */
  readonly linkedQueued?: number
  /** Whether your own message starting this turn said yes to linking to this name, after the reply asked about it. */
  linkConsent(name: string): boolean
  useLinkConsent(): void
  emit(event: "event", e: { type: string; data: Record<string, unknown> }): boolean
  emit(event: "state", info: unknown): boolean
}

export interface LinkServiceDeps {
  store: LinkStore
  sessions: () => LinkSession[]
  record: (e: { session: string; event: string; ruleId: string; reason: string; input: Record<string, unknown>; outcome?: "allow" | "deny" | "escalate" }) => Promise<boolean>
  redact: (t: string) => string
  /** Takes every [[session:id]] mark out of text a session wrote (orchestrate.ts agentPrompt). */
  strip: (t: string) => string
  /** "Sessions may link themselves": for everything, or for this session. */
  selfLinking: (sessionId: string) => boolean
  log: (line: string) => void
}

export type LinkGateVerdict = Pick<Verdict, "outcome" | "ruleId" | "reason" | "risk">
type Gate = LinkGateVerdict

const titleOf = (s: LinkSession) => s.info().title?.trim() || s.info().project
/** A time a session reads: the date and time here. */
const stamp = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
/** How long ago, in words. */
const waited = (iso: string, now = Date.now()) => {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000))
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`
}
export const endpointOf = (s: LinkSession): Endpoint => {
  const conversation = s.info().sdkSessionId
  return { cwd: s.cwd, title: titleOf(s), ...(conversation ? { conversation } : {}) }
}
const open = (s: LinkSession) => s.info().state !== "ended" && s.info().state !== "error" && s.info().kind !== "chat"

export class LinkService {
  readonly #d: LinkServiceDeps
  constructor(d: LinkServiceDeps) {
    this.#d = d
  }

  get store(): LinkStore {
    return this.#d.store
  }

  #session(id: string): LinkSession | undefined {
    return this.#d.sessions().find((s) => s.id === id)
  }

  /** Another open session, as a session names it: by its title (or project), never by an id. */
  #openByName(self: LinkSession, name: string): LinkSession | undefined {
    const n = cleanName(name).toLowerCase()
    if (!n) return undefined
    const hits = this.#d.sessions().filter((s) => s.id !== self.id && open(s) && cleanName(titleOf(s)).toLowerCase() === n)
    return hits.length === 1 ? hits[0] : undefined
  }

  /**
   * What a link tool call needs, after the rules: undefined for the read-only tools (the rules decide them). Called by
   * canUseTool with the session's own id, never one the call names.
   */
  gate(sessionId: string, toolName: string, input: Record<string, unknown>): Gate | undefined {
    const self = this.#session(sessionId)
    const refuse = (reason: string): Gate => ({ outcome: "deny", ruleId: LINK_REFUSED_RULE, reason, risk: 0 })
    if (toolName === SEND_TOOL) {
      if (!self) return refuse("This session is not running.")
      const hit = this.#resolve(self, String(input.link ?? ""))
      if (!hit) return refuse(`This session is not linked to "${cleanName(String(input.link ?? ""))}". It can message only the sessions you linked it to, by link name (list_linked_sessions).`)
      const text = this.#d.redact(this.#d.strip(String(input.text ?? "")))
      const to = hit.side === "a" ? hit.link.nameForA : hit.link.nameForB
      if (input.kind === "report") return { outcome: "allow", ruleId: LINK_REPORT_RULE, reason: `A report to the linked session ${to}. Reports need no approval; it is in the thread and the audit log.`, risk: 0 }
      if (hit.link.autoRequests)
        return { outcome: "allow", ruleId: LINK_AUTO_RULE, reason: `A request to ${to}. You let requests on this link through without asking.`, risk: 0 }
      return {
        outcome: "escalate",
        ruleId: LINK_REQUEST_RULE,
        reason: `"${titleOf(self)}" asks its linked session "${to}" (${hit.other.cwd}) to do this, for the link "${hit.link.purpose || "no purpose given"}". The whole request: ${text.slice(0, 1500)}`,
        risk: 60,
      }
    }
    if (toolName === SUGGEST_TOOL) {
      if (!self) return refuse("This session is not running.")
      const target = this.#openByName(self, String(input.session ?? ""))
      if (!target) return refuse(`There is no one open session called "${cleanName(String(input.session ?? ""))}" to link to (list_linked_sessions lists them).`)
      if (this.#d.store.linked(endpointOf(self), endpointOf(target))) return refuse(`This session is already linked to "${titleOf(target)}".`)
      if (this.#d.store.isDeclined(endpointOf(self), endpointOf(target)))
        return refuse(`The person said not to link these two sessions. Do not suggest it again; they can clear that choice in Details.`)
      return {
        outcome: "escalate",
        ruleId: LINK_SUGGEST_RULE,
        reason: `"${titleOf(self)}" (${self.cwd}) suggests linking it to "${titleOf(target)}" (${target.cwd}), for: ${this.#d.redact(String(input.purpose ?? ""))}. Why: ${this.#d.redact(String(input.why ?? ""))}. Allow is Link, Deny is Don't link.`,
        risk: 50,
      }
    }
    if (toolName === CREATE_TOOL) {
      if (!self) return refuse("This session is not running.")
      const name = String(input.session ?? "")
      const target = this.#openByName(self, name)
      if (!target) return refuse(`There is no one open session called "${cleanName(name)}" to link to.`)
      if (this.#d.selfLinking(self.id))
        return { outcome: "allow", ruleId: LINK_CONSENT_RULE, reason: `You let sessions link themselves, so "${titleOf(self)}" may link to "${titleOf(target)}".`, risk: 0 }
      if (self.linkConsent(titleOf(target)))
        return { outcome: "allow", ruleId: LINK_CONSENT_RULE, reason: `You said yes, in your own message, to linking "${titleOf(self)}" to "${titleOf(target)}".`, risk: 0 }
      return refuse(
        `Not linked: there is no yes from the person for this link. Ask them in your reply which session and why, and create it only if their next message says yes; or use suggest_link, which asks them on a card.`,
      )
    }
    return undefined
  }

  /** The link tools for one session (the Companion's LinkClient). */
  client(sessionId: string) {
    const me = () => this.#session(sessionId)
    const not = { text: "This session is not running.", isError: true }
    return {
      list: async () => {
        const s = me()
        if (!s) return not
        const mine = this.#linksOf(s)
        const live = this.#d.sessions().filter((x) => x.id !== s.id && open(x))
        const lines = mine.map(({ link, name, other, side }) => {
          const there = this.#openAt(other)
          const up = there !== undefined
          // Owner, 26 Dec (R-222): yours it has not taken in yet, and the oldest one's wait.
          const waiting = this.#d.store.notReceived(link.id, side)
          const notYet = waiting.length ? `; ${waiting.length} of yours not yet received (${waiting.map((m) => m.ref).join(", ")}; the oldest ${waited(waiting[0]!.queuedAt ?? waiting[0]!.at)})` : ""
          // N20 (Everworld, 30 Dec): which link and which session this is, not only a name two links could share.
          const state = there ? `, ${there.info().state}` : ""
          const conv = other.conversation ? `, conversation ${other.conversation}` : ""
          return `- ${name}: ${link.purpose || "no purpose given"}. ${up ? "Open" : "Closed (messages wait for it)"}; ${this.#d.store.open(link.id)} open request(s)${notYet}${link.autoRequests ? "; requests go through without asking the person" : ""}. [link ${link.id}; ${other.cwd}${conv}${state}]`
        })
        const unlinked = live.filter((x) => !mine.some((m) => endpointKey(m.other) === endpointKey(endpointOf(x)))).map((x) => `- ${titleOf(x)} (${x.info().project})`)
        return {
          text: [
            mine.length ? "Linked sessions:" : "No linked sessions yet.",
            ...lines,
            unlinked.length ? "Other open sessions (suggest_link to propose a link):" : "",
            ...unlinked,
          ]
            .filter(Boolean)
            .join("\n"),
        }
      },
      send: async (link: string, kind: string, text: string, answers?: string, status?: string) => {
        const s = me()
        if (!s) return not
        const hit = this.#resolve(s, link)
        if (!hit) return { text: `Not linked to "${cleanName(link)}".`, isError: true }
        const clean = this.#d.redact(this.#d.strip(text))
        let msg
        try {
          msg =
            kind === "report"
              ? this.#d.store.post(hit.link.id, hit.side, { kind: "report", ref: String(answers ?? ""), status: status as ReportStatus }, clean)
              : this.#d.store.post(hit.link.id, hit.side, { kind: "request" }, clean)
        } catch (e) {
          return { text: (e as Error).message, isError: true }
        }
        await this.#d.record({
          session: s.id,
          event: kind === "report" ? "linked_report_sent" : "linked_request_sent",
          ruleId: kind === "report" ? LINK_REPORT_RULE : LINK_REQUEST_RULE,
          reason: `${kind === "report" ? `A report on ${msg.ref} (${STATE_WORDS[msg.status ?? "in_progress"]})` : `Request ${msg.ref}`} to the linked session ${hit.side === "a" ? hit.link.nameForA : hit.link.nameForB}.`,
          input: { link: hit.link.id, ref: msg.ref, kind, ...(msg.status ? { status: msg.status } : {}), text: clean },
        })
        this.#lastAhead = 0
        const where = this.deliver(hit.link, hit.side === "a" ? "b" : "a")
        const said = kind === "report" ? `Report on ${msg.ref} sent` : `Request ${msg.ref} sent`
        const toName = hit.side === "a" ? hit.link.nameForA : hit.link.nameForB
        // Owner, 26 Dec (R-222): queued is not received. Say which it is, so it is never reported as received too soon.
        const line = (n: number) => (n === 0 ? "first in line" : `with ${n} note${n === 1 ? "" : "s"} ahead of it`)
        const tail = kind === "request" ? ` When it has, it reports back on ${msg.ref}.` : ""
        return {
          text:
            where === "closed"
              ? `${said}, not yet received: ${toName} is closed, so it waits on the link and is handed over when that session opens; the person has been told. read_linked_thread shows when it is received.${tail}`
              : where === "held"
                ? `${said} and queued, not yet received: ${toName} is in the middle of a turn and takes it in when that turn ends (${line(this.#lastAhead)}). Do not report it as received until read_linked_thread says received.${tail}`
                : `${said} and received: ${toName} took it into its conversation now.${tail}`,
        }
      },
      thread: async (link: string) => {
        const s = me()
        if (!s) return not
        const hit = this.#resolve(s, link)
        if (!hit) return { text: `Not linked to "${cleanName(link)}".`, isError: true }
        const t = this.#d.store.thread(hit.link.id)
        if (!t.messages.length) return { text: "Nothing on this link yet." }
        // Owner, 26 Dec (R-222): when each was queued and received, and how long one not yet received has waited.
        const when = (r: (typeof t.requests)[number]) =>
          r.receivedAt
            ? ` Received ${stamp(r.receivedAt)}.`
            : ` Not yet received: ${r.queuedAt ? `queued since ${stamp(r.queuedAt)}` : `sent ${stamp(r.at)}`}, ${waited(r.queuedAt ?? r.at)}.`
        return {
          text: t.requests
            .map((r) => `${r.ref} from ${r.from === hit.side ? "you" : "them"}: ${STATE_WORDS[r.state]}.${when(r)} ${r.text.slice(0, 300)}${r.summary ? `\n  Latest report: ${r.summary.slice(0, 300)}` : ""}`)
            .join("\n"),
        }
      },
      // Runs only once you said Link on the card (the gate asked you).
      suggest: async (session: string, purpose: string) => {
        const s = me()
        if (!s) return not
        const target = this.#openByName(s, session)
        if (!target) return { text: `There is no one open session called "${cleanName(session)}".`, isError: true }
        const link = this.#link(s, target, purpose, "suggestion")
        return { text: `The person linked this session to "${titleOf(target)}". Address it as "${this.#nameFor(link, s)}".` }
      },
      // Runs only with your consent (the gate refused it otherwise).
      create: async (session: string, purpose: string) => {
        const s = me()
        if (!s) return not
        const target = this.#openByName(s, session)
        if (!target) return { text: `There is no one open session called "${cleanName(session)}".`, isError: true }
        const standing = this.#d.selfLinking(s.id)
        if (!standing) s.useLinkConsent()
        const link = this.#link(s, target, purpose, standing ? "standing" : "consent")
        return { text: `Linked to "${titleOf(target)}". Address it as "${this.#nameFor(link, s)}". The person has been told and can unlink it.` }
      },
    }
  }

  #nameFor(link: Link, s: LinkSession): string {
    return endpointKey(link.a) === endpointKey(endpointOf(s)) ? link.nameForA : link.nameForB
  }

  /** Makes a link, records it, and tells you at once on both sessions, with Unlink. */
  #link(s: LinkSession, target: LinkSession, purpose: string, origin: "suggestion" | "consent" | "standing" | "you"): Link {
    const link = this.#d.store.add(endpointOf(s), endpointOf(target), this.#d.redact(purpose), origin)
    void this.#d.record({
      session: s.id,
      event: "link_created",
      ruleId: origin === "suggestion" ? LINK_SUGGEST_RULE : origin === "you" ? "link-by-you" : LINK_CONSENT_RULE,
      reason: `Linked "${titleOf(s)}" and "${titleOf(target)}" (${origin === "you" ? "by you" : origin === "suggestion" ? "you said Link to the session's suggestion" : origin === "standing" ? "sessions may link themselves" : "you said yes in your own message"}), for: ${link.purpose}`,
      input: { link: link.id, a: link.a, b: link.b, purpose: link.purpose, origin },
      outcome: "allow",
    })
    for (const x of [s, target]) x.emit("event", { type: "link_created", data: { link: link.id, other: titleOf(x === s ? target : s), purpose: link.purpose, origin } })
    return link
  }

  /** A link you make on the desktop, between two open sessions. */
  linkByYou(fromId: string, toId: string, purpose: string): Link {
    const a = this.#session(fromId)
    const b = this.#session(toId)
    if (!a || !b) throw new Error("Both sessions must be open to link them.")
    if (a.id === b.id) throw new Error("A session cannot be linked to itself.")
    return this.#link(a, b, purpose, "you")
  }

  unlink(id: string, by: string): Link | undefined {
    const l = this.#d.store.remove(id)
    if (!l) return undefined
    void this.#d.record({ session: by, event: "link_removed", ruleId: "link-by-you", reason: `You unlinked "${l.a.title}" and "${l.b.title}".`, input: { link: l.id, a: l.a, b: l.b }, outcome: "allow" })
    return l
  }

  /**
   * Delivers what waits on a link for one side: to the session if it is open (now, or when its turn ends), else it
   * stays on the link and the sending session says so.
   */
  deliver(link: Link, to: Side): "now" | "held" | "closed" | "none" {
    const pending = this.#d.store.pendingFor(link.id, to)
    if (!pending.length) return "none"
    const target = to === "a" ? link.a : link.b
    const s = this.#openAt(target)
    const fromName = to === "a" ? link.nameForA : link.nameForB
    if (!s) {
      const sender = this.#openAt(to === "a" ? link.b : link.a)
      sender?.emit("event", { type: "link_waiting", data: { link: link.id, other: target.title, count: pending.length } })
      void this.#d.record({ session: sender?.id ?? "host", event: "linked_message_waiting", ruleId: LINK_REQUEST_RULE, reason: `"${target.title}" is closed, so ${pending.length} message(s) wait on the link until it opens.`, input: { link: link.id, refs: pending.map((m) => m.ref) }, outcome: "allow" })
      return "closed"
    }
    // Owner, 26 Dec (R-222): what that session already holds, or is being handed now, is not handed over again (owner,
    // 12 Dec: a report arrived twice). After a restart nothing is held, so what was queued is handed over again.
    const fresh = pending.filter((m) => !this.#inFlight.has(m.seq) && !s.holdsLinked?.(m.seq))
    if (!fresh.length) return "held"
    const seqs = fresh.map((m) => m.seq)
    const ahead = s.linkedQueued ?? 0
    const note = fresh.map((m) => linkNote(fromName, m, this.#d.strip)).join("\n\n")
    for (const q of seqs) this.#inFlight.add(q)
    let how: "now" | "held"
    try {
      how = s.receiveLinked(note, seqs, () => this.#received(link, to, seqs, s))
    } finally {
      for (const q of seqs) this.#inFlight.delete(q)
    }
    if (how === "held") this.#d.store.markQueued(seqs)
    s.emit("event", { type: "linked_message", data: { link: link.id, from: fromName, refs: fresh.map((m) => m.ref), kinds: fresh.map((m) => m.kind), held: how === "held", ahead } })
    this.#lastAhead = ahead
    // The Linked badge's unread count changed on both ends.
    this.#touch(link)
    return how
  }

  /**
   * The open session at a link's end: the one with its folder and title; else, when its title changed (owner, 27 Dec:
   * "Home ops is running now. You maybe have wrong linking": it came back as "Home Services", and every message to "Home
   * Ops" waited as if it were closed), the one code session open in that folder, if there is exactly one.
   */
  #openAt(e: Endpoint): LinkSession | undefined {
    const live = this.#d.sessions().filter(open)
    // Owner, 29 Dec: by the conversation the end is bound to, first; folder and title only when it is not open.
    if (e.conversation) {
      const bound = live.find((x) => x.info().sdkSessionId === e.conversation)
      if (bound) return bound
    }
    const exact = live.find((x) => endpointKey(endpointOf(x)) === endpointKey(e) && !this.#boundElsewhere(e, x))
    if (exact) return exact
    const folder = (p: string) => endpointKey({ cwd: p, title: "" })
    const here = live.filter((x) => folder(x.cwd) === folder(e.cwd))
    return here.length === 1 ? here[0] : undefined
  }

  /** Whether an end is bound to another conversation that is open now, so this session is not that end. */
  #boundElsewhere(e: Endpoint, s: LinkSession): boolean {
    if (!e.conversation || s.info().sdkSessionId === e.conversation) return false
    return this.#d.sessions().some((x) => open(x) && x.info().sdkSessionId === e.conversation)
  }

  /**
   * A session's links, each with its side, the name it uses and the other end: by the conversation an end is bound to,
   * then its title, then its folder (#openAt). An end found other than by its conversation is bound to this session's.
   */
  #linksOf(s: LinkSession): Array<{ link: Link; side: Side; name: string; other: Endpoint }> {
    // Its own by title first, so a name both kinds use means the one made with this session's title.
    const out: Array<{ link: Link; side: Side; name: string; other: Endpoint }> = this.#d.store
      .forEndpoint(endpointOf(s))
      .filter((x) => !this.#boundElsewhere(x.side === "a" ? x.link.a : x.link.b, s))
    for (const link of this.#d.store.list()) {
      if (out.some((x) => x.link.id === link.id)) continue
      if (this.#openAt(link.a) === s) out.push({ link, side: "a", name: link.nameForA, other: link.b })
      else if (this.#openAt(link.b) === s) out.push({ link, side: "b", name: link.nameForB, other: link.a })
    }
    const conversation = s.info().sdkSessionId
    if (conversation) for (const x of out) this.#d.store.bind(x.link.id, x.side, conversation)
    return out
  }

  /** The link a session means by a name, among its own (#linksOf). */
  #resolve(s: LinkSession, name: string): { link: Link; side: Side; other: Endpoint } | undefined {
    const n = cleanName(name).toLowerCase()
    if (!n) return undefined
    const hit = this.#linksOf(s).find((x) => x.name.trim().toLowerCase() === n)
    return hit ? { link: hit.link, side: hit.side, other: hit.other } : undefined
  }

  /** Link messages being handed to a session right now (the turn that starts delivers again; see deliver). */
  readonly #inFlight = new Set<number>()
  /** How many notes were waiting ahead of the last one queued, for the send tool's answer. */
  #lastAhead = 0

  #touch(link: Link): void {
    for (const x of this.#d.sessions()) if (endpointKey(endpointOf(x)) === endpointKey(link.a) || endpointKey(endpointOf(x)) === endpointKey(link.b)) x.emit("state", x.info())
  }

  /** Taken into the other session's conversation: received, recorded, and the sender's screen told. */
  #received(link: Link, to: Side, seqs: number[], by: LinkSession): void {
    const done = this.#d.store.markReceived(seqs)
    if (!done.length) return
    const name = titleOf(by)
    void this.#d.record({
      session: by.id,
      event: "linked_message_received",
      ruleId: LINK_REQUEST_RULE,
      reason: `"${name}" took ${done.map((m) => m.ref).join(", ")} into its conversation.`,
      input: { link: link.id, refs: done.map((m) => m.ref) },
      outcome: "allow",
    })
    const senderEnd = to === "a" ? link.b : link.a
    const sender = this.#openAt(senderEnd)
    sender?.emit("event", { type: "linked_received", data: { link: link.id, by: name, refs: done.map((m) => m.ref) } })
    this.#touch(link)
  }

  /** A session opened or changed: what waits for it on any of its links is delivered. */
  deliverFor(s: LinkSession): void {
    if (!open(s)) return
    for (const { link, side } of this.#linksOf(s)) if (this.#d.store.pendingFor(link.id, side).length) this.deliver(link, side)
  }

  /** A card answered: Don't link, from a person (not a timeout), stops that pair being suggested again. */
  onResolved(r: { sessionId: string; request: { toolName: string; input: Record<string, unknown> }; resolution: { outcome: string; channel: string } }): void {
    if (r.request.toolName !== SUGGEST_TOOL || r.resolution.outcome !== "deny" || r.resolution.channel === "timeout" || r.resolution.channel === "host") return
    const s = this.#session(r.sessionId)
    const target = s ? this.#openByName(s, String(r.request.input.session ?? "")) : undefined
    if (!s || !target) return
    this.#d.store.decline(endpointOf(s), endpointOf(target))
    void this.#d.record({ session: s.id, event: "link_declined", ruleId: LINK_SUGGEST_RULE, reason: `You said Don't link "${titleOf(s)}" and "${titleOf(target)}"; it is not suggested again until you clear that.`, input: { a: endpointOf(s), b: endpointOf(target) }, outcome: "deny" })
  }

  /** Records a change you made (the routes). */
  record(e: { session: string; event: string; ruleId: string; reason: string; input: Record<string, unknown> }): Promise<boolean> {
    return this.#d.record(e)
  }

  /**
   * The Linked badge: how many links, and the messages on them you have not seen. Cheap: read on every info(), so by
   * exact title only; the folder fallback (#openAt) would read every session's info() from inside one.
   */
  summary(sessionId: string): { links: number; unread: number } | undefined {
    const s = this.#session(sessionId)
    if (!s) return undefined
    const mine = this.#d.store.forEndpoint(endpointOf(s))
    return { links: mine.length, unread: mine.reduce((n, m) => n + this.#d.store.unread(m.link.id), 0) }
  }

  /** For the screen: a session's links, each with its unread count and thread. */
  view(sessionId: string) {
    const s = this.#session(sessionId)
    if (!s) return []
    return this.#linksOf(s).map(({ link, name, other, side }) => ({
      id: link.id,
      name,
      other,
      side,
      purpose: link.purpose,
      autoRequests: link.autoRequests === true,
      origin: link.origin,
      unread: this.#d.store.unread(link.id),
      open: this.#d.store.open(link.id),
      thread: this.#d.store.thread(link.id),
    }))
  }
}

export const REPORT_WORDS = REPORT_STATUSES
