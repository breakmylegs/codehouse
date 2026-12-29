import type { RoutineClient, RoutineSpec } from "@gatehouse/companion"
import type { HostAudit } from "./hostaudit.js"
import { RoutineError, type Routine, type RoutineStore } from "./routines.js"

/**
 * Owner, 4 Dec: Claude sets up, checks and edits your routines (the Companion's list_routines, save_routine and
 * remove_routine). Listing is read only. Saving and removing reach here only once you allowed the call on its card
 * (rule routine-change), and are recorded as the session's. A new routine runs on this session's account, in its
 * folder unless another is named; an edit changes only what it names. Max approval, phone starts and program triggers
 * are never set here: a routine Claude saves keeps the ones it had, and a new one has none.
 */
export interface RoutineToolDeps {
  store: RoutineStore
  audit: Pick<HostAudit, "record">
  sessionId: string
  cwd: string
  /** This session's account, read when a routine is saved. */
  account: () => string
  redact: (text: string) => string
  policyHash: () => string
}

const DAY_WORDS: Record<string, string> = { sun: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat" }

/** When a routine runs, in words. */
export function whenText(r: Routine): string {
  if (r.trigger?.kind === "commit") return "on a new commit in its folder"
  if (r.trigger?.kind === "files") return "when files in its folder change"
  if (r.trigger?.kind === "webhook") return "when a program on this computer calls its address"
  if (r.once) return `once, at ${r.once.replace("T", " ")}`
  if (r.every)
    return `every ${r.every} minutes${r.days.length ? ` on ${r.days.map((d) => DAY_WORDS[d] ?? d).join(", ")}` : ""}${r.between ? ` between ${r.between.start} and ${r.between.end}` : ""}`
  return `at ${r.time} on ${r.days.map((d) => DAY_WORDS[d] ?? d).join(", ")}`
}

export function routineClient(d: RoutineToolDeps): RoutineClient {
  const record = (event: string, input: Record<string, unknown>, reason: string) =>
    d.audit.record({
      session: d.sessionId,
      event,
      channel: "host",
      tool: "routines",
      cwd: d.cwd,
      input,
      verdict: { outcome: "allow", ruleId: "routine-change", reason, risk: 0, decidedBy: "rules", policyHash: d.policyHash() },
      latencyMs: 0,
    })
  const line = (r: Routine) =>
    [
      `- ${r.name} (id ${r.id}): ${whenText(r)}, in ${r.folder}`,
      r.enabled ? "on" : "off",
      ...(r.extreme ? ["Max approval"] : []),
      ...(r.worktree ? ["each run in a new worktree"] : []),
      ...(r.lastRun ? [`last ran ${r.lastRun}`] : []),
      ...(r.lastError ? [`did not start at ${r.lastError.at}: ${r.lastError.message}`] : []),
    ].join("; ") + `\n  Prompt: ${d.redact(r.prompt).replace(/\s+/g, " ").slice(0, 300)}`
  return {
    async list() {
      const all = d.store.list()
      return { text: all.length ? [`${all.length} routine(s):`, ...all.map(line)].join("\n") : "There are no routines yet." }
    },
    async save(spec: RoutineSpec) {
      const had = spec.id ? d.store.list().find((r) => r.id === spec.id) : undefined
      if (spec.id && !had) return { text: `There is no routine with the id ${spec.id}. list_routines shows them.`, isError: true }
      const given = Object.fromEntries(
        (["name", "prompt", "folder", "time", "days", "once", "enabled", "worktree", "into", "every", "between"] as const)
          .filter((k) => spec[k] !== undefined)
          .map((k) => [k, spec[k]]),
      ) as Partial<Routine>
      // A schedule given replaces the other kinds: days and a time, once, or every N minutes (R-314).
      const schedule: Partial<Routine> =
        given.every !== undefined
          ? { once: undefined }
          : given.once !== undefined
            ? { days: [], every: undefined, between: undefined }
            : given.time !== undefined
              ? { once: undefined, every: undefined, between: undefined }
              : given.days !== undefined
                ? { once: undefined }
                : {}
      const next: Partial<Routine> = had
        ? { ...had, ...schedule, ...given }
        : { folder: d.cwd, account: d.account(), enabled: true, ...given, extreme: false, phone: false }
      let saved: Routine
      try {
        saved = await d.store.put(next)
      } catch (e) {
        if (e instanceof RoutineError) return { text: `Not saved: ${e.message}`, isError: true }
        throw e
      }
      await record(
        "routine_saved",
        { id: saved.id, name: saved.name, time: saved.time, days: saved.days, ...(saved.once ? { once: saved.once } : {}), enabled: saved.enabled, by: "session" },
        had ? `The session changed the routine ${saved.name}, which you allowed.` : `The session made the routine ${saved.name}, which you allowed.`,
      )
      return { text: `${had ? "Changed" : "Saved"}: ${saved.name} (id ${saved.id}), ${whenText(saved)}, in ${saved.folder}, ${saved.enabled ? "on" : "off"}.` }
    },
    async remove(id: string) {
      const had = d.store.list().find((r) => r.id === id)
      if (!had || !(await d.store.remove(id))) return { text: `There is no routine with the id ${id}. list_routines shows them.`, isError: true }
      await record("routine_removed", { id, name: had.name, by: "session" }, `The session removed the routine ${had.name}, which you allowed.`)
      return { text: `Removed: ${had.name}.` }
    },
  }
}
