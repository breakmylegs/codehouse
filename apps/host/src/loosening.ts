/**
 * D-024, a second confirmation for loosening (Frontier build, Wave 4, the safe variant). A change to the rules that
 * removes a deny rule, switches off or removes an ask rule, or raises a level (adds allow rules, as a pack does) needs a
 * phrase typed on the desktop, and then waits ten minutes before it applies, so a change made in a hurry, or by someone
 * at your desk for a moment, can be seen and cancelled. Your phone and push channels are told, for information only:
 * they cannot confirm or cancel it. A change that only tightens applies at once. The waiting change is kept in the data
 * folder, so it still applies (or can be cancelled) after a restart; it is recorded when scheduled, applied and cancelled.
 */
import fs from "node:fs"
import path from "node:path"
import type { Policy } from "@gatehouse/policy"
import { writeFileAtomic } from "@gatehouse/shared/node"
import type { HostAudit } from "./hostaudit.js"

export const LOOSEN_PHRASE = "loosen"
export const COOLING_OFF_MS = 10 * 60_000

/** What a candidate loosens against the rules in force, in words, by rule id. */
export function looseningOf(before: Policy | undefined, after: Policy): string[] {
  if (!before) return []
  const ids = (l: Array<{ id: string }>) => new Set(l.map((r) => r.id))
  const out: string[] = []
  const afterDeny = ids(after.rules.deny)
  const afterAsk = ids(after.rules.escalate)
  const beforeAllow = ids(before.rules.allow)
  for (const r of before.rules.deny) if (!afterDeny.has(r.id)) out.push(`the deny rule ${r.id} is removed or switched off`)
  for (const r of before.rules.escalate) if (!afterAsk.has(r.id)) out.push(`the ask rule ${r.id} is removed or switched off`)
  for (const r of after.rules.allow) if (!beforeAllow.has(r.id)) out.push(`the allow rule ${r.id} is added`)
  return out
}

export interface PendingLoosening {
  v: 1
  /** The file the change writes, and what it writes. */
  file: string
  text: string
  changes: string[]
  scheduledAt: string
  applyAt: string
}

export class LooseningService {
  readonly #file: string
  readonly #audit: Pick<HostAudit, "record">
  readonly #reload: () => void
  readonly #notify: (text: string) => void
  readonly #log: (line: string) => void
  readonly #now: () => number
  #timer: NodeJS.Timeout | undefined

  constructor(o: { dataDir: string; audit: Pick<HostAudit, "record">; reload: () => void; notify: (text: string) => void; log: (line: string) => void; now?: () => number }) {
    this.#file = path.join(o.dataDir, "policy-pending.json")
    this.#audit = o.audit
    this.#reload = o.reload
    this.#notify = o.notify
    this.#log = o.log
    this.#now = o.now ?? Date.now
  }

  pending(): PendingLoosening | undefined {
    try {
      const p = JSON.parse(fs.readFileSync(this.#file, "utf8")) as PendingLoosening
      return p.v === 1 && typeof p.file === "string" && typeof p.text === "string" ? p : undefined
    } catch {
      return undefined
    }
  }

  async #record(event: string, reason: string, input: Record<string, unknown>, decidedBy: "human-desktop" | "rules"): Promise<boolean> {
    return this.#audit.record({
      session: "desktop",
      event,
      channel: "desktop",
      tool: "policy",
      input,
      verdict: { outcome: "allow", ruleId: "policy-loosening", reason, risk: 0, decidedBy, policyHash: "n/a" },
      latencyMs: 0,
    })
  }

  /** Schedules a confirmed loosening. Refused while another is waiting. */
  async schedule(file: string, text: string, changes: string[]): Promise<PendingLoosening> {
    if (this.pending()) throw new Error("Another loosening is already waiting. Cancel it first, or wait for it to apply.")
    const now = this.#now()
    const p: PendingLoosening = { v: 1, file, text, changes, scheduledAt: new Date(now).toISOString(), applyAt: new Date(now + COOLING_OFF_MS).toISOString() }
    if (!(await this.#record("policy_loosening_scheduled", `You confirmed a loosening of the rules; it applies in ten minutes unless cancelled: ${changes.join("; ")}.`, { changes, applyAt: p.applyAt }, "human-desktop")))
      throw new Error("It could not be recorded, so nothing was scheduled.")
    fs.mkdirSync(path.dirname(this.#file), { recursive: true })
    await writeFileAtomic(this.#file, JSON.stringify(p, null, 1))
    this.#notify(`The rules are being loosened on your computer (${changes.slice(0, 3).join("; ")}). It applies at ${new Date(now + COOLING_OFF_MS).toLocaleTimeString("en-GB")} unless cancelled on the desktop.`)
    this.#arm()
    return p
  }

  async cancel(): Promise<boolean> {
    const p = this.pending()
    if (!p) return false
    fs.rmSync(this.#file, { force: true })
    clearTimeout(this.#timer)
    await this.#record("policy_loosening_cancelled", "You cancelled a waiting loosening of the rules.", { changes: p.changes }, "human-desktop")
    return true
  }

  /** Applies the waiting change when its time has come. */
  async tick(): Promise<boolean> {
    const p = this.pending()
    if (!p || Date.parse(p.applyAt) > this.#now()) return false
    await writeFileAtomic(p.file, p.text)
    fs.rmSync(this.#file, { force: true })
    this.#reload()
    await this.#record("policy_loosening_applied", `A loosening of the rules you confirmed ten minutes ago applied: ${p.changes.join("; ")}.`, { changes: p.changes }, "rules")
    this.#log(`policy loosening applied: ${p.changes.join("; ")}`)
    return true
  }

  /** Applies what is due at start, and arms the timer for what waits. */
  start(): void {
    void this.tick().catch((e: Error) => this.#log(`policy loosening could not apply: ${e.message}`))
    this.#arm()
  }

  #arm(): void {
    clearTimeout(this.#timer)
    const p = this.pending()
    if (!p) return
    this.#timer = setTimeout(() => void this.tick().catch((e: Error) => this.#log(`policy loosening could not apply: ${e.message}`)), Math.max(0, Date.parse(p.applyAt) - this.#now()) + 50)
    this.#timer.unref?.()
  }

  stop(): void {
    clearTimeout(this.#timer)
  }
}
