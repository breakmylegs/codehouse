import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import type { Route } from "../store"
import { PAGES } from "./commands"

/**
 * E-046: a plain request typed in the palette (Ctrl+K), such as "pause every session in tripboard" or "show yesterday's
 * Severe denials", turned into one of the things Codehouse already does, by plain matching (no model). The palette
 * says what it will do before it does it, and does it only when you choose it. It can only move you around, open the
 * start form, filter the audit log, interrupt sessions or change the theme: nothing that allows, and nothing that
 * loosens a rule.
 */
export type PlainIntent =
  | { kind: "pause"; sessionIds: string[]; say: string }
  | { kind: "audit"; filter: AuditAsk; say: string }
  | { kind: "go"; route: Route; say: string }
  | { kind: "next"; say: string }
  | { kind: "theme"; theme: "light" | "dark"; say: string }
  | { kind: "start"; folder: string; say: string }

/** A filter for the audit log, from a request. Every field is one the audit query takes. */
export interface AuditAsk {
  decision?: "allow" | "deny" | "escalate"
  project?: string
  from?: string
  to?: string
  minRisk?: number
}

const RISK: Array<[RegExp, number, string]> = [
  [/\bsevere\b/, 85, "Severe"],
  [/\bhigh\b/, 70, "High or Severe"],
  [/\bmoderate\b/, 40, "Moderate or higher"],
]

const DECISION: Array<[RegExp, NonNullable<AuditAsk["decision"]>, string]> = [
  [/\b(denials?|denied|deny|refus\w*|blocked)\b/, "deny", "denials"],
  [/\b(allow\w*|approv\w*)\b/, "allow", "allows"],
  [/\b(asked|escalat\w*|held|questions?)\b/, "escalate", "requests that asked you"],
]

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** "today", "yesterday", "this week", "last week", "last 3 days": a window of local days, or none. */
function when(t: string, now: Date): { from: Date; to: Date; say: string } | undefined {
  const today = dayStart(now)
  const day = 86_400_000
  if (/\btoday('?s)?\b/.test(t)) return { from: today, to: new Date(today.getTime() + day), say: "today" }
  if (/\byesterday('?s)?\b/.test(t)) return { from: new Date(today.getTime() - day), to: today, say: "yesterday" }
  const monday = new Date(today.getTime() - ((today.getDay() + 6) % 7) * day)
  if (/\bthis week('?s)?\b/.test(t)) return { from: monday, to: new Date(today.getTime() + day), say: "this week" }
  if (/\blast week('?s)?\b/.test(t)) return { from: new Date(monday.getTime() - 7 * day), to: monday, say: "last week" }
  const n = /\b(?:last|past)\s+(\d{1,2})\s+days?\b/.exec(t)
  if (n) {
    const days = Math.min(90, Math.max(1, Number(n[1])))
    return { from: new Date(today.getTime() - (days - 1) * day), to: new Date(today.getTime() + day), say: `in the last ${plural(days, "day", "days")}` }
  }
  return undefined
}

/** The project a request names ("in tripboard"), matched against the sessions' projects. */
function projectIn(t: string, projects: string[]): { name?: string; asked?: string } {
  const m = /\b(?:in|for|on)\s+([\w.@-]+)\s*$/.exec(t)
  if (!m) return {}
  const asked = m[1]!
  const name = projects.find((p) => p.toLowerCase() === asked) ?? projects.find((p) => p.toLowerCase().startsWith(asked))
  return { asked, ...(name ? { name } : {}) }
}

/**
 * The request understood, or undefined when it is not one of these. `error` says why a request that looked like one
 * cannot be done (a project with no session, say).
 */
export function understand(
  text: string,
  o: { sessions: Array<Pick<SessionInfo, "id" | "project" | "state" | "cwd">>; now?: Date },
): PlainIntent | { error: string } | undefined {
  const t = text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/\bplease\b|[?!.,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
  if (t.split(" ").length < 2) return undefined
  const projects = [...new Set(o.sessions.map((s) => s.project))]

  // Pause (interrupt) the sessions at work, all of them or one project's.
  if (/^(pause|stop|interrupt|halt)\b.*\bsessions?\b/.test(t)) {
    const p = projectIn(t, projects)
    if (p.asked && !p.name) return { error: `No session is open in ${p.asked}.` }
    const working = o.sessions.filter((s) => s.state === "running" && (!p.name || s.project === p.name))
    if (!working.length) return { error: p.name ? `No session in ${p.name} is working.` : "No session is working." }
    return { kind: "pause", sessionIds: working.map((s) => s.id), say: `Interrupt ${plural(working.length, "session", "sessions")} working${p.name ? ` in ${p.name}` : ""}` }
  }

  // The audit log, filtered: a decision, a risk, a time and a project.
  const decision = DECISION.find(([re]) => re.test(t))
  if (decision && /^(show|list|find|what|which|see|open)\b/.test(t)) {
    const risk = RISK.find(([re]) => re.test(t))
    const w = when(t, o.now ?? new Date())
    const p = projectIn(t, projects)
    const filter: AuditAsk = {
      decision: decision[1],
      ...(risk ? { minRisk: risk[1] } : {}),
      ...(w ? { from: w.from.toISOString(), to: w.to.toISOString() } : {}),
      ...(p.name || p.asked ? { project: p.name ?? p.asked } : {}),
    }
    const say = ["Show", risk ? risk[2] : "", decision[2], filter.project ? `in ${filter.project}` : "", w ? w.say : ""].filter(Boolean).join(" ")
    return { kind: "audit", filter, say: `${say}, in the audit log` }
  }

  if (/\bnext (decision|request)\b/.test(t)) return { kind: "next", say: "Open the next decision waiting on you" }

  const theme = /\b(dark|light)\b.*\b(mode|theme)\b|\b(mode|theme)\b.*\b(dark|light)\b/.exec(t)
  if (theme && /^(switch|change|use|turn|go|make|set)\b/.test(t)) {
    const which = (theme[1] ?? theme[4]) as "light" | "dark"
    return { kind: "theme", theme: which, say: `Switch to the ${which} theme` }
  }

  // A new session in a project you worked in, or a folder.
  const start = /^(?:start|new|open)(?: a)?(?: new)? session (?:in|for|on) (.+)$/.exec(t)
  if (start) {
    const asked = text.trim().replace(/^.*?\b(?:in|for|on)\s+/i, "")
    if (/[\\/]/.test(asked)) return { kind: "start", folder: asked, say: `Start a session in ${asked}` }
    const s = o.sessions.find((x) => x.project.toLowerCase() === start[1]) ?? o.sessions.find((x) => x.project.toLowerCase().startsWith(start[1]!))
    if (!s?.cwd) return { error: `No session has worked in ${start[1]}. Name its folder instead.` }
    return { kind: "start", folder: s.cwd, say: `Start a session in ${s.project} (${s.cwd})` }
  }

  // A page by its name.
  const go = /^(?:open|go to|show|take me to|show me)\s+(?:the\s+|my\s+)?(.+?)(?:\s+page)?$/.exec(t)
  if (go) {
    const page = PAGES.find((p) => p.label.toLowerCase() === go[1])
    if (page) return { kind: "go", route: page.route, say: `Go to ${page.label}` }
  }
  return undefined
}

/** The audit filter a request asked for, handed to the Audit page when it opens. */
let auditAsk: { filter: AuditAsk; say: string } | undefined
export const askAudit = (a: { filter: AuditAsk; say: string }) => {
  auditAsk = a
}
export function takeAuditAsk(): { filter: AuditAsk; say: string } | undefined {
  const a = auditAsk
  auditAsk = undefined
  return a
}
