import { holdNotice } from "./lib/screenshare"
import { offerNames, offerSummary, readOffer } from "./lib/offer"
import { noteOpen } from "./lib/lastOpen"
import { readKinds, worthTelling } from "./lib/notifyKinds"
import { readInit, type SessionMeta } from "./lib/sessionMeta"
import { readStatusFields, saveStatusFields, type StatusField } from "./lib/statusLine"
import type { UpdateStatus } from "./lib/update"
import type {
  ClientCommand,
  Health,
  PendingView,
  ServerEvent,
  SessionInfo,
} from "@gatehouse/shared/ws-protocol"
import { hqManagedAway } from "@gatehouse/shared/ws-protocol"
import { toast } from "sonner"
import { api } from "./lib/api"
import { useMemo } from "react"
import { create } from "zustand"
import { tellShell } from "./lib/shell"
import { cue } from "./lib/sounds"
import { suggestionOf, useSuggestions } from "./lib/suggestions"
import { TASKBAR_CLEAR, taskbarMessages, taskbarOf, type TaskbarState } from "./lib/taskbar"
import { isMac } from "./lib/platform-mac" // Mac fork: the Dock has its own badge
import { Connection, type ConnState, type Reply, takeToken } from "./lib/connection"
import { CnwConnection, cnwComputer } from "./lib/cnwConnection"
import {
  addHistoryNote,
  addSystem,
  addUser,
  emptyTranscript,
  markStopping,
  reduce,
  reduceHistory,
  withHistory,
  type Picture,
  type Transcript,
} from "./lib/transcript"
import { nextActivity, nextPulse, type Activity, type Pulse } from "./lib/activity"
import { loadOf, type Load } from "./lib/load"
import { fromRecord, laterDecision, type Decision } from "./lib/decision"

/** The main Claude account: Claude Code's usual sign-in on this computer. */
export const MAIN_ACCOUNT = "main"

export type Route =
  | "approvals"
  | "sessions"
  | "workspace"
  | "policy"
  | "audit"
  | "devices"
  | "settings"
  | "first-run"
  | "setup"
  | "guide"
  | "approver"
  | "usage"
  | "dashboard"
  | "chat"
  | "projects"
  | "memory"
  | "prompts"
  | "marketplace"
  /** O39: the MCP servers you build. */
  | "mcp"
  | "doctor"
  | "home"
  /** G24: the task board. */
  | "board"
  /** CH-05: an imported claude.ai chat, read only. */
  | "imported"
  /** O55: the phone's More tab. */
  | "more"

export interface ResolvedView {
  id: string
  sessionId: string
  summary: string
  outcome: string
  at: string
  view?: PendingView
}

/** Something that happened in a session, for Lately on the Dashboard. Kept for this window only. */
export interface Notice {
  id: string
  at: number
  sessionId?: string
  text: string
}
const MAX_NOTICES = 30
let noticeSeq = 0

export interface UsageTotals {
  costUsd: number
  inputTokens: number
  outputTokens: number
  turns: number
}

export interface Usage {
  total?: UsageTotals
  bySession?: Record<string, UsageTotals>
  byProject?: Record<string, UsageTotals>
  byModel?: Record<string, UsageTotals>
  byDay?: Record<string, UsageTotals>
}

export interface State {
  conn: ConnState
  attempt: number
  hasToken: boolean
  sessions: Record<string, SessionInfo>
  pending: Record<string, PendingView>
  resolved: Record<string, ResolvedView>
  health?: Health
  /** Updates to Codehouse itself, from the Host. */
  update?: UpdateStatus
  setUpdate: (u: UpdateStatus) => void
  /** ADR 0091: the runtime for local models, as the Host last said (its download's progress included). */
  localRuntime?: unknown
  usage?: Usage
  expectedOrg?: string
  transcripts: Record<string, Transcript>
  /** Owner, 27 Dec: sessions whose earlier conversation is being read, so the page says so instead of "Nothing yet". */
  historyLoading: Record<string, true>
  /** N33: sessions with earlier messages still to read (scrolling up reads the page before). */
  historyMore: Record<string, true>
  /** What each running session is doing now, for the line under its transcript. */
  activity: Record<string, Activity>
  /** When anything last arrived in each running turn, and its tokens. */
  pulse: Record<string, Pulse>
  /** What each session's processes use now, from its limits helper every few seconds (owner, 1 Nov). */
  load: Record<string, Load>
  /** Each session's terminal pane: what it printed, and whether a command is running. */
  term: Record<string, TermState>
  audit: unknown[]
  /** What happened lately, newest first: Claude told you, turns ended, Extreme runs ended. */
  notices: Notice[]
  /** The account whose sessions the window shows, and that new sessions start on. */
  activeAccount: string
  setActiveAccount: (id: string) => void
  /** How each tool call was decided, by its id (unique across sessions), for the line on its card. */
  decisions: Record<string, Decision>
  addDecisions: (items: Array<{ toolUseId: string; d: Decision }>) => void
  route: Route
  selectedSession?: string
  selectedRequest?: string
  /** A project chosen on the Projects page, for the new chat page to start in. Used once. */
  newChatProject?: string
  /** Ask about code: the code session chosen from its menu, for the new question page. Used once. */
  newChatAbout?: string
  /** CH-05: the imported chat the viewer shows. */
  importedChat?: string
  openImported: (id: string) => void
  /** B22: chats started side by side with the same message, and when, until you keep one. */
  compare?: { ids: string[]; at: number }
  /** G31: an audit record to open when the Audit page next shows, by its number. */
  auditOpen?: number
  /** C-010: a call from a session's timeline to try against the live policy when the Approver page next shows. */
  tryRequest?: { tool: string; text: string; cwd: string }
  theme: "light" | "dark"
  /** No choice of yours is kept, so the window follows the Windows theme as it changes. */
  themeFollows: boolean
  /** The session bar and the activity detail are folded away, in every pane at once (owner, 31 Oct, O3). */
  barFolded: boolean
  setBarFolded: (folded: boolean) => void
  /** What the status line under the session bar shows, in every pane (/statusline). None: no line. */
  statusFields: StatusField[]
  setStatusFields: (fields: StatusField[]) => void
  /** /vim: vim keys in every prompt box. */
  vimOn: boolean
  setVimOn: (on: boolean) => void
  notify: boolean
  /** Requests you have looked at. A new one stays lit on the board until it is in here. */
  seen: Record<string, true>
  /** The help pane on the right. */
  helpOpen: boolean
  setHelpOpen: (open: boolean) => void
  markSeen: (id: string) => void
  /** "auto", a built-in picture id, or "user:<file name>". */
  setupDone: boolean
  handleEvent: (e: ServerEvent) => void
  setRoute: (r: Route) => void
  /** T-020: each session's suggested next prompt, until it works again. */
  suggestions: Record<string, string>
  /** T-002: a folder you opened from a terminal, for the start-session form to take (and clear). */
  startFolder?: string
  openFolder: (path: string | undefined) => void
  /** T-087: a prompt from a codehouse: link, for the next session you start to have in its message box, unsent. */
  linkPrompt?: string
  openLinkPrompt: (prompt: string | undefined) => void
  selectSession: (id: string | undefined) => void
  /** R-473: an ended or failed session the Host no longer has is put away here, as a restart would. */
  forgetSession: (id: string) => void
  /** Sessions shown side by side in the workspace, left to right. At most MAX_PANES. */
  panes: string[]
  /** The pane you last clicked or typed in: a session chosen in the sidebar that is not on screen shows there. */
  focusPane: number
  setFocusPane: (index: number) => void
  /** Slash commands, skills, connectors and plugins each session reported when it started. */
  meta: Record<string, SessionMeta>
  setPane: (index: number, id: string) => void
  openBeside: (id: string) => void
  closePane: (index: number) => void
  selectRequest: (id: string | undefined) => void
  setTheme: (t: "light" | "dark") => void
  /** Forgets your choice and follows the Windows theme from now on. */
  followSystem: () => void
  setNotify: (on: boolean) => void
  setSetupDone: (done: boolean) => void
  addUserText: (
    sessionId: string,
    text: string,
    images?: Picture[],
    /** Sent while Claude works: Claude reads it at its next step. */
    queued?: boolean,
  ) => string
  /** Audit, 18 Dec: a message the Host refused leaves the transcript (by the id addUserText gave it). */
  unsendUserText: (sessionId: string, id: string) => void
  termAppend: (sessionId: string, chunk: TermChunk) => void
  termStarted: (sessionId: string, runId: string) => void
  termClear: (sessionId: string) => void
}

