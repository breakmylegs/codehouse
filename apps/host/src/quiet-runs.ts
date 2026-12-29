/**
 * R-337 (Everworld, 29 Dec): an interval routine every few minutes opened a session each run, up to 288 a day in your
 * Sessions list, most of them a look that found nothing to do. A run that ends quietly is archived: kept in full (in
 * History and the audit log), out of the list. Quiet means its turn ended with nothing changed (no allowed Edit, Write,
 * MultiEdit or NotebookEdit, no allowed git commit or push), nothing refused or denied, and nothing waiting on you. Any
 * other run stays in the list as before. Routines on days, one-offs and triggered routines are not touched, and a
 * routine can switch it off (archiveQuiet: false).
 */

const WRITES = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"])
const COMMITS = /\bgit\b[^;&|\n]*\b(commit|push)\b/

interface Facts {
  routineId: string
  changed: boolean
  refused: boolean
  ran: boolean
}

export interface QuietRunsDeps {
  /** Archives the session (by its Claude Code conversation id). */
  archive: (sdkSessionId: string) => Promise<void>
  /** Counts one quiet run of the routine. */
  counted: (routineId: string) => Promise<void>
  log: (line: string) => void
}

export class QuietRuns {
  readonly #runs = new Map<string, Facts>()
  constructor(private readonly d: QuietRunsDeps) {}

  /** A run of an interval routine started in this session. */
  watch(sessionId: string, routineId: string): void {
    this.#runs.set(sessionId, { routineId, changed: false, refused: false, ran: false })
    if (this.#runs.size > 500) this.#runs.delete(this.#runs.keys().next().value as string)
  }

  /** Each audit record: what the run did. */
  onRecord(rec: { session?: string; event?: string; tool?: string; input?: unknown; inputJson?: string; verdict?: { outcome?: string } }): void {
    const f = rec.session ? this.#runs.get(rec.session) : undefined
    if (!f) return
    const outcome = rec.verdict?.outcome
    if (outcome === "deny" || rec.event === "unattended_refused" || rec.event === "floor_deny") f.refused = true
    if (outcome !== "allow" || (rec.event !== "evaluate_permission" && rec.event !== "human_decision")) return
    if (rec.tool && WRITES.has(rec.tool)) f.changed = true
    const text = rec.inputJson ?? (rec.input === undefined ? "" : JSON.stringify(rec.input))
    if ((rec.tool === "Bash" || rec.tool === "PowerShell") && COMMITS.test(text)) f.changed = true
  }

  /** Each change of a session's state: a watched run whose turn ended quietly is archived. */
  async onSession(info: { id: string; state: string; sdkSessionId?: string; pendingApprovals?: number }): Promise<"archived" | "kept" | undefined> {
    const f = this.#runs.get(info.id)
    if (!f) return undefined
    if (info.state === "running" || info.state === "waiting") {
      f.ran = true
      return undefined
    }
    if (!f.ran || (info.state !== "idle" && info.state !== "ended")) return undefined
    this.#runs.delete(info.id)
    if (f.changed || f.refused || (info.pendingApprovals ?? 0) > 0 || !info.sdkSessionId) return "kept"
    await this.d.archive(info.sdkSessionId)
    await this.d.counted(f.routineId).catch((e: Error) => this.d.log(`quiet run not counted: ${e.message}`))
    return "archived"
  }
}
