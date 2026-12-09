import type { SessionInfo } from "@gatehouse/shared/ws-protocol"

/**
 * Owner, 9 Dec (ADR 0088): a session that is linked to another says so, with how many messages on its links you have
 * not seen. The links themselves, and their threads, are on its Details panel.
 */
export function LinkedBadge({ session }: { session: Pick<SessionInfo, "linked"> }) {
  const l = session.linked
  if (!l || l.links === 0) return null
  const label = l.unread ? `Linked, ${l.unread} unread` : `Linked to ${l.links} session${l.links === 1 ? "" : "s"}`
  return (
    <span className="linked-badge" title={label} aria-label={label}>
      Linked{l.unread ? <span className="linked-unread">{l.unread}</span> : null}
    </span>
  )
}