let connection: Connection | CnwConnection | undefined

export const send = (command: ClientCommand, timeoutMs?: number): Promise<Reply> =>
  connection
    ? connection.send(command, timeoutMs)
    : Promise.resolve({
        ok: false,
        error: { code: "disconnected", message: "Not connected to the Host" },
      })

const MAX_AUDIT = 500
const MAX_RESOLVED = 100

/**
 * The page and the panes on screen, kept so the window comes back the same after Codehouse restarts or updates (owner,
 * 30 Oct: nothing lost). Session ids survive a restart, because the Host brings each session back under its own.
 */
const VIEW = "gatehouse.view"
const KEPT_ROUTES: Route[] = [
  "approvals",
  "sessions",
  "workspace",
  "policy",
  "audit",
  "devices",
  "settings",
  "guide",
  "approver",
  "usage",
  "dashboard",
  "projects",
  "memory",
  "prompts",
  "marketplace",
  "mcp",
  "doctor",
  "home",
  "board",
]
/** Sessions side by side at most (owner, 1 Nov: "Up to 4 shown at once"); four sit two by two. */
export const MAX_PANES = 4

/**
 * In Neighbourhood Watch the page shows a computer that is set up already: its setup is that computer's, so the page
 * goes straight to its main screen.
 */
const REMOTE = import.meta.env.VITE_CODEHOUSE_REMOTE === "cnw"

/**
 * Where the window opens: the main screen (owner, 17 Nov: "It should just load into the main screen"), or the page
 * you were on. The start picture is never a stop on the way; an older version's saved "home" opens the main screen.
 */
export const MAIN_ROUTE: Route = "workspace"

function readView(): { route: Route; panes: string[]; selectedSession?: string; focus: number } {
  // O56: an address that names a session (Neighbourhood Watch's fleet view opens /app/?computer=<id>&session=<id>)
  // opens on it, alone; the window's own view is kept for the next time.
  try {
    const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search)
    const asked = params.get("session")
    if (asked && params.get("view") !== "pane" && /^[\w-]{1,100}$/.test(asked)) return { route: "workspace", panes: [], focus: 0, selectedSession: asked }
  } catch {
    // no address to read
  }
  try {
    if (REMOTE || localStorage.getItem("gatehouse.setup") === "done") {
      const v = JSON.parse(localStorage.getItem(VIEW) ?? "null") as Record<string, unknown> | null
      if (v && typeof v === "object") {
        const panes = Array.isArray(v.panes)
          ? v.panes.filter((p): p is string => typeof p === "string").slice(0, MAX_PANES)
          : []
        // Read tolerantly: an older version kept no focus, and a newer one may keep more panes.
        const focus =
          typeof v.focus === "number" &&
          Number.isInteger(v.focus) &&
          v.focus >= 0 &&
          v.focus < panes.length
            ? v.focus
            : 0
        return {
          route: KEPT_ROUTES.includes(v.route as Route) && v.route !== "home" ? (v.route as Route) : MAIN_ROUTE,
          panes,
          focus,
          ...(typeof v.selectedSession === "string" ? { selectedSession: v.selectedSession } : {}),
        }
      }
    }
  } catch {
    // a value from another version, or none
  }
  return { route: MAIN_ROUTE, panes: [], focus: 0 }
}
const startView = readView()
/** The page the window opened on (Home when there is none of yours): the first-run checks take over from it, as they did from Approvals. */
export const START_ROUTE: Route = startView.route

const readFlag = (key: string): boolean => {
  try {
    return localStorage.getItem(key) === "1"
  } catch {
    return false
  }
}
const saveFlag = (key: string, on: boolean): void => {
  try {
    localStorage.setItem(key, on ? "1" : "0")
  } catch {
    // storage blocked: the choice lasts until the window closes
  }
}
const systemTheme = (): "light" | "dark" =>
  typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light"
const hasStoredTheme = (): boolean => {
  const s = localStorage.getItem("gatehouse.theme")
  return s === "light" || s === "dark"
}
const storedTheme = (): "light" | "dark" => {
  const s = localStorage.getItem("gatehouse.theme")
  return s === "light" || s === "dark" ? s : systemTheme()
}

export interface TermChunk {
  stream: "cmd" | "out" | "err" | "note"
  text: string
}
export interface TermState {
  chunks: TermChunk[]
  runId?: string
}
/** The terminal keeps this much of what it printed, per session. */
export const TERM_KEEP = 400_000

function termAdd(t: TermState | undefined, chunk: TermChunk): TermState {
  const chunks = [...(t?.chunks ?? []), chunk]
  let size = chunks.reduce((n, c) => n + c.text.length, 0)
  while (size > TERM_KEEP && chunks.length > 1) size -= (chunks.shift() as TermChunk).text.length
  return { ...t, chunks }
}

