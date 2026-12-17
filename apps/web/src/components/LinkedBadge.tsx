import type { SessionInfo } from "@gatehouse/shared/ws-protocol"

/**
 * Owner, 9 Dec (ADR 0088): a session that is linked to another says so. The links themselves, and their threads, are on
 * its Details panel.
 *
 * Owner, 17 Dec: "these notification numbers are pointless. I dont know what they are trying to tell me". The badge
 * used to show how many messages on its links you had not opened, but those messages are for the sessions, not you,
 * and a request that needs you already asks you. So the badge carries no number; its tooltip says what it means.
 */
export function LinkedBadge({ session }: { session: Pick<SessionInfo, "linked"> }) {
  const l = session.linked
  if (!l || l.links === 0) return null
  const label = `Linked to ${l.links === 1 ? "another session" : `${l.links} other sessions`}. They can send each other requests (which ask you first) and reports; see its Details panel.`
  return (
    <span className="linked-badge" title={label} aria-label={label}>
      Linked
    </span>
  )
}
