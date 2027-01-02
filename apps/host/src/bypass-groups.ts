/**
 * FI-197 (owner, 2 Jan 2027): "When a limit is bypassed for this session it should apply to all its managed sessions as
 * well." A bypass of the limits set on a session covers the sessions it manages, for its time and its spending, with one
 * counter for them all:
 * - the sessions it started (start_session), and theirs, a few levels down;
 * - for Everworld's programme session, the sessions HQ manages under it (workers and acquired businesses, the ones its
 *   "HQ-managed sessions" panel lists).
 * A session with a bypass of its own keeps its own. Subagents are part of their session already.
 */

export interface GroupMember {
  id: string
  hq?: string
  startedBy?: string
  hasBypass: boolean
  /** The signed-in account it runs on (undefined: the default one). */
  account?: string
}

/** How far up the chain of sessions that started one another a bypass reaches. */
const MAX_DEPTH = 5

/** Each covered session, by the session whose bypass covers it. Sessions with a bypass of their own are not listed. */
export function bypassOwners(list: readonly GroupMember[]): Map<string, string> {
  const byId = new Map(list.map((m) => [m.id, m]))
  const programme = list.find((m) => m.hq === "programme" && m.hasBypass)
  const out = new Map<string, string>()
  for (const m of list) {
    if (m.hasBypass) continue
    let owner: string | undefined
    let up = m.startedBy
    for (let i = 0; up && i < MAX_DEPTH; i++) {
      const p = byId.get(up)
      if (!p) break
      if (p.hasBypass) {
        owner = p.id
        break
      }
      up = p.startedBy
    }
    if (!owner && programme && (m.hq === "worker" || m.hq === "acquired")) owner = programme.id
    // REV-070 M2: a bypass covers only sessions on its own account; another account's limits are that account's.
    if (owner && byId.get(owner)?.account === m.account) out.set(m.id, owner)
  }
  return out
}

/** How many sessions each owner's bypass covers. */
export function coverCounts(owners: ReadonlyMap<string, string>): Map<string, number> {
  const out = new Map<string, number>()
  for (const owner of owners.values()) out.set(owner, (out.get(owner) ?? 0) + 1)
  return out
}