export const useStore = create<State>((set, get) => ({
  conn: "connecting",
  attempt: 0,
  hasToken: false,
  sessions: {},
  pending: {},
  resolved: {},
  transcripts: {},
  historyLoading: {},
  historyMore: {},
  suggestions: {},
  activity: {},
  pulse: {},
  load: {},
  term: {},
  audit: [],
  notices: [],
  activeAccount: localStorage.getItem("gatehouse.account") || MAIN_ACCOUNT,
  // Switching shows another account's sessions; nothing on either stops (owner, 30 Oct).
  setActiveAccount: (id) =>
    set((s) => {
      localStorage.setItem("gatehouse.account", id)
      const mine = (sid: string) => (s.sessions[sid]?.account ?? MAIN_ACCOUNT) === id
      const panes = s.panes.filter(mine)
      return {
        activeAccount: id,
        panes,
        selectedSession:
          s.selectedSession && mine(s.selectedSession) ? s.selectedSession : panes[0],
      }
    }),
  decisions: {},
  addDecisions: (items) =>
    set((s) => {
      if (items.length === 0) return s
      const decisions = { ...s.decisions }
      for (const { toolUseId, d } of items)
        decisions[toolUseId] = laterDecision(decisions[toolUseId], d)
      return { decisions }
    }),
  route: startView.route,
  ...(startView.selectedSession ? { selectedSession: startView.selectedSession } : {}),
  theme: storedTheme(),
  themeFollows: !hasStoredTheme(),
  barFolded: readFlag("gatehouse.sessionbar.folded"),
  setBarFolded: (folded) => {
    saveFlag("gatehouse.sessionbar.folded", folded)
    set({ barFolded: folded })
  },
  vimOn: readFlag("gatehouse.vim"),
  setVimOn: (on) => {
    saveFlag("gatehouse.vim", on)
    set({ vimOn: on })
  },
  statusFields: readStatusFields(),
  setStatusFields: (fields) => {
    saveStatusFields(fields)
    set({ statusFields: fields })
  },
  notify: localStorage.getItem("gatehouse.notify") === "1",
  seen: {},
  helpOpen: false,
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  markSeen: (id) => set((s) => (s.seen[id] ? s : { seen: { ...s.seen, [id]: true } })),
  setupDone: REMOTE || localStorage.getItem("gatehouse.setup") === "done",

  setRoute: (route) => set({ route }),
  // T-002: the start-session form, with the folder filled in; nothing starts until you say what to do.
  openFolder: (startFolder) => (startFolder ? set({ startFolder, route: "sessions" }) : set({ startFolder: undefined })),
  openLinkPrompt: (linkPrompt) => (linkPrompt ? set({ linkPrompt, route: "sessions" }) : set({ linkPrompt: undefined })),
  openImported: (importedChat) => set({ importedChat, route: "imported" }),
  forgetSession: (id) =>
    set((s) => {
      if (!s.sessions[id]) return {}
      const sessions = { ...s.sessions }
      delete sessions[id]
      return {
        sessions,
        panes: s.panes.filter((p) => p !== id),
        ...(s.selectedSession === id ? { selectedSession: undefined } : {}),
      }
    }),
  selectSession: (selectedSession) =>
    set((s) => {
      if (selectedSession === undefined) return { selectedSession }
      // On screen already: that pane takes focus. Otherwise it shows in the pane that has focus, as Claude Code does
      // (owner, 1 Nov), or as the only pane when there is none.
      const at = s.panes.indexOf(selectedSession)
      if (at >= 0) return { selectedSession, focusPane: at }
      if (s.panes.length === 0) return { selectedSession, panes: [], focusPane: 0 }
      const focus = Math.min(s.focusPane, s.panes.length - 1)
      const panes = [...s.panes]
      panes[focus] = selectedSession
      return { selectedSession, panes, focusPane: focus }
    }),
  panes: startView.panes,
  focusPane: startView.focus,
  setFocusPane: (index) =>
    set((s) =>
      s.focusPane === index && s.selectedSession === s.panes[index]
        ? {}
        : { focusPane: index, ...(s.panes[index] ? { selectedSession: s.panes[index] } : {}) },
    ),
  meta: {},
  setPane: (index, id) =>
    set((s) => {
      const panes = [...s.panes]
      const at = panes.indexOf(id)
      if (at >= 0 && at !== index) panes[at] = panes[index] ?? id
      panes[index] = id
      return { panes, selectedSession: id, focusPane: index }
    }),
  openBeside: (id) =>
    set((s) => {
      // With nothing split yet, the session on screen is the first pane.
      const base = s.panes.length ? s.panes : s.selectedSession ? [s.selectedSession] : []
      if (base.includes(id))
        return { panes: base, focusPane: base.indexOf(id), selectedSession: id }
      if (base.length >= MAX_PANES) return { panes: base }
      return { panes: [...base, id], focusPane: base.length, selectedSession: id }
    }),
  closePane: (index) =>
    set((s) => {
      const panes = s.panes.filter((_, i) => i !== index)
      const focus = Math.max(
        0,
        Math.min(s.focusPane > index ? s.focusPane - 1 : s.focusPane, panes.length - 1),
      )
      return { panes, selectedSession: panes[focus], focusPane: focus }
    }),
  selectRequest: (selectedRequest) => set({ selectedRequest }),
  setTheme: (theme) => {
    localStorage.setItem("gatehouse.theme", theme)
    set({ theme, themeFollows: false })
  },
  followSystem: () => {
    localStorage.removeItem("gatehouse.theme")
    set({ theme: systemTheme(), themeFollows: true })
  },
  setNotify: (notify) => {
    localStorage.setItem("gatehouse.notify", notify ? "1" : "0")
    set({ notify })
  },
  setUpdate: (update) => set({ update }),
  setSetupDone: (setupDone) => {
    localStorage.setItem("gatehouse.setup", setupDone ? "done" : "")
    set({ setupDone })
  },
  termAppend: (sessionId, chunk) =>
    set((s) => ({ term: { ...s.term, [sessionId]: termAdd(s.term[sessionId], chunk) } })),
  termStarted: (sessionId, runId) =>
    set((s) => ({
      term: { ...s.term, [sessionId]: { chunks: s.term[sessionId]?.chunks ?? [], runId } },
    })),
  termClear: (sessionId) =>
    set((s) => ({
      term: { ...s.term, [sessionId]: { ...s.term[sessionId], chunks: [] } },
    })),
  addUserText: (sessionId, text, images, queued = false) => {
    const id = `u${(get().transcripts[sessionId] ?? emptyTranscript()).seq}`
    set((s) => ({
      transcripts: {
        ...s.transcripts,
        [sessionId]: addUser(s.transcripts[sessionId] ?? emptyTranscript(), text, images, queued),
      },
      // A queued message joins the turn that is running, so what Claude is doing stays on the line.
      ...(queued
        ? {}
        : {
            activity: { ...s.activity, [sessionId]: { phase: "sent" as const, since: Date.now() } },
            pulse: { ...s.pulse, [sessionId]: { last: Date.now(), done: 0, now: 0 } },
          }),
    }))
    return id
  },
  unsendUserText: (sessionId, id) =>
    set((s) => {
      const t = s.transcripts[sessionId]
      if (!t?.items.some((i) => i.id === id)) return {}
      const { [sessionId]: was, ...activity } = s.activity
      return {
        transcripts: { ...s.transcripts, [sessionId]: { ...t, items: t.items.filter((i) => i.id !== id) } },
        // "Sent" no longer holds; anything else the session reported since stays.
        ...(was?.phase === "sent" ? { activity } : {}),
      }
    }),

  handleEvent: (e) => {
    switch (e.type) {
      case "hello": {
        const pending: Record<string, PendingView> = {}
        for (const p of e.pending) pending[p.request.id] = p
        const sessions: Record<string, SessionInfo> = {}
        for (const i of e.sessions) sessions[i.id] = i
        // In Neighbourhood Watch each greeting (the page opening, and every return after a drop) reads each
        // conversation afresh from the computer, so what was missed in a gap is not.
        if (REMOTE) historyAsked.clear()
        if (REMOTE) keepSessions(e.sessions)
        for (const i of e.sessions) loadHistory(i)
        set((s) => ({
          sessions,
          pending,
          health: e.health,
          usage: e.usage as Usage,
          ...(e.expectedOrg !== undefined ? { expectedOrg: e.expectedOrg } : {}),
          selectedRequest:
            s.selectedRequest && pending[s.selectedRequest]
              ? s.selectedRequest
              : firstPending(pending),
        }))
        return
      }
      case "session":
        loadHistory(e.info)
        set((s) => {
          const sessions = { ...s.sessions, [e.info.id]: e.info }
          // A turn that ended, by finishing, an interrupt or an error, is doing nothing any more.
          if (e.info.state === "running" || e.info.state === "waiting" || !s.activity[e.info.id])
            return { sessions }
          const activity = { ...s.activity }
          delete activity[e.info.id]
          const pulse = { ...s.pulse }
          delete pulse[e.info.id]
          return { sessions, activity, pulse }
        })
        return
      case "sdk_message": {
        const meta = readInit(e.message)
        if (meta) set((s) => ({ meta: { ...s.meta, [e.sessionId]: meta } }))
        const was = get().activity[e.sessionId]
        const next = nextActivity(was, e.message, Date.now())
        if (next !== was)
          set((s) => {
            const activity = { ...s.activity }
            if (next) activity[e.sessionId] = next
            else delete activity[e.sessionId]
            return { activity }
          })
        const beat = get().pulse[e.sessionId]
        const nextBeat = nextPulse(beat, e.message, Date.now())
        set((s) => {
          const pulse = { ...s.pulse }
          if (nextBeat) pulse[e.sessionId] = nextBeat
          else delete pulse[e.sessionId]
          return { pulse }
        })
        // T-020: a suggested next prompt, kept for the prompt box (Tab fills it in; it is never sent by itself). Gone once
        // the session works again.
        const kind = (e.message as { type?: unknown } | null)?.type
        if (kind === "prompt_suggestion") {
          const text = (e.message as { suggestion?: unknown }).suggestion
          if (typeof text === "string" && text.trim())
            set((s) => ({ suggestions: { ...s.suggestions, [e.sessionId]: text.trim().slice(0, 2000) } }))
          return
        }
        if ((kind === "assistant" || kind === "user") && get().suggestions[e.sessionId])
          set((s) => {
            const suggestions = { ...s.suggestions }
            delete suggestions[e.sessionId]
            return { suggestions }
          })
        // A partial message changes nothing in the transcript itself.
        if (kind === "stream_event") return
        const done = e.message as {
          type?: unknown
          is_error?: unknown
          subtype?: unknown
          duration_ms?: unknown
        } | null
        if (done?.type === "result") {
          notice(
            e.sessionId,
            done.is_error === true || String(done.subtype ?? "").startsWith("error")
              ? "A turn ended with an error."
              : "A turn finished.",
          )
          finished(e.sessionId, done.duration_ms, get())
          // E-037: a sound too, if switched on, when you are away and the turn took a while.
          void cue(done.is_error === true || String(done.subtype ?? "").startsWith("error") ? "failed" : "finished", done.duration_ms)
        }
        set((s) => ({
          transcripts: {
            ...s.transcripts,
            [e.sessionId]: reduce(s.transcripts[e.sessionId] ?? emptyTranscript(), e.message),
          },
        }))
        return
      }
      case "session_event": {
        if (e.event === "load") {
          const l = loadOf(e.data)
          if (l) set((s) => ({ load: { ...s.load, [e.sessionId]: l } }))
          return
        }
        if (e.event === "queue_empty") {
          queueEmpty(e.sessionId, get())
          return
        }
        // ADR 0088: a session made a link (your yes, or the standing setting) or you said Link: told at once, with Unlink.
        if (e.event === "link_created" && e.data.origin !== "you" && typeof e.data.link === "string") {
          const linkId = e.data.link
          const name = get().sessions[e.sessionId]
          toast(`${name ? (name.title ?? name.project) : "A session"} is now linked to ${String(e.data.other ?? "another session")}: ${String(e.data.purpose || "no purpose given")}`, {
            action: { label: "Unlink", onClick: () => void api("DELETE", `/api/links/${encodeURIComponent(linkId)}?session=${encodeURIComponent(e.sessionId)}`) },
          })
        }
        if (e.event === "decision") {
          const d = decisionOf(e.data)
          if (d) get().addDecisions([d])
          return
        }
        if (e.event === "interrupted") {
          const by =
            e.data.by === "kill-switch" || e.data.by === "plan-limit" || e.data.by === "loop"
              ? e.data.by
              : "you"
          set((s) => ({
            transcripts: {
              ...s.transcripts,
              [e.sessionId]: markStopping(s.transcripts[e.sessionId] ?? emptyTranscript(), by),
            },
          }))
          return
        }
        if (e.event === "watch_done") {
          // E-048: the session you asked to hear about: told once, whatever the notification settings.
          watchDone(e.sessionId, e.data.failed === true, get())
          return
        }
        if (e.event === "task_suggested") {
          // E-031: a side task for later, as a card above the prompt box; nothing starts by itself.
          const sug = suggestionOf(e.data)
          if (sug) useSuggestions.getState().add(e.sessionId, sug)
          return
        }
        if (e.event === "handed_prompt") {
          // O40 (owner, 15 Nov): a prompt an Ask about code chat sent, once you approved it, shows here with where it came from.
          const text = typeof e.data.text === "string" ? e.data.text : ""
          const from = typeof e.data.from === "string" ? e.data.from : "Ask about code"
          const st = get().sessions[e.sessionId]?.state
          set((s) => ({
            transcripts: {
              ...s.transcripts,
              [e.sessionId]: addSystem(s.transcripts[e.sessionId] ?? emptyTranscript(), `The Ask about code chat "${from}" sent this prompt, which you approved:`),
            },
          }))
          if (text) get().addUserText(e.sessionId, text, undefined, st === "running" || st === "waiting")
          return
        }
        if (e.event === "notify_user") {
          const text = typeof e.data.text === "string" ? e.data.text : ""
          const name = get().sessions[e.sessionId]?.project ?? "A session"
          toast(`${name}: ${text}`)
        }
        const line = describeEvent(e.event, e.data)
        if (!line) return
        if (
          e.event === "notify_user" ||
          e.event === "paused" ||
          (e.event === "carry_on_end" && e.data.why !== "done")
        )
          notice(e.sessionId, line)
        set((s) => ({
          transcripts: {
            ...s.transcripts,
            [e.sessionId]: addSystem(s.transcripts[e.sessionId] ?? emptyTranscript(), line),
          },
        }))
        return
      }
      case "approval_request": {
        const v = e.view
        set((s) => ({
          pending: { ...s.pending, [v.request.id]: v },
          selectedRequest: s.selectedRequest ?? v.request.id,
        }))
        announce(v, get())
        return
      }
      case "approval_resolved":
        // Answered here, on the phone or timed out: its notification has nothing left to ask.
        shown.get(e.id)?.close()
        shown.delete(e.id)
        set((s) => {
          const view = s.pending[e.id]
          const { [e.id]: _gone, ...rest } = s.pending
          const resolved = {
            ...s.resolved,
            [e.id]: {
              id: e.id,
              sessionId: e.sessionId,
              summary: e.resolution.summary,
              outcome: e.resolution.outcome,
              at: e.resolution.at,
              ...(view ? { view } : {}),
            },
          }
          const keys = Object.keys(resolved)
          if (keys.length > MAX_RESOLVED) delete resolved[keys[0] as string]
          return {
            pending: rest,
            resolved,
            // Review, 19 Dec: move on to the next request only when you decided it here. Answered elsewhere (the phone,
            // a push, a timeout, CNW), the answered card stays, saying so, so a click meant for it never lands on the
            // next request instead.
            selectedRequest:
              s.selectedRequest === e.id
                ? e.resolution.channel === "desktop"
                  ? (firstPending(rest) ?? e.id)
                  : e.id
                : s.selectedRequest,
          }
        })
        return
      case "phone_status":
        set((s) => {
          const p = s.pending[e.id]
          return p ? { pending: { ...s.pending, [e.id]: { ...p, phone: e.status } } } : s
        })
        return
      case "term_output":
        set((s) => ({
          term: {
            ...s.term,
            [e.sessionId]: termAdd(s.term[e.sessionId], { stream: e.stream, text: e.text }),
          },
        }))
        return
      case "term_exit":
        set((s) => {
          const t = s.term[e.sessionId]
          // An exit that belongs to an older command changes nothing.
          if (t?.runId && t.runId !== e.runId) return {}
          const said =
            e.code === 0
              ? undefined
              : {
                  stream: "note" as const,
                  text: e.code === null ? "Stopped.\n" : `Exit code ${e.code}.\n`,
                }
          const next = said ? termAdd(t, said) : { chunks: t?.chunks ?? [] }
          return { term: { ...s.term, [e.sessionId]: { chunks: next.chunks } } }
        })
        return
      case "audit": {
        set((s) => ({ audit: [e.record, ...s.audit].slice(0, MAX_AUDIT) }))
        const d = fromRecord(e.record)
        if (d) get().addDecisions([d])
        return
      }
      case "usage":
        set({ usage: e.usage as Usage })
        return
      case "health":
        set({ health: e.health })
        return
      case "update":
        set({ update: e.update as UpdateStatus })
        return
      case "local_runtime":
        set({ localRuntime: e.status })
        return
      case "error":
        toast.error(e.message)
        return
      case "reply":
        return
    }
  },
}))

