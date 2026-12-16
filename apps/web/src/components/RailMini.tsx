import clsx from "clsx"
import { isSnoozed } from "../lib/snooze"
import { groupByFolder, groupChats, readHideEnded } from "../lib/rail"
import { applyOrder, readOrder } from "../lib/rail-order"
import { arrangeSections, monogram, readSections } from "../lib/project-marks"
import { useRailMode } from "../lib/railMode"
import { sessionRibbon } from "../lib/codes"
import { titleOf } from "../lib/sessionActions"
import { keyLabel } from "../lib/platform-mac" // Mac fork
import { usePendingCount, useSessionList, useStore } from "../store"
import { Icon, type IconName } from "./Icon"
import { openPalette } from "./Rail"

/** A session's state as a small badge on its tile, as the full sidebar marks it. */
const BADGE: Partial<Record<string, { word: string; icon: IconName }>> = {
  waiting: { word: "needs you", icon: "needs-you" },
  running: { word: "working", icon: "working" },
  error: { word: "stopped", icon: "failed" },
  paused: { word: "paused", icon: "paused" },
}

/**
 * The sidebar folded to a strip of icons (owner, 16 Dec: "when being closed, leaves the icons of the sessions and the
 * settings that will be able to open, doesn't just fully close it"). Show the sidebar, Needs you, New session and
 * Search at the top; each session in the sidebar's own order as a tile with its initials in its ribbon colour; Settings
 * at the foot. Each is a button named for what it opens, with that name as its tooltip.
 */
export function RailMini({ onShow }: { onShow: () => void }) {
  const route = useStore((s) => s.route)
  const setRoute = useStore((s) => s.setRoute)
  const selected = useStore((s) => s.selectedSession)
  const panes = useStore((s) => s.panes)
  const selectSession = useStore((s) => s.selectSession)
  const pending = useStore((s) => s.pending)
  const pendingCount = usePendingCount()
  const sessions = useSessionList()
  const mode = useRailMode()
  const shown = new Set(route === "workspace" ? (panes.length ? panes : [selected]) : [])
  // The same sessions as the full sidebar lists, in its order: this side's, snoozed ones left out unless urgent or open.
  const waiting = new Set(Object.values(pending).map((v) => v.request.sessionId))
  const onSide = sessions.filter((s) => (mode === "chat" ? s.kind === "chat" : s.kind !== "chat"))
  const listed = onSide.filter((s) => shown.has(s.id) || !isSnoozed(s.id, waiting.has(s.id) || s.state === "error"))
  const hideEnded = readHideEnded()
  const groups =
    mode === "chat"
      ? groupChats(listed, { ended: hideEnded, keep: shown })
      : groupByFolder(listed, { ended: hideEnded, keep: shown, working: true })
  // Your drag order, pinned projects first and archived ones out, as the full sidebar draws them.
  const order = arrangeSections(applyOrder(groups, readOrder()), readSections(), false).groups.flatMap((g) => g.sessions)
  const show = keyLabel("Ctrl B")
  const needs = pendingCount === 1 ? "Needs you, 1 waiting" : `Needs you, ${pendingCount} waiting`

  return (
    <nav aria-label="Folded sidebar" className="rail-mini shell">
      <div className="rail-mini-top">
        <button type="button" className="rail-mini-btn" aria-label={`Show the sidebar (${show})`} title={`Show the sidebar (${show})`} onClick={onShow}>
          <Icon name="sidebar-show" />
        </button>
        <button
          type="button"
          className="rail-mini-btn"
          aria-label={needs}
          title={needs}
          aria-current={route === "approvals" ? "page" : undefined}
          onClick={() => setRoute("approvals")}
        >
          <Icon name="needs-you" />
          {pendingCount > 0 ? (
            <span className="rail-mini-count" aria-hidden="true">
              {pendingCount > 99 ? "99+" : pendingCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          className="rail-mini-btn"
          aria-label={mode === "chat" ? "New question" : "New session"}
          title={mode === "chat" ? "New question" : "New session"}
          onClick={() => setRoute(mode === "chat" ? "chat" : "sessions")}
        >
          <Icon name="new" />
        </button>
        <button type="button" className="rail-mini-btn" aria-label="Search" title={`Search (${keyLabel("Ctrl K")})`} onClick={openPalette}>
          <Icon name="search" />
        </button>
      </div>
      <ul className="rail-mini-sessions" aria-label={mode === "chat" ? "Questions" : "Sessions"}>
        {order.map((s) => {
          const state = s.paused ? "paused" : s.state === "idle" && s.background?.length ? "running" : s.state
          const badge = BADGE[state]
          const name = titleOf(s)
          const label = badge ? `${name}, ${badge.word}` : name
          return (
            <li key={s.id}>
              <button
                type="button"
                className="rail-mini-session"
                data-state={state}
                style={{ ["--ribbon" as string]: sessionRibbon(s) }}
                aria-label={label}
                title={label}
                aria-current={shown.has(s.id) ? "page" : undefined}
                onClick={() => {
                  selectSession(s.id)
                  setRoute("workspace")
                }}
              >
                <span aria-hidden="true">{monogram(name)}</span>
                {badge ? (
                  <span className="rail-mini-badge" aria-hidden="true">
                    <Icon name={badge.icon} size={11} className={clsx(state === "running" && "state-spin")} />
                  </span>
                ) : null}
              </button>
            </li>
          )
        })}
      </ul>
      <div className="rail-mini-foot">
        <button
          type="button"
          className="rail-mini-btn"
          aria-label="Settings"
          title="Settings"
          aria-current={route === "settings" ? "page" : undefined}
          onClick={() => setRoute("settings")}
        >
          <Icon name="settings" />
        </button>
      </div>
    </nav>
  )
}
