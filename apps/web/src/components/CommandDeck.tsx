import clsx from "clsx"
import { useEffect, useRef, useState } from "react"
import { sessionRibbon } from "../lib/codes"
import { useAutoTitles } from "../lib/autoTitle"
import { useF6 } from "../lib/f6"
import { useNavHistory } from "../lib/navHistory"
import { notifyLine } from "../lib/rail"
import { titleOf } from "../lib/sessionActions"
import { ARM_MS, MIN_GAP_MS } from "../lib/twoStep"
import { MAIN_ACCOUNT, send, useMainSessionList, useStore } from "../store"
import { AccountsDialog } from "./AccountsDialog"
import { Menu } from "./Menu"
import { openPalette } from "./Rail"
import { SectionPills } from "./SectionPills"
import { useNow } from "../lib/useNow"
import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import { SessionCode } from "./SessionCode"
import { PhoneSheet } from "./PhoneSheet"
import { usePhone } from "../lib/phone"
import { Icon, type IconName } from "./Icon"
import { isMac, keyLabel, systemName } from "../lib/platform-mac" // Mac fork
import { Disclosure } from "./DisclosureMac" // Mac fork

/** A session's state in a word and a small icon, for the strip (owner, 3 Nov: icons for state, not words). */
function stateWord(s: {
  state: string
  paused?: unknown
  background?: string[]
}): { text: string; tone: string; icon: IconName } | undefined {
  if (s.paused) return { text: "Paused", tone: "is-warn", icon: "paused" }
  if (s.state === "waiting") return { text: "Needs you", tone: "is-warn", icon: "needs-you" }
  if (s.state === "running" || (s.state === "idle" && s.background?.length))
    return { text: "Working", tone: "is-run", icon: "working" }
  if (s.state === "starting") return { text: "Starting", tone: "", icon: "waiting" }
  if (s.state === "error") return { text: "Stopped", tone: "is-sev", icon: "failed" }
  if (s.state === "idle") return { text: "Ready", tone: "", icon: "done" }
  return undefined
}

/** The session the "now" pill shows: the one that needs you first, else one working, else the last active. */
export function nowSession<T extends { state: string; paused?: unknown; background?: string[]; activeAt?: string; createdAt: string }>(live: T[]): T | undefined {
  return live.find((s) => s.state === "waiting") ?? live.find((s) => s.state === "running" || (s.state === "idle" && s.background?.length)) ?? live[0]
}