// Owner ask via the interface research (U15): the window follows a Windows theme change while it runs, until you
// choose a theme yourself.
if (typeof matchMedia === "function")
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (useStore.getState().themeFollows) useStore.setState({ theme: systemTheme() })
  })

useStore.subscribe((s, prev) => {
  if (
    s.route === prev.route &&
    s.panes === prev.panes &&
    s.selectedSession === prev.selectedSession &&
    s.focusPane === prev.focusPane
  )
    return
  try {
    localStorage.setItem(
      VIEW,
      JSON.stringify({
        route: s.route,
        panes: s.panes,
        focus: s.focusPane,
        ...(s.selectedSession ? { selectedSession: s.selectedSession } : {}),
      }),
    )
  } catch {
    // storage full or blocked: the view is only a convenience
  }
})
// E-025: the window's taskbar button on Windows, told only when what it shows changes (a count only). Not on the
// Mac, whose Dock keeps its own badge.
let taskbarWas: TaskbarState = TASKBAR_CLEAR
useStore.subscribe((s, prev) => {
  if (isMac() || (s.pending === prev.pending && s.sessions === prev.sessions)) return
  const now = taskbarOf(s)
  for (const m of taskbarMessages(now, taskbarWas)) tellShell(m)
  taskbarWas = now
})
// O54: the session on screen, noted for its side of the sidebar to reopen when you switch back to it.
useStore.subscribe((s, prev) => {
  if (s.route === prev.route && s.panes === prev.panes && s.selectedSession === prev.selectedSession) return
  noteOpen(s.route, s.selectedSession, s.panes, s.sessions)
})

