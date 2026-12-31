import { SectionPills } from "./components/SectionPills"
import { useLoadPreset } from "./lib/appearance"
import { useAppearance } from "./components/SettingsPanels"
import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { Toaster } from "sonner"
import { ScreenShareControl } from "./components/ScreenShare"
import { Announcer } from "./components/Announcer"
import { CommandDeck } from "./components/CommandDeck"
import { useLook } from "./lib/look"
import { ExportDialog } from "./components/ExportDialog"
import { ReauthDialog } from "./components/ReauthDialog"
import { REMOTE } from "./lib/remoteUpload"
import { CommandPalette } from "./components/CommandPalette"
import { Approvals } from "./surfaces/Approvals"
import { Devices } from "./surfaces/Devices"
import { FirstRun } from "./surfaces/FirstRun"
import { Setup } from "./surfaces/Setup"
import { HelpPane } from "./components/HelpPane"
import { isMac } from "./lib/platform-mac" // Mac fork
import { Rail } from "./components/Rail"
import { RailMini } from "./components/RailMini"
import { RailResizer, savedRailWidth } from "./components/RailResizer"
import { ShortcutSheet } from "./components/ShortcutSheet"
import { SecretRequests } from "./components/SecretRequests"
import { railOrder, readHideEnded } from "./lib/rail"
import { RAIL_EVENT } from "./lib/layouts"
import { copyLatest } from "./lib/sessionActions"
import { commandFor } from "./lib/shortcuts"
import { openPicker, stepEffort, type Picker } from "./lib/pickers"
import type { EffortId } from "./lib/modes"
import { useShortcuts } from "./lib/useShortcuts"
import { startShell } from "./lib/quickKey"
import { UpdateNotice, UpdateResult } from "./components/UpdateNotice"
import { Guide } from "./surfaces/Guide"
import { Sessions } from "./surfaces/Sessions"
import { send, START_ROUTE, useStore } from "./store"
import { SafeModeBanner } from "./components/SafeModeBanner"
import { PHONE_PAGES, PhoneElsewhere, PhoneMore, PhoneSessions, PhoneTabs } from "./components/Phone"
import { usePhone, usePhoneMark } from "./lib/phone"

const Audit = lazy(() => import("./surfaces/Audit").then((m) => ({ default: m.Audit })))
const Policy = lazy(() => import("./surfaces/Policy").then((m) => ({ default: m.Policy })))
const Approver = lazy(() => import("./surfaces/Approver").then((m) => ({ default: m.Approver })))
const Settings = lazy(() => import("./surfaces/Settings").then((m) => ({ default: m.Settings })))
const Workspace = lazy(() => import("./surfaces/Workspace").then((m) => ({ default: m.Workspace })))
const NewChat = lazy(() => import("./surfaces/NewChat").then((m) => ({ default: m.NewChat })))
const Usage = lazy(() => import("./surfaces/Usage").then((m) => ({ default: m.Usage })))
const MemoryPage = lazy(() => import("./surfaces/Memory").then((m) => ({ default: m.MemoryPage })))
const ImportedChat = lazy(() =>
  import("./surfaces/ImportedChat").then((m) => ({ default: m.ImportedChat })),
)
const Marketplace = lazy(() =>
  import("./surfaces/Marketplace").then((m) => ({ default: m.Marketplace })),
)
const McpServers = lazy(() => import("./surfaces/McpServers").then((m) => ({ default: m.McpServers })))
const Home = lazy(() => import("./surfaces/Home").then((m) => ({ default: m.Home })))
const Doctor = lazy(() => import("./surfaces/Doctor").then((m) => ({ default: m.Doctor })))
const Prompts = lazy(() => import("./surfaces/Prompts").then((m) => ({ default: m.Prompts })))
const Board = lazy(() => import("./surfaces/Board").then((m) => ({ default: m.Board })))
const Projects = lazy(() => import("./surfaces/Projects").then((m) => ({ default: m.Projects })))
const Dashboard = lazy(() => import("./surfaces/Dashboard").then((m) => ({ default: m.Dashboard })))