/** "4:05" under an hour, "1:02:05" over: how long the session has been in its state. */
export function elapsed(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = String(t % 60).padStart(2, "0")
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`
}

/**
 * Soft's centre of the top bar (owner, 1 Dec: "make them all visible as tabs to click on"): every live session as a
 * tab, most recently active first. The one open in front is lifted and says how long it has been in its state, with
 * its plan's progress as a thin line; one that needs you is amber. Flat, not glass, by the owner's choice.
 */
function SessionTabs({ sessions, current, onOpen }: { sessions: Array<SessionInfo>; current: string | undefined; onOpen: (id: string) => void }) {
  const now = useNow(1000)
  const todos = useStore((st) => (current ? st.transcripts[current]?.todos : undefined))
  if (!sessions.length) return <span className="deck-now-empty">Nothing running</span>
  return (
    <div
      className="deck-tabs"
      role="group"
      aria-label="Live sessions"
      onWheel={(e) => {
        if (e.deltaY && !e.deltaX) e.currentTarget.scrollLeft += e.deltaY
      }}
    >
      {sessions.map((s) => {
        const w = stateWord(s)
        const front = s.id === current
        const done = front ? (todos?.filter((t) => t.status === "completed").length ?? 0) : 0
        const total = front ? (todos?.length ?? 0) : 0
        return (
          <button
            key={s.id}
            type="button"
            className="deck-now"
            data-state={s.state}
            aria-current={front ? "page" : undefined}
            style={{ ["--ribbon" as string]: sessionRibbon(s) }}
            onClick={() => onOpen(s.id)}
          >
            <i aria-hidden="true" />
            {/* UX audit, 19 Dec: named by its title, as shown, then its state for a screen reader. */}
            <span className="deck-now-title truncate">{titleOf(s)}</span>
            {w ? <span className="sr-only">, {w.text}</span> : null}
            {w ? (
              <span className={clsx("deck-state", w.tone)} aria-hidden="true">
                <Icon name={w.icon} size={13} className={w.icon === "working" ? "state-spin" : undefined} />
              </span>
            ) : null}
            {front ? (
              <span className="deck-now-time tabular-nums" aria-hidden="true">
                {elapsed(now - Date.parse(s.activeAt ?? s.createdAt))}
              </span>
            ) : null}
            {total ? <span className="deck-now-bar" aria-hidden="true" style={{ ["--done" as string]: `${Math.round((done / total) * 100)}%` }} /> : null}
          </button>
        )
      })}
    </div>
  )
}

/** O35 (owner, 14 Nov): the strip runs most recently active first. An older Host sends no activeAt: its start time. */
export const byActivity = <T extends { activeAt?: string; createdAt: string }>(sessions: T[]): T[] =>
  [...sessions].sort((a, b) => (b.activeAt ?? b.createdAt).localeCompare(a.activeAt ?? a.createdAt))

/**
 * The command deck across the top (Stitch, owner 1 Nov): the wordmark, every live session with its state, the phone,
 * the kill switch and your profile menu. The kill switch asks once before it acts; Ctrl+Shift+K opens that question.
 */
export function CommandDeck({
  soft = false,
  bare = false,
  railHidden = false,
  onShowRail,
}: {
  soft?: boolean
  bare?: boolean
  /** The sidebar is folded: the deck says how the phone is notified, which the sidebar's foot says otherwise. */
  railHidden?: boolean
  /** Soft with the sidebar folded: the deck runs the window's width and starts with the button that opens it. */
  onShowRail?: () => void
} = {}) {
  // T-018: the deck is always there, so it names sessions once their first turn ends.
  useAutoTitles()
  // T-108: F6 and Shift+F6 move between the areas of the window.
  useF6()
  // T-109: Alt+Left and Alt+Right go back and forward through the pages you visited.
  useNavHistory()
  const setRoute = useStore((s) => s.setRoute)
  const route = useStore((s) => s.route)
  const selected = useStore((s) => s.selectedSession)
  const selectSession = useStore((s) => s.selectSession)
  const health = useStore((s) => s.health)
  const live = byActivity(useMainSessionList().filter((s) => s.state !== "ended"))
  const killed = health?.killSwitch.engaged ?? false
  const [confirmKill, setConfirmKill] = useState(false)
  // Owner, 9 Dec (ADR 0087): on a phone the confirmation is a sheet on top of the page.
  const onPhone = usePhone()
  const killButton = useRef<HTMLButtonElement>(null)
  // R-479 (owner FI-144): Ctrl+Shift+K opens the question with Cancel focused; pressed again within a few seconds while
  // it is open, it answers yes, so the emergency stop stays two quick key presses with nothing to type.
  // REV-046 L1: however the question was opened (the button, More, the shortcut), the shortcut pressed again within a few
  // seconds of it opening answers yes, as the question says. Not sooner than MIN_GAP_MS (a bounce), and never a phone's
  // button (only the shortcut's own event counts).
  const openedAt = useRef<number | undefined>(undefined)
  const confirmOpen = useRef(false)
  confirmOpen.current = confirmKill
  useEffect(() => {
    openedAt.current = confirmKill ? Date.now() : undefined
  }, [confirmKill])
  useEffect(() => {
    const ask = (e: Event) => {
      const byKey = (e as CustomEvent).detail === "key"
      const since = openedAt.current === undefined ? undefined : Date.now() - openedAt.current
      if (byKey && confirmOpen.current && since !== undefined) {
        if (since < MIN_GAP_MS) return
        if (since <= ARM_MS) {
          setConfirmKill(false)
          void send({ type: "kill" })
          return
        }
        // REV-047 L1: open for longer than that, a press starts the few seconds again, as a first press would.
        openedAt.current = Date.now()
        return
      }
      setConfirmKill(true)
    }
    window.addEventListener("codeh:kill", ask)
    return () => window.removeEventListener("codeh:kill", ask)
  }, [])
  // Owner, 16 Dec: said once, at the sidebar's foot while it shows, here only while it is folded.
  const phone = health && railHidden ? notifyLine(health) : undefined
  // Owner, 16 Dec: "I don't need the tabs at the top that also show the active sessions ... do this for Mac only, as
  // not sure if [they use] them on Windows." The sidebar lists every session; Windows keeps the tabs.
  const tabs = !isMac() // Mac fork

  // The kill switch's question, asked from the deck's button, Ctrl+Shift+K, More or a session's Panels on a phone.
  const killConfirm = (
      <PhoneKillWrap onPhone={onPhone} onClose={() => setConfirmKill(false)}>
      <div
        role="group"
        aria-label="Confirm the kill switch"
        className="kill-confirm"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setConfirmKill(false)
            killButton.current?.focus()
          }
        }}
      >
        <strong>Deny everything and stop new sessions?</strong>
        <span className="text-[13px] text-shell-mut">
          Every turn and background task stops, and every request is denied until you
          re-arm.
        </span>
        {onPhone ? null : (
          <span className="text-[13px] text-shell-mut">
            Or press {keyLabel("Ctrl Shift K")} again within {ARM_MS / 1000} seconds.
          </span>
        )}
        {live.length ? (
          <ul className="kill-list" aria-label="Sessions that stop">
            {live.map((s) => {
              const w = stateWord(s)
              return (
                <li key={s.id}>
                  <SessionCode session={s} className="!text-[12px]" />
                  <span className="min-w-0 truncate">{titleOf(s)}</span>
                  {w ? <span className={clsx("deck-state", w.tone)}>{w.text}</span> : null}
                </li>
              )
            })}
          </ul>
        ) : (
          <span className="text-[13px]">No session is running now.</span>
        )}
        <span className="flex gap-2">
          <button
            type="button"
            className="btn btn-deny"
            onClick={() => {
              setConfirmKill(false)
              void send({ type: "kill" })
            }}
          >
            Yes, stop everything
          </button>
          <button
            type="button"
            className="btn"
            autoFocus
            onClick={() => {
              setConfirmKill(false)
              killButton.current?.focus()
            }}
          >
            Cancel <kbd aria-hidden="true">Esc</kbd>
          </button>
        </span>
      </div>
      </PhoneKillWrap>
  )
  // Owner, 12 Dec: a session on a phone gets the whole screen. The deck draws nothing there, but stays, for what it runs
  // for every page and for the kill switch's question, which a phone can always reach (invariant 11).
  if (bare) return confirmKill && !killed ? killConfirm : null

  return (
    <header className={clsx("deck shell", soft && "deck-soft", onShowRail && "deck-wide")} aria-label="Command deck">
      {/* Owner, 16 Dec: as in Claude's and Notes' windows, the sidebar's button sits just after the window's own. */}
      {onShowRail ? (
        <button type="button" className="rail-icon deck-sidebar" aria-label={`Show the sidebar (${keyLabel("Ctrl B")})`} title={`Show the sidebar (${keyLabel("Ctrl B")})`} onClick={onShowRail}>
          <Icon name="sidebar" />
        </button>
      ) : null}
      {/* Soft (owner, 1 Dec, after Chunk): the bar is the content's own, above it only. On its left the section's pages
          as one switch; in the middle what is live now; the name sits at the top of the sidebar instead. */}
      {soft ? (
        <>
          <SectionPills route={route} />
          {tabs ? <SessionTabs
            sessions={live}
            current={route === "workspace" ? selected : undefined}
            onOpen={(id) => {
              selectSession(id)
              setRoute("workspace")
            }}
          /> : null}
        </>
      ) : null}
      {/* The name goes Home, the start screen, as a name at the top left does in most apps. */}
      {soft ? null : <button
        type="button"
        className="deck-brand"
        title="Home"
        onClick={() => setRoute("home")}
      >
        {/* UX audit, 18 Dec: named by what it shows, so voice control finds it by those words. */}
        <strong className="sign">Codehouse</strong>{" "}
        <span className="deck-sub">
          Codehouse <span className="deck-claude">Powered by Claude</span>
        </span>
        <span className="sr-only">, go to Home</span>
      </button>}

      {soft || !tabs ? null : <div
        className="deck-sessions"
        role="group"
        aria-label="Live sessions"
        // A mouse wheel scrolls the strip along when there are more sessions than fit.
        onWheel={(e) => {
          if (e.deltaY && !e.deltaX) e.currentTarget.scrollLeft += e.deltaY
        }}
      >
        {live.map((s) => {
          const w = stateWord(s)
          return (
            <button
              key={s.id}
              type="button"
              className="deck-chip"
              data-state={s.state}
              onClick={() => {
                selectSession(s.id)
                setRoute("workspace")
              }}
            >
              {/* O35: the session's name, with its ribbon colour, rather than its code. */}
              <span className="deck-name" style={{ ["--ribbon" as string]: sessionRibbon(s) }} title={titleOf(s)}>
                <i aria-hidden="true" />
                <span className="truncate">{titleOf(s)}</span>
              </span>
              {/* UX audit, 19 Dec: named by its title, as shown, then its state for a screen reader. */}
              {w ? <span className="sr-only">, {w.text}</span> : null}
              {w ? (
                <span className={clsx("deck-state", w.tone)} title={w.text} aria-hidden="true">
                  <Icon
                    name={w.icon}
                    size={13}
                    className={w.icon === "working" ? "state-spin" : undefined}
                  />
                </span>
              ) : null}
            </button>
          )
        })}
        {live.length === 0 ? <span className="deck-none">No sessions running</span> : null}
      </div>}

      <div className="deck-end">
        {phone ? (
          <span className="deck-phone">
            <span aria-hidden="true" className={clsx("deck-dot", phone.ok && "is-ok")} />
            {phone.label}
          </span>
        ) : null}
        {killed ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void send({ type: "rearm" })}
          >
            Re-arm sessions
          </button>
        ) : (
          <span className="relative">
            <button
              ref={killButton}
              type="button"
              className="kill-switch"
              // UX audit, 19 Dec: named by what it shows (no aria-label), so voice control and a screen reader agree.
              aria-keyshortcuts="Control+Shift+K"
              title="The kill switch: stops every session and holds every request"
              aria-expanded={confirmKill}
              onClick={() => setConfirmKill((v) => !v)}
            >
              <Icon name="kill-switch" className="kill-icon" />
              Stop everything{" "}
              <kbd>{keyLabel("Ctrl Shift K")}</kbd>
            </button>
            {confirmKill ? (
              killConfirm
            ) : null}
          </span>
        )}
        <ProfileMenu />
      </div>
    </header>
  )
}

/** Your profile: accounts, every other page, the theme and help. */
function ProfileMenu() {
  const health = useStore((s) => s.health)
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const themeFollows = useStore((s) => s.themeFollows)
  const followSystem = useStore((s) => s.followSystem)
  const setRoute = useStore((s) => s.setRoute)
  const helpOpen = useStore((s) => s.helpOpen)
  const setHelpOpen = useStore((s) => s.setHelpOpen)
  const activeAccount = useStore((s) => s.activeAccount)
  const setActiveAccount = useStore((s) => s.setActiveAccount)
  const [managing, setManaging] = useState(false)
  useEffect(() => {
    const open = () => setManaging(true)
    window.addEventListener("codeh:accounts", open)
    return () => window.removeEventListener("codeh:accounts", open)
  }, [])
  const accounts = health?.accounts ?? []
  // The account on show is the one named here; the main one's sign-in is the one Health has always carried.
  const shown = accounts.find((a) => a.id === activeAccount)
  const signin =
    shown && shown.id !== MAIN_ACCOUNT
      ? { signedIn: shown.signedIn, email: shown.email, organization: shown.organization }
      : health?.signin
  const who = signin?.signedIn
    ? (signin.email?.split("@")[0] ?? "Signed in")
    : health
      ? "Not signed in"
      : "Connecting"
  return (
    <>
      {managing ? <AccountsDialog onClose={() => setManaging(false)} /> : null}
      <Menu
        label={`${who}${signin?.organization ? ` ${signin.organization}` : ""}: your profile and settings`}
        className="deck-profile"
        align="end"
        tone="shell"
        button={
          <>
            {/* UX audit, 19 Dec: the initial is drawn, not text, so the name reads as the name and organisation shown. */}
            <span aria-hidden="true" className="deck-avatar" data-letter={who.slice(0, 1).toUpperCase()} />
            <span className="grid min-w-0 text-left">
              <span className="truncate font-semibold">{who}</span>
              {/* A space between the two lines' words, so they read as two words (the grid ignores it). */}{" "}
              {signin?.organization ? (
                <span className="truncate text-[11.5px] text-shell-mut">{signin.organization}</span>
              ) : null}
            </span>
            <Disclosure open />
          </>
        }
        items={[
          ...(signin?.email ? [{ kind: "heading" as const, label: signin.email }] : []),
          // Each account, the one on show ticked; choosing one shows its sessions and stops nothing.
          ...(accounts.length > 1
            ? accounts.map((a) => ({
                label: `${a.label}${a.email ? `, ${a.email}` : ""}`,
                checked: a.id === activeAccount,
                onSelect: () => setActiveAccount(a.id),
              }))
            : []),
          { label: "Accounts...", onSelect: () => setManaging(true) },
          { kind: "separator" as const },
          // O48: Settings, What Claude may do, the Approver, the audit log and the phone have their own sections.
          { kind: "separator" },
          {
            label: theme === "dark" ? "Codehouse light" : "Codehouse dark",
            onSelect: () => setTheme(theme === "dark" ? "light" : "dark"),
          },
          ...(themeFollows
            ? []
            : [{ label: `Follow ${systemName()} theme`, onSelect: followSystem }]), // Mac fork
          { label: "Help for this page", hint: "F1", onSelect: () => setHelpOpen(!helpOpen) },
          { label: "User guide", onSelect: () => setRoute("guide") },
          { label: "Search and commands", hint: "Ctrl K", onSelect: openPalette },
        ]}
      />
    </>
  )
}

/** The kill switch's confirmation: in a sheet on a phone, under its button on a computer. */
function PhoneKillWrap({ onPhone, onClose, children }: { onPhone: boolean; onClose: () => void; children: React.ReactNode }) {
  return onPhone ? (
    <PhoneSheet label="Confirm the kill switch" onClose={onClose} className="phone-sheet-kill">
      {children}
    </PhoneSheet>
  ) : (
    <>{children}</>
  )
}