const historyAsked = new Set<string>()

/**
 * In Neighbourhood Watch: the page did not see the conversation as it happened (it opened part way through, or the
 * connection dropped), so each session's whole conversation is read from the computer and replaces what the page had.
 * What was missed is in it, and nothing is shown twice. Read once per greeting from the computer.
 */
/**
 * Owner, 27 Dec: "Frequently when I open CNW it doesn't show any conversation history. And it can take 1-2 mins." A
 * long session's whole conversation, tool output and all, is tens of megabytes through CNW to a phone, and when it took
 * over a minute it was given up and not asked again until the page reconnected. Now the latest REMOTE_RECENT messages,
 * each tool's output cut to REMOTE_TRIM characters (what you and Claude wrote is whole); the page says it is loading;
 * and a read that fails is asked again on the session's next change.
 */
export const REMOTE_RECENT = 400
export const REMOTE_TRIM = 4000
const loading = (id: string, on: boolean) =>
  useStore.setState((s) => {
    const historyLoading = { ...s.historyLoading }
    if (on) historyLoading[id] = true
    else delete historyLoading[id]
    return { historyLoading }
  })
/** Owner, 27 Dec: when a read failed, so it is asked again after a minute, not on every change of a running session. */
const historyFailed = new Map<string, number>()
export const HISTORY_RETRY_MS = 60_000
/**
 * N33 (Everworld R-401, owner FI-108: "Perhaps it just needs the last 100 lines of output and if the user scrolls up
 * then it loads more and more in batches"): a session opens with its newest HISTORY_PAGE messages, and scrolling up to
 * the top reads the page before (loadOlder). A Host from before answers with the whole list, which is shown as it was.
 */
export const HISTORY_PAGE = 100
interface Pages {
  from: string
  cwd: string
  /** Oldest first. */
  raw: unknown[]
  cursor?: string
  trim?: number
  restartNote?: string
}
const pages = new Map<string, Pages>()
const more = (id: string, yes: boolean) =>
  useStore.setState((s) => {
    const historyMore = { ...s.historyMore }
    if (yes) historyMore[id] = true
    else delete historyMore[id]
    return { historyMore }
  })
/** The pages read so far, put before what the session has shown since (in place of what was put there before). */
function showPages(id: string, p: Pages): void {
  let past = emptyTranscript()
  for (const m of p.raw) past = reduceHistory(past, m)
  if (p.restartNote) past = addHistoryNote(past, p.restartNote)
  useStore.setState((s) => {
    const now = s.transcripts[id]
    const live = now ? { ...now, items: now.items.filter((i) => !i.id.startsWith("h")) } : undefined
    return { transcripts: { ...s.transcripts, [id]: withHistory(live, past) } }
  })
  more(id, Boolean(p.cursor))
}
/** A page read back: the newer shape ({ messages, cursor }) or a whole list from a Host from before. */
function pageOf(data: unknown): { messages: unknown[]; cursor?: string } | undefined {
  if (Array.isArray(data)) return { messages: data }
  const d = data as { messages?: unknown; cursor?: unknown } | undefined
  return d && Array.isArray(d.messages) ? { messages: d.messages, ...(typeof d.cursor === "string" ? { cursor: d.cursor } : {}) } : undefined
}
const olderAsked = new Set<string>()
/** N33: reads the page before the earliest shown, when there is one; once at a time for each session. */
export async function loadOlder(id: string): Promise<void> {
  const p = pages.get(id)
  if (!p?.cursor || olderAsked.has(id)) return
  olderAsked.add(id)
  try {
    const r = await send(
      { type: "history_messages", sdkSessionId: p.from, cwd: p.cwd, page: { limit: HISTORY_PAGE, cursor: p.cursor }, ...(p.trim ? { trim: p.trim } : {}) },
      120_000,
    )
    const page = r.ok ? pageOf(r.data) : undefined
    if (!page || pages.get(id) !== p) return
    const next: Pages = { ...p, raw: [...page.messages, ...p.raw] }
    if (page.cursor) next.cursor = page.cursor
    else delete next.cursor
    pages.set(id, next)
    showPages(id, next)
  } finally {
    olderAsked.delete(id)
  }
}

