import { useSyncExternalStore } from "react"
import { toast } from "sonner"
import { useStore } from "../store"
import { fromNotification } from "./notify-mac"
import { inShell, onShell, tellShell } from "./shell"
import { readPromptLink } from "./prompt-link"
import { readJumpList, readMenuAction, runMenuAction } from "./jumpList"

/**
 * The quick prompt's shortcut (W1-15). The window registers it with Windows and says how that went: taken, it keeps
 * the one before and offers three free ones. Only one the window accepted is kept, in this window's storage.
 */
const KEY = "gatehouse.quickHotkey"
export const DEFAULT_HOTKEY = "Ctrl+Alt+Space"

export type HotkeyState =
  | { kind: "unknown" }
  | { kind: "ok"; text: string }
  | { kind: "off" }
  | { kind: "bad"; error: string }
  | { kind: "clash"; text: string; alternatives: string[] }

let state: HotkeyState = { kind: "unknown" }
/** T-137: the shortcut with Shift added, which opens the quick prompt with the window you were in pictured. */
let snap: string | undefined
const subs = new Set<() => void>()

export function savedHotkey(): string {
  try {
    return localStorage.getItem(KEY) ?? DEFAULT_HOTKEY
  } catch {
    return DEFAULT_HOTKEY
  }
}

function keep(text: string) {
  try {
    localStorage.setItem(KEY, text)
  } catch {
    // storage blocked: the shortcut lasts until Codehouse closes
  }
}

/** What the window said about a shortcut, or undefined for a message about something else. */
export function readHotkeyReply(m: string): HotkeyState | undefined {
  if (m === "hotkey-off") return { kind: "off" }
  if (m.startsWith("hotkey-ok:")) return { kind: "ok", text: m.slice(10) }
  if (m.startsWith("hotkey-bad:")) return { kind: "bad", error: m.slice(11) }
  if (m.startsWith("hotkey-clash:")) {
    const [text = "", ...alternatives] = m.slice(13).split("|")
    return { kind: "clash", text, alternatives: alternatives.filter(Boolean) }
  }
  return undefined
}

/** Asks the window for this shortcut, or for none with an empty text. */
export function chooseHotkey(text: string): void {
  tellShell(`hotkey:${text.trim()}`)
}

/**
 * The main window, once: tells the window the saved shortcut, and listens for its answers and for what the quick
 * prompt sent, which it shows (your words, and the session they went to).
 */
export function startShell(): () => void {
  if (!inShell()) return () => undefined
  const off = onShell((m) => {
    if (m.startsWith("hotkey-snap:") || m === "hotkey-snap-none") {
      snap = m === "hotkey-snap-none" ? undefined : m.slice(12)
      subs.forEach((f) => f())
      return
    }
    const s = readHotkeyReply(m)
    if (s) {
      if (s.kind === "ok") keep(s.text)
      if (s.kind === "off") keep("")
      state = s
      subs.forEach((f) => f())
      return
    }
    // B16: a session's own window closed, so the session goes back into the main window, beside what is there.
    if (m.startsWith("popin:")) {
      const id = m.slice(6)
      const st = useStore.getState()
      if (!st.sessions[id]) return
      if (!st.panes.includes(id)) st.openBeside(id)
      return
    }
    // E-041: an item of the taskbar button's jump list, or the Dock icon's menu.
    const menu = readMenuAction(m)
    if (menu) return runMenuAction(menu)
    // T-002: a folder opened from a terminal (Codehouse.exe <folder>): the start-session form, with it filled in.
    if (m.startsWith("open-folder:")) {
      const folder = m.slice(12).trim()
      if (folder && folder.length <= 1000 && !/[\r\n]/.test(folder)) useStore.getState().openFolder(folder)
      return
    }
    // T-087: a codehouse: link: a draft for the next session you start, never sent; hidden characters taken out.
    if (m.startsWith("open-link:")) {
      const link = readPromptLink(m.slice(10))
      if ("error" in link) {
        toast.error(link.error, { id: "link" })
        return
      }
      useStore.getState().openLinkPrompt(link.prompt)
      const notes = [
        link.removed.length ? `${link.removed.length} character${link.removed.length === 1 ? "" : "s"} you could not see (${link.removed.join(", ")}) were taken out.` : "",
        link.ignored.length ? `It also named ${link.ignored.join(", ")}, which a link cannot set.` : "",
      ].filter(Boolean)
      if (notes.length) toast.warning(`A link gave you a prompt. ${notes.join(" ")}`, { id: "link" })
      return
    }
    // T-005: something dropped on the sidebar that is not a folder.
    if (m === "drop-not-folder") {
      toast("Drop a folder to open it as a project; a file cannot be one.", { id: "drop" })
      return
    }
    // Mac fork: Deny or Allow once from the Mac's notification of a request (notify-mac.ts).
    if (fromNotification(m)) return
    // Mac fork: a request opened from the wing beside the notch (NotchMac.tsx), on Approvals.
    if (m.startsWith("open-request:")) {
      const st = useStore.getState()
      if (!st.pending[m.slice(13)]) return
      st.selectRequest(m.slice(13))
      st.setRoute("approvals")
      return
    }
    if (m.startsWith("open-session:")) {
      try {
        const sent = JSON.parse(m.slice(13)) as { session?: unknown; text?: unknown }
        if (typeof sent.session !== "string" || typeof sent.text !== "string") return
        const st = useStore.getState()
        st.addUserText(sent.session, sent.text)
        st.selectSession(sent.session)
        st.setRoute("workspace")
      } catch {
        // not a message this version understands
      }
    }
  })
  chooseHotkey(savedHotkey())
  // Mac fork: the window holds a folder from the Finder until the page listens (Windows ignores this).
  tellShell("shell-ready")
  // E-041: the jump list's recent folders and launch profiles, five seconds after start (out of the way of starting)
  // and every ten minutes.
  const jump = () => void readJumpList().then(tellShell, () => undefined)
  const first = setTimeout(jump, 5000)
  const every = setInterval(jump, 10 * 60_000)
  return () => {
    clearTimeout(first)
    clearInterval(every)
    off()
  }
}

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}
export const useHotkeyState = () => useSyncExternalStore(subscribe, () => state)
export const useSnapHotkey = () => useSyncExternalStore(subscribe, () => snap)