const RAIL_HIDDEN = "gatehouse.rail.hidden"

export function App() {
  const route = useStore((s) => s.route)
  const setRoute = useStore((s) => s.setRoute)
  const conn = useStore((s) => s.conn)
  const health = useStore((s) => s.health)
  const theme = useStore((s) => s.theme)
  const setupDone = useStore((s) => s.setupDone)
  const setHelpOpen = useStore((s) => s.setHelpOpen)
  const [railHiddenSaved, setRailHidden] = useState(() => localStorage.getItem(RAIL_HIDDEN) === "1")
  // D-093: Focus on one task keeps the sidebar folded; Show the sidebar opens it until the preset is turned off and on again.
  const focus = useLoadPreset("focus")
  const [focusPeek, setFocusPeek] = useState(false)
  useEffect(() => setFocusPeek(false), [focus])
  const railHidden = railHiddenSaved || (focus && !focusPeek)
  // T-071: the keys in force, yours or the defaults, read by the key handler below.
  const shortcuts = useShortcuts()
  const keysRef = useRef(shortcuts.keys)
  keysRef.current = shortcuts.keys
  const [railWidth, setRailWidth] = useState(savedRailWidth)
  const hideRail = (hidden: boolean) => {
    localStorage.setItem(RAIL_HIDDEN, hidden ? "1" : "")
    setRailHidden(hidden)
  }

  // F1 opens and closes the help for the page you are on. Ctrl+B hides and shows the sidebar (the palette does too,
  // through an event). Ctrl+1 to 9 show the session in that place in the sidebar (owner's plan, W1-05).
  useEffect(() => {
    const flipRail = () =>
      setRailHidden((h) => {
        localStorage.setItem(RAIL_HIDDEN, h ? "" : "1")
        return !h
      })
    const onKey = (e: KeyboardEvent) => {
      // T-071: the commands you can give your own keys to.
      const cmd = commandFor(e, keysRef.current)
      if (cmd === "help") {
        e.preventDefault()
        setHelpOpen(!useStore.getState().helpOpen)
      } else if (cmd === "copy-reply") {
        e.preventDefault()
        void copyLatest("reply")
      } else if (cmd === "copy-code") {
        e.preventDefault()
        void copyLatest("code")
      } else if (cmd === "sidebar") {
        e.preventDefault()
        flipRail()
      } else if (cmd === "pick-model" || cmd === "pick-effort" || cmd === "pick-mode") {
        // T-107: the picker of the session in front.
        const id = useStore.getState().selectedSession
        if (id && openPicker(id, cmd.slice(5) as Picker)) e.preventDefault()
      } else if (cmd === "effort-up" || cmd === "effort-down") {
        const st = useStore.getState()
        const s = st.selectedSession ? st.sessions[st.selectedSession] : undefined
        const next = s && !s.local && s.kind !== "chat" ? stepEffort(s.effort as EffortId | undefined, cmd === "effort-up" ? 1 : -1, s.effortCap as EffortId | undefined) : undefined
        if (s && next) {
          e.preventDefault()
          void send({ type: "set_effort", sessionId: s.id, effort: next })
        }
      } else if ((isMac() ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === ",") {
        // Mac fork: Command-comma opens Settings, as in every Mac app; Ctrl+comma on Windows (owner, 25 Nov).
        e.preventDefault()
        useStore.getState().setRoute("settings")
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === "KeyK") {
        // The kill switch asks first; this opens the question, and pressed again while it is open answers yes (R-479).
        // A key held down repeats: only a fresh press counts, so holding it never answers yes.
        e.preventDefault()
        if (!e.repeat) window.dispatchEvent(new CustomEvent("codeh:kill", { detail: "key" }))
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const st = useStore.getState()
        const shown = new Set(
          st.route === "workspace" ? (st.panes.length ? st.panes : [st.selectedSession]) : [],
        )
        const target = railOrder(Object.values(st.sessions), readHideEnded(), shown)[
          Number(e.key) - 1
        ]
        if (!target) return
        e.preventDefault()
        st.selectSession(target.id)
        st.setRoute("workspace")
      }
    }
    // U8: a layout shows or hides the sidebar as it says.
    const setRail = (e: Event) => {
      const hidden = (e as CustomEvent<{ hidden?: boolean }>).detail?.hidden === true
      localStorage.setItem(RAIL_HIDDEN, hidden ? "1" : "")
      setRailHidden(hidden)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("codeh:toggle-rail", flipRail)
    window.addEventListener(RAIL_EVENT, setRail)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("codeh:toggle-rail", flipRail)
      window.removeEventListener(RAIL_EVENT, setRail)
    }
  }, [setHelpOpen])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  // In the Codehouse window: the quick prompt's shortcut, and what the quick prompt sent (W1-15).
  useEffect(() => startShell(), [])
  // Settings, General, Appearance: width, code font and size, and movement (owner, 4 Nov).
  useAppearance()

  // O55: a phone (by the window's size) gets the phone screens; a computer's window is drawn as before.
  const phone = usePhone()
  usePhoneMark(phone)

  // First launch: the setup wizard, once. It can be run again from Settings. UX audit, 18 Dec (persona 9): never on a
  // phone, where it took over Needs you; setting up is done on the computer, and the phone answers requests meanwhile.
  useEffect(() => {
    if (!phone && !setupDone && (route === "approvals" || route === START_ROUTE)) setRoute("setup")
  }, [phone, setupDone, route, setRoute])

  // First run: show the checks until the account and organisation are fine.
  useEffect(() => {
    if (
      health &&
      !phone &&
      setupDone &&
      health.signin.checked !== false &&
      (!health.signin.signedIn || !health.signin.orgOk) &&
      (route === "approvals" || route === START_ROUTE)
    )
      setRoute("first-run")
  }, [health, phone, route, setRoute])

  const killed = health?.killSwitch.engaged ?? false
  const elsewhere = phone && !PHONE_PAGES.has(route)
  // Owner, 1 Dec (after Chunk): in the Soft look the sidebar runs the window's full height and the top bar is the
  // content's own; Apple style keeps the bar across the top. A phone has its own layout either way.
  const soft = useLook() === "soft" && !phone
  const showRail = () => {
    if (railHiddenSaved) hideRail(false)
    if (focus) setFocusPeek(true)
  }

  return (
    <>
      {/* A newer version: one thin bar across the top, above the sidebar and the page. */}
      <div className="flex h-full flex-col">
        <UpdateNotice />
        {/* Owner, 12 and 13 Dec: on a phone the deck draws nothing (the tab bar, More and a session's Panels have its
            parts, the kill switch among them); it still runs and asks the kill switch's question. */}
        {/* Owner, 16 Dec: with the sidebar folded, Soft's top bar runs the window's width too, as in Claude's window,
            starting with the sidebar's button after the window's own; the strip sits under it. */}
        {soft && !railHidden ? null : (
          <CommandDeck bare={phone} soft={soft} railHidden={railHidden} {...(soft ? { onShowRail: showRail } : {})} />
        )}
        <div
          className="app-shell min-h-0 flex-1"
          data-shell={soft ? "soft" : undefined}
          data-rail={railHidden ? "hidden" : undefined}
          style={{ "--rail-w": `${railWidth}px` } as React.CSSProperties}
        >
          <a
            href="#main"
            onClick={(e) => {
              e.preventDefault()
              document.getElementById("main")?.focus()
            }}
            className="fixed left-2 top-2 z-50 -translate-y-16 rounded bg-sign px-3 py-1.5 text-sign-tx focus:translate-y-0"
          >
            Skip to content
          </a>
          {/* Owner, 16 Dec: hidden, the sidebar folds to a strip of icons (its sessions, Needs you, Settings), not to
              nothing. */}
          {phone ? null : railHidden ? (
            <RailMini onShow={soft ? undefined : showRail} />
          ) : (
            <>
              <Rail onHide={() => hideRail(true)} soft={soft} />
              <RailResizer width={railWidth} onChange={setRailWidth} />
            </>
          )}
          {/* One column that may shrink to nothing (owner, 6 Dec): an implicit column took the top bar's width with every tab
              side by side as its least, so many sessions pushed the page off the window. */}
          <div className={soft && !railHidden ? "grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr]" : "grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr]"}>
            {soft && !railHidden ? <CommandDeck soft /> : null}
            {conn !== "open" ? (
              <div
                role="alert"
                className="border-b border-sev bg-s1 px-4 py-2 font-semibold text-sev"
              >
                {import.meta.env.VITE_CODEHOUSE_REMOTE === "cnw"
                  ? "Reconnecting to this computer through Neighbourhood Watch. What you see may be behind until it catches up."
                  : "Not connected to the Host. Decisions are paused, and requests keep waiting. Reconnecting automatically."}
              </div>
            ) : health?.safeMode?.on ? (
              <SafeModeBanner reason={health.safeMode.reason} />
            ) : killed ? (
              <div
                role="alert"
                className="border-b border-sev bg-s1 px-4 py-2 font-semibold text-sev"
              >
                Kill switch engaged. Every request is denied and no session can start until you
                re-arm.
              </div>
            ) : (
              <div />
            )}
            <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_auto]">
              <main
                id="main"
                tabIndex={-1}
                // The workspace fills the window and scrolls only its transcript, so the prompt box always shows.
                className={
                  route === "workspace"
                    ? "flex min-h-0 flex-col overflow-hidden outline-none"
                    : "min-h-0 overflow-auto outline-none"
                }
                data-rail={railHidden ? "hidden" : undefined}
              >
                <UpdateResult />
                {/* O48: the pages of the section this one is in, as pills along the top. */}
                {phone || soft ? null : <SectionPills route={route} />}
                <Suspense fallback={<p className="p-6 text-mut">Loading…</p>}>
                  {elsewhere ? (
                    <PhoneElsewhere route={route} />
                  ) : (
                  <>
                  {phone && route === "more" ? <PhoneMore /> : null}
                  {route === "approvals" && <Approvals />}
                  {route === "sessions" && (phone ? <PhoneSessions /> : <Sessions />)}
                  {route === "workspace" && <Workspace />}
                  {route === "policy" && <Policy />}
                  {route === "audit" && <Audit />}
                  {route === "devices" && <Devices />}
                  {route === "settings" && <Settings />}
                  {route === "first-run" && <FirstRun />}
                  {route === "setup" && <Setup />}
                  {route === "guide" && <Guide />}
                  {route === "approver" && <Approver />}
                  {route === "usage" && <Usage />}
                  {route === "dashboard" && <Dashboard />}
                  {route === "chat" && <NewChat />}
                  {route === "projects" && <Projects />}
                  {route === "memory" && <MemoryPage />}
                  {route === "prompts" && <Prompts />}
                  {route === "marketplace" && <Marketplace />}
                  {route === "mcp" && <McpServers />}
                  {route === "doctor" && <Doctor />}
                  {route === "home" && <Home />}
                  {route === "board" && <Board />}
                  {route === "imported" && <ImportedChat />}
                  </>
                  )}
                </Suspense>
              </main>
              {phone ? null : <HelpPane />}
            </div>
          </div>
        </div>
        {/* O55: on a phone, the tab bar at the foot; a session open full-screen has its back button instead. */}
        {phone && route !== "workspace" ? <PhoneTabs /> : null}
      </div>
      {/* Outside the layout grid: each of these would otherwise take a row of it. */}
      <CommandPalette />
      <Announcer />
      <ExportDialog />
      {/* Owner, 25 Dec: through Neighbourhood Watch, a Severe Allow asks you to confirm it is you here. */}
      {REMOTE ? <ReauthDialog /> : null}
      <ShortcutSheet />
      {/* T-135: a secret a session asks for, desktop only. */}
      <SecretRequests />
      <Toaster position={phone ? "top-center" : "bottom-right"} theme={theme} closeButton />
      {/* E-091: screen-share safe mode, for the whole window. */}
      <ScreenShareControl />
    </>
  )
}