function loadRemoteHistory(info: SessionInfo): void {
  const from = info.sdkSessionId ?? info.historyFrom
  if (!from || historyAsked.has(info.id)) return
  const failed = historyFailed.get(info.id)
  if (failed !== undefined && Date.now() - failed < HISTORY_RETRY_MS) return
  historyAsked.add(info.id)
  loading(info.id, true)
  void send(
    { type: "history_messages", sdkSessionId: from, cwd: info.cwd, recent: REMOTE_RECENT, trim: REMOTE_TRIM, page: { limit: HISTORY_PAGE } },
    120_000,
  ).then((r) => {
    loading(info.id, false)
    const page = r.ok ? pageOf(r.data) : undefined
    if (!page) {
      historyAsked.delete(info.id)
      historyFailed.set(info.id, Date.now())
      return
    }
    historyFailed.delete(info.id)
    // Through CNW what the page had is replaced (it may have missed some): what was missed is in what was read.
    useStore.setState((s) => {
      const t = s.transcripts[info.id]
      return t ? { transcripts: { ...s.transcripts, [info.id]: { ...t, items: [] } } } : {}
    })
    const p: Pages = {
      from,
      cwd: info.cwd,
      raw: page.messages,
      trim: REMOTE_TRIM,
      ...(page.cursor ? { cursor: page.cursor } : {}),
      ...(info.restarted ? { restartNote: restartLine(info) } : {}),
    }
    pages.set(info.id, p)
    showPages(info.id, p)
  })
}
/**
 * A session that carries on an earlier conversation (Resume, Fork, or after a restart) shows what was said there,
 * read once through the Host, with a line when a restart cut a turn off.
 */
function loadHistory(info: SessionInfo): void {
  if (REMOTE) return loadRemoteHistory(info)
  if (!info.historyFrom || historyAsked.has(info.id)) return
  historyAsked.add(info.id)
  // Started again under the same id while this window was open (Force stop): what was said is on screen already.
  const shown = useStore.getState().transcripts[info.id]
  // A fork (Retry, Edit) shows your message at once; its earlier conversation still comes before it.
  if (shown?.items.length && !info.historyUntil) {
    if (info.restarted)
      useStore.setState((s) => ({
        transcripts: { ...s.transcripts, [info.id]: addSystem(shown, restartLine(info)) },
      }))
    return
  }
  // N33: a page from the end, with the page before read on scrolling up. A fork (Retry, Edit) is read whole, since it
  // stops at a message that may be anywhere in the conversation it came from.
  if (!info.historyUntil) {
    const from = info.historyFrom
    void send({ type: "history_messages", sdkSessionId: from, cwd: info.cwd, page: { limit: HISTORY_PAGE } }, 60_000).then((r) => {
      const page = r.ok ? pageOf(r.data) : undefined
      if (!page) return
      const p: Pages = { from, cwd: info.cwd, raw: page.messages, ...(page.cursor ? { cursor: page.cursor } : {}), ...(info.restarted ? { restartNote: restartLine(info) } : {}) }
      pages.set(info.id, p)
      showPages(info.id, p)
    })
    return
  }
  void send(
    { type: "history_messages", sdkSessionId: info.historyFrom, cwd: info.cwd },
    60_000,
  ).then((r) => {
    if (!r.ok || !Array.isArray(r.data)) return
    let past = emptyTranscript()
    for (const m of r.data as unknown[]) {
      past = reduceHistory(past, m)
      // A fork carries on from this message: what came after it belongs to the version left behind.
      if (info.historyUntil && (m as { uuid?: unknown }).uuid === info.historyUntil) break
    }
    if (info.restarted) past = addHistoryNote(past, restartLine(info))
    useStore.setState((s) => ({
      transcripts: { ...s.transcripts, [info.id]: withHistory(s.transcripts[info.id], past) },
    }))
  })
}

/** Adds to Lately, newest first, naming the session. */
function notice(sessionId: string, text: string): void {
  const s = useStore.getState().sessions[sessionId]
  const name = s ? (s.title ?? s.project) : "A session"
  useStore.setState((st) => ({
    notices: [
      { id: `n${++noticeSeq}`, at: Date.now(), sessionId, text: `${name}: ${text}` },
      ...st.notices,
    ].slice(0, MAX_NOTICES),
  }))
}

/** Why a session started again under its own id, for the line in its transcript. */
function restartLine(info: SessionInfo): string {
  if (info.restarted?.forced)
    return "You force-stopped this session. It started again on the same conversation: send a message to carry on."
  if (info.restarted?.crashed)
    return "Claude Code stopped suddenly while working, so Codehouse started it again on the same conversation."
  if (info.restarted?.addedDir)
    return `You added the folder ${info.restarted.addedDir}, so the session started again on the same conversation. It can work there too, under your rules.`
  return info.restarted?.wasRunning
    ? "Codehouse restarted while Claude was working, so that turn stopped. Send a message to carry on."
    : "Codehouse restarted. This session carries on from here."
}

/** A decision event from the Host: the verdict, never the input. */
function decisionOf(data: Record<string, unknown>): { toolUseId: string; d: Decision } | undefined {
  if (typeof data.toolUseId !== "string" || typeof data.outcome !== "string") return undefined
  return {
    toolUseId: data.toolUseId,
    d: {
      outcome: data.outcome as Decision["outcome"],
      decidedBy: (typeof data.decidedBy === "string"
        ? data.decidedBy
        : "rules") as Decision["decidedBy"],
      ruleId: typeof data.ruleId === "string" ? data.ruleId : "",
      reason: typeof data.reason === "string" ? data.reason : "",
      risk: typeof data.risk === "number" ? data.risk : 0,
      at: Date.now(),
    },
  }
}

