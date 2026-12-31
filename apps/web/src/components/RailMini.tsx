import clsx from "clsx"
import { isSnoozed } from "../lib/snooze"
import { groupByFolder, groupChats, readHideEnded } from "../lib/rail"
import { applyOrder, readOrder } from "../lib/rail-order"
import { arrangeSections, monogram, readSections } from "../lib/project-marks"
import { useRailMode } from "../lib/railMode"
import { sessionRibbon } from "../lib/codes"
import { titleOf } from "../lib/sessionActions"
import { keyLabel } from "../lib/platform-mac" // Mac fork
import { usePendingCount, useMainSessionList, useStore } from "../store"
import { Icon, type IconName } from "./Icon"
import { openPalette } from "./Rail"
import { NAV_SECTIONS, openingPage, sectionOf } from "../lib/sections"
import { switchSide } from "../lib/switchSide"

/** A session's state as a small badge on its tile, as the full sidebar marks it. */
const BADGE: Partial<Record<string, { word: string; icon: IconName }>> = {
  waiting: { word: "needs you", icon: "needs-you" },
  running: { word: "working", icon: "working" },
  error: { word: "stopped", icon: "failed" },
  paused: { word: "paused", icon: "paused" },
}

/**
 * The sidebar folded to a strip of icons (owner, 16 Dec: "when being closed, leaves the icons of the sessions and the
 * settings that will be able to open, doesn't just fully close it"). Needs you, New session and Search at the top (and
 * Show the sidebar, where the top bar does not carry it); each session in the sidebar's own order as a tile with its
 * initials in its ribbon colour; at the foot the sections, Settings last, each opening on the page last used in it with
 * the section's other pages as pills in the top bar (owner, 16 Dec: "another way to get to the settings that end up
 * hidden (e.g. MCP/Marketplace)"). Each is a button named for what it opens, with that name as its tooltip.
 */
export function RailMini({ onShow }: { onShow?: () => void }) {
  const route = useStore((s) => s.route)
  const setRoute = useStore((s) => s.setRoute)
  const selected = useStore((s) => s.selectedSession)
  const panes = useStore((s) => s.panes)
  const selectSession = useStore((s) => s.selectSession)
  const pending = useStore((s) => s.pending)
  const pendingCount = usePendingCount()
  const sessions = useMainSessionList()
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
        {onShow ? (
          <button type="button" className="rail-mini-btn" aria-label={`Show the sidebar (${show})`} title={`Show the sidebar (${show})`} onClick={onShow}>
            <Icon name="sidebar" />
          </button>
        ) : null}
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
      <ul className="rail-mini-foot" aria-label="Sections">
        {NAV_SECTIONS.map((sec) => (
          <li key={sec.id}>
            <button
              type="button"
              className="rail-mini-btn"
              aria-label={sec.label}
              // What it holds, since the strip shows no words: "Build: MCP servers, Marketplace".
              title={`${sec.label}: ${sec.pages.map((p) => p.label).join(", ")}`}
              aria-current={sectionOf(route)?.id === sec.id ? "page" : undefined}
              onClick={() => (sec.id === "work" ? switchSide("code", openingPage(sec)) : setRoute(openingPage(sec)))}
            >
              <Icon name={sec.icon} />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