/** A plain line for the transcript, or nothing for events that are only noise. */
export function describeEvent(event: string, data: Record<string, unknown>): string | undefined {
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined)
  switch (event) {
    case "notification": {
      const said = str(data.message) ?? str(data.title)
      // Persona round, 20 Dec: Claude Code's "Claude needs your permission to use PowerShell" stayed in the transcript
      // after you answered, reading as if it still waited. The request's own card says it while it waits.
      return said && /^Claude needs your permission to use /i.test(said) ? undefined : said
    }
    case "notify_user":
      return `Claude told you: ${str(data.text) ?? ""}`
    case "subagent_start":
      return `Subagent started${str(data.agent_type) ? `: ${str(data.agent_type)}` : ""}`
    case "subagent_stop":
      return "Subagent finished"
    case "repeat_run":
      return `Repeating your prompt, run ${String(data.run)} of ${String(data.of)}: ${str(data.prompt) ?? ""}`
    case "repeat_end":
      return `Stopped repeating your prompt after ${String(data.done)} of ${String(data.max)} runs: ${str(data.why) ?? "it ended"}.`
    case "carry_on":
      if (data.crashed === true) return "It carries on where it was."
      return data.restart === true
        ? "Codehouse restarted while this session was working, so it carries on where it was."
        : `Max approval: carrying on by itself, turn ${String(data.turn)}${typeof data.of === "number" ? ` of ${data.of}` : ""}.`
    // ADR 0088: linked sessions.
    case "link_created":
      return `Linked to ${str(data.other) ?? "another session"}${str(data.purpose) ? `: ${str(data.purpose)}` : ""}${data.origin === "consent" ? " (you said yes)" : data.origin === "standing" ? " (sessions may link themselves)" : data.origin === "suggestion" ? " (you said Link)" : ""}.`
    case "linked_message": {
      const refs = Array.isArray(data.refs) ? data.refs.filter((x): x is string => typeof x === "string") : []
      return `From linked session ${str(data.from) ?? ""}: ${refs.join(", ")}${data.held ? ", held until this turn ended" : ""}.`
    }
    case "link_waiting":
      return `${str(data.other) ?? "The linked session"} is closed: ${String(data.count ?? 1)} message(s) wait on the link until it opens.`
    case "carry_on_waiting":
      // Owner, 8 Dec: a session waiting on a background task is not told to carry on again and again.
      return `Max approval: waiting for ${Number(data.tasks) === 1 ? "a background task" : `${String(data.tasks)} background tasks`} to finish before carrying on (at most 30 minutes).`
    case "paused":
      if (data.reason === "spend")
        return "Paused: today's extra spending beyond your plan reached the most Settings allows a day. It starts again by itself tomorrow."
      return `Paused: the plan's 5-hour limit reached ${Math.round(Number(data.percent ?? 0))}%. It starts again by itself when the limit resets.`
    case "heartbeat_missed":
      return `Paused: nothing was heard from you for ${String(data.minutes)} minutes, the dead-man timer. Start it again when you are back.`
    case "writing_flagged": {
      // E-086: what an agent wrote breaks the writing rules; flagged, never rewritten.
      const problems = Array.isArray(data.problems) ? data.problems.filter((p): p is string => typeof p === "string") : []
      return `Writing rules: the ${str(data.where) ?? "text"} ${problems.slice(0, 5).join("; ")}.`
    }
    case "tripwire_tripped":
      // E-018: a planted decoy credential was touched; the call was denied and the session paused.
      return `Tripwire: ${str(data.reason) ?? "the session touched a decoy credential"} The call was denied and the session paused.`
    case "storm_paused":
      // E-017: the storm brake: one summary of what was asked, in place of a stream of cards.
      return str(data.words) ?? "This session sent you many requests in a short time, so Codehouse paused it."
    case "worktree_setup": {
      // E-012: what setting up the new worktree did, a line each (files copied, your Setup actions run).
      const lines = Array.isArray(data.lines) ? data.lines.filter((l): l is string => typeof l === "string") : []
      return `Worktree set up: ${lines.slice(0, 8).join(" ")}`
    }
    case "cost_anomaly":
      // E-035: spending well above the project's usual rate; a notice only, nothing was stopped.
      return str(data.line) ?? "This session is spending well above this project's usual rate."
    case "branch_behind":
      // E-024: a clean worktree branch whose base moved on; nothing was rebased.
      return str(data.line) ?? "This worktree's branch is behind the branch it came from."
    case "merge_conflict_ahead":
      // E-051: found by trying the merge in git's object store; nothing was merged.
      return `Merge conflict ahead: ${str(data.line) ?? ""} Nothing has been merged; sort it out before merging back.`
    case "remember_refused":
      // D-015: allowed this once, but not remembered, and why.
      return `Not remembered: ${str(data.why) ?? ""}`
    case "claim_checked": {
      // D-009: a claim that the work is done, stamped.
      const word = data.outcome === "verified" ? "Verified" : data.outcome === "contradicted" ? "Contradicted" : "Unverified"
      return `${word}: "${str(data.quote) ?? ""}" (${str(data.why) ?? ""}).`
    }
    case "counterexample_pinned":
      return `A counterexample is pinned as a locked regression test: ${str(data.file) ?? ""}.`
    case "heldout_result":
      // D-002: the counts only; the names and the output stay in the desktop's Details panel.
      return str(data.line)
    case "tests_weakened":
      // D-001: Extreme approval approved a change that weakens the tests; the session says so.
      return `Tests weakened, approved by Max approval: ${str(data.reason) ?? "a change weakens the tests"} Claims that the work is done are not verified while this stands.`
    case "bypass_ended":
      return data.why === "time"
        ? "The time you gave the bypass ran out, so the limits in Settings apply to this session again."
        : data.why === "reset"
          ? "The limit has reset, so the bypass is no longer needed and has ended."
          : `The bypass reached the most you allowed it to spend (${Number(data.spentUsd ?? 0).toFixed(2)}), so the limits in Settings apply to this session again.`
    case "resumed":
      return data.by === "you"
        ? "You started this session again."
        : "The plan's limit reset, so this session started again."
    case "carry_on_end": {
      const why: Record<string, string> = {
        done: "the build queue is empty",
        goal: "the goal's check passed",
        turns: `it took ${String(data.turns)} turns by itself, the most allowed after one message`,
        spend: `it spent $${Number(data.spentUsd ?? 0).toFixed(2)} since your last message, the most allowed`,
        stopped: "you stopped it",
        error: "a turn ended with an error",
        stalled: "its last two turns did no work, so nothing seems left to do",
        repeating: "its last three replies said much the same, so it is probably waiting for something only you can do",
      }
      const limit = data.why === "turns" || data.why === "spend"
      return `Stopped carrying on: ${why[String(data.why)] ?? "it was told to"}.${limit ? " Send a message to carry on, or raise the limit in Settings, Max approval." : ""}`
    }
    default:
      return undefined
  }
}

function firstPending(p: Record<string, PendingView>): string | undefined {
  return Object.values(p).sort((a, b) => a.request.createdAt.localeCompare(b.request.createdAt))[0]
    ?.request.id
}

/** The notifications on screen, by request, so each goes when its request is decided. */
const shown = new Map<string, Notification>()

/** Tells the user without moving focus: a toast always, a browser notification only if they turned it on. */
/**
 * A session says its build queue is empty (owner, 3 Nov): a toast, a line in Notices and, when notifications are on,
 * one from Windows, which opens the session. Only the session's name goes in it, as for a request.
 */
/**
 * A reply that took a while finished while you were elsewhere (owner, 4 Nov, after Claude's desktop app): a Windows
 * notification, when notifications and this kind are on. Only the session's name goes in it.
 */
function finished(sessionId: string, durationMs: unknown, s: State): void {
  // E-091: not urgent, so it waits while you share your screen.
  if (holdNotice("a session finished")) return
  if (!s.notify || !readKinds().completions) return
  if (typeof document === "undefined" || !worthTelling(durationMs, document.hasFocus())) return
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return
  const info = s.sessions[sessionId]
  const name = info ? (info.title ?? info.project) : "A session"
  const n = new Notification("Codehouse", {
    body: `${name}: Claude has finished`,
    tag: `done-${sessionId}`,
  })
  n.onclick = () => {
    window.focus()
    const st = useStore.getState()
    st.selectSession(sessionId)
    st.setRoute("workspace")
    n.close()
  }
}

/**
 * E-048: the session you asked to hear about ended its turn: a toast, the window's attention and, where the browser
 * may, a notification, whatever the notification settings. Only the session's name goes in it.
 */
function watchDone(sessionId: string, failed: boolean, s: State): void {
  if (holdNotice("a watched session finished")) return
  const info = s.sessions[sessionId]
  const name = info ? (info.title ?? info.project) : "A session"
  const text = failed ? `${name}: the turn ended with an error` : `${name}: Claude has finished`
  const open = () => {
    const st = useStore.getState()
    st.selectSession(sessionId)
    st.setRoute("workspace")
  }
  notice(sessionId, failed ? "the turn you asked to hear about ended with an error." : "the turn you asked to hear about has finished.")
  toast(text, { action: { label: "Open", onClick: open } })
  tellShell("attention")
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return
  const n = new Notification("Codehouse", { body: text, tag: `watch-${sessionId}` })
  n.onclick = () => {
    window.focus()
    open()
    n.close()
  }
}

function queueEmpty(sessionId: string, s: State): void {
  if (holdNotice("a queue emptied")) return
  const info = s.sessions[sessionId]
  const name = info ? (info.title ?? info.project) : "A session"
  const open = () => {
    const st = useStore.getState()
    st.selectSession(sessionId)
    st.setRoute("workspace")
  }
  notice(sessionId, "the build queue is empty.")
  toast(`${name}: the build queue is empty`, { action: { label: "Open", onClick: open } })
  tellShell("attention")
  if (
    s.notify &&
    readKinds().queueEmpty &&
    typeof Notification !== "undefined" &&
    Notification.permission === "granted"
  ) {
    const n = new Notification("Codehouse", {
      body: `${name}: the build queue is empty`,
      tag: `queue-${sessionId}`,
    })
    n.onclick = () => {
      window.focus()
      open()
      n.close()
    }
  }
}

function announce(v: PendingView, s: State): void {
  tellShell("attention")
  // E-037: and a sound, if switched on.
  void cue("needs-you")
  const project = v.request.project
  const what =
    v.request.kind === "question"
      ? "A question"
      : v.request.kind === "plan"
        ? "A plan"
        : "An action"
  // O34: a chat's offer to its code session says who offers it, to whom, its first line and why (redacted copy).
  const offer = readOffer(v.request.toolName, v.request.input)
  const offered = offer
    ? offerSummary(offer, offerNames(v.request.sessionId, s.sessions))
    : v.request.verdict.ruleId === "secret-exception"
      ? // ADR 0086: the exception and the files, to decide here on the desktop.
        v.request.verdict.reason
      : undefined
  toast(offered ?? `${what} in ${project} needs you`, {
    action: { label: "Open", onClick: () => useStore.getState().selectRequest(v.request.id) },
  })
  if (
    s.notify &&
    readKinds().requests &&
    typeof Notification !== "undefined" &&
    Notification.permission === "granted"
  ) {
    // Detail stays out of the notification: it can show on a locked screen or be mirrored.
    const n = new Notification("Codehouse", {
      body: offered ?? `${what} needs your decision`,
      tag: v.request.id,
    })
    shown.set(v.request.id, n)
    n.onclick = () => {
      window.focus()
      const st = useStore.getState()
      st.selectRequest(v.request.id)
      st.setRoute("approvals")
      if (!st.pending[v.request.id]) toast("That request was already decided.", { id: "stale" })
      n.close()
    }
  }
}

/** How long the last sessions seen through CNW are shown before the greeting, at most. */
export const LAST_SESSIONS_MS = 60 * 60_000
const lastKey = (computer: string) => `cnw.sessions.${computer}`

/**
 * The sessions the page last saw of a computer through CNW, kept on this device (localStorage, as a phone's PWA can lose
 * sessionStorage when iOS ends it in the background) for an hour, to show at once on the next open. Only what the page
 * already showed; anything unreadable is nothing.
 */
export function lastSessions(computer: string, now = Date.now()): Record<string, SessionInfo> {
  try {
    const v = JSON.parse(localStorage.getItem(lastKey(computer)) ?? "null") as { at?: number; sessions?: SessionInfo[] } | null
    if (!v || typeof v.at !== "number" || now - v.at > LAST_SESSIONS_MS || !Array.isArray(v.sessions)) return {}
    return Object.fromEntries(v.sessions.filter((s) => s && typeof s.id === "string").map((s) => [s.id, s]))
  } catch {
    return {}
  }
}

function keepSessions(sessions: SessionInfo[]): void {
  const computer = cnwComputer()
  if (!computer) return
  try {
    localStorage.setItem(lastKey(computer), JSON.stringify({ at: Date.now(), sessions }))
  } catch {
    // storage full or refused: the next open waits for the greeting, as before
  }
}

export function startConnection(): boolean {
  // O41: served by Neighbourhood Watch, the page talks to the computer chosen there, signed in by CNW's cookie.
  const computer = cnwComputer()
  if (computer) {
    // Owner, 2 Jan 2027: the last sessions this page saw of the computer show at once, while the computer's greeting is
    // on its way (seconds through CNW); the banner still says it is catching up, and the greeting replaces them.
    useStore.setState({ hasToken: true, sessions: lastSessions(computer) })
    connection = new CnwConnection(
      computer,
      (e) => useStore.getState().handleEvent(e),
      (conn, attempt) => useStore.setState({ conn, attempt }),
    )
    connection.start()
    return true
  }
  const token = takeToken()
  if (!token) return false
  useStore.setState({ hasToken: true })
  connection = new Connection(
    token,
    (e) => useStore.getState().handleEvent(e),
    (conn, attempt) => useStore.setState({ conn, attempt }),
  )
  connection.start()
  return true
}

/** Oldest first, except that what you chose on the phone to decide at your desk comes first (E-036). */
export const pendingList = (s: Pick<State, "pending">): PendingView[] =>
  Object.values(s.pending).sort(
    (a, b) => Number(b.phone === "desk") - Number(a.phone === "desk") || a.request.createdAt.localeCompare(b.request.createdAt),
  )

/** Selectors that build a new array each call must not go straight into useStore (zustand 5 would re-render for ever). */
export function usePending(): PendingView[] {
  const pending = useStore((s) => s.pending)
  return useMemo(() => pendingList({ pending }), [pending])
}

/** The sessions of the account the window shows. Approvals from every account stay on Approvals. */
export function useSessionList(): SessionInfo[] {
  const sessions = useStore((s) => s.sessions)
  const account = useStore((s) => s.activeAccount)
  return useMemo(
    () => Object.values(sessions).filter((x) => (x.account ?? MAIN_ACCOUNT) === account),
    [sessions, account],
  )
}

/**
 * N35 (Everworld R-442, owner FI-128: "lets get HQ sorting out a single session on the codehouse view and under that are
 * multiple sessions that it needs including code house but they are viewable only in the Panel of that main session"):
 * the sessions the main list, the tabs and the boards show: everything but those Everworld HQ manages, whose programme
 * session stays as their one row. Approvals from them still reach you (Needs you is not filtered).
 */
export function useMainSessionList(): SessionInfo[] {
  const all = useSessionList()
  return useMemo(() => all.filter((s) => !isHqPanelSession(s)), [all])
}

/** N35: shown only in the programme session's HQ-managed sessions panel. */
export function isHqPanelSession(s: { hq?: string }): boolean {
  // R-497 (owner FI-157): worker runs and acquired businesses only; the founder's own sessions stay in the main list.
  return hqManagedAway(s.hq)
}

/** N35: the sessions in the programme session's panel, newest activity first. */
export function useHqSessions(): SessionInfo[] {
  const all = useSessionList()
  return useMemo(() => all.filter(isHqPanelSession), [all])
}

/** The account new sessions start on, as the Host wants it: nothing for the main one. */
export function accountForNew(): { account?: string } {
  const a = useStore.getState().activeAccount
  return a && a !== MAIN_ACCOUNT ? { account: a } : {}
}

export function usePendingCount(): number {
  return useStore((s) => Object.keys(s.pending).length)
}
