import { toast } from "sonner"
import { pendingList, send, useStore } from "../store"
import { listProfiles, type LaunchProfile } from "./launchProfiles"

/**
 * E-041: the taskbar button's jump list on Windows and the Dock icon's menu on the Mac. The page sends the window its
 * recent folders and launch profiles; the window's menu items come back as "menu:" actions: New session, Open the next
 * decision, Pause every session (each working session interrupted, after you confirm), and a launch profile. None of
 * them can allow anything.
 */

export interface JumpFolder {
  cwd: string
  name: string
}

const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80)

/** The "jumplist:" message: lines of kind, value and name, separated by tabs; eight of each at most. */
export function jumpListMessage(folders: JumpFolder[], profiles: Array<Pick<LaunchProfile, "id" | "name">>): `jumplist:${string}` {
  const lines = [
    ...folders
      .filter((f) => f.cwd && !/[\t\r\n"]/.test(f.cwd))
      .slice(0, 8)
      .map((f) => `folder\t${f.cwd}\t${clean(f.name) || f.cwd}`),
    ...profiles
      .filter((p) => /^[A-Za-z0-9_-]{1,64}$/.test(p.id))
      .slice(0, 8)
      .map((p) => `profile\t${p.id}\t${clean(p.name) || "Launch profile"}`),
  ]
  return `jumplist:${lines.join("\n")}`
}

export type MenuAction = { kind: "new" } | { kind: "next" } | { kind: "pause" } | { kind: "profile"; id: string }

/** A "menu:" message from the window, or undefined. */
export function readMenuAction(m: string): MenuAction | undefined {
  if (!m.startsWith("menu:")) return undefined
  const a = m.slice(5)
  if (a === "new" || a === "next" || a === "pause") return { kind: a }
  const id = /^profile:([A-Za-z0-9_-]{1,64})$/.exec(a)?.[1]
  return id ? { kind: "profile", id } : undefined
}

/** A profile the menu asked for, for the launch profiles list to start (or to ask for its blanks). */
let wanted: string | undefined
const listeners = new Set<() => void>()
export function takeWantedProfile(): string | undefined {
  const w = wanted
  wanted = undefined
  return w
}
export function onWantedProfile(f: () => void): () => void {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** Does what a menu item asked. */
export function runMenuAction(a: MenuAction): void {
  const st = useStore.getState()
  if (a.kind === "new") return st.setRoute("sessions")
  if (a.kind === "next") {
    const next = pendingList(st)[0]
    if (next) st.selectRequest(next.request.id)
    else toast("Nothing is waiting for you.", { id: "menu" })
    return st.setRoute("approvals")
  }
  if (a.kind === "profile") {
    wanted = a.id
    st.setRoute("sessions")
    listeners.forEach((f) => f())
    return
  }
  const working = Object.values(st.sessions).filter((s) => s.state === "running")
  if (!working.length) return void toast("No session is working.", { id: "menu" })
  toast(`Interrupt the ${working.length === 1 ? "session" : `${working.length} sessions`} working now?`, {
    id: "menu",
    duration: 15_000,
    action: {
      label: "Interrupt",
      onClick: () => {
        for (const s of working) void send({ type: "interrupt", sessionId: s.id })
      },
    },
  })
}

/** The recent folders (from the conversations' history) and launch profiles, read for the menu. */
export async function readJumpList(): Promise<`jumplist:${string}`> {
  const [history, profiles] = await Promise.all([send({ type: "list_history" }), listProfiles()])
  const seen = new Set<string>()
  const folders: JumpFolder[] = []
  const past = history.ok && Array.isArray(history.data) ? (history.data as Array<{ cwd?: string; lastModified?: number; meta?: { archived?: boolean } }>) : []
  for (const s of [...past].sort((x, y) => (y.lastModified ?? 0) - (x.lastModified ?? 0))) {
    if (!s.cwd || s.meta?.archived) continue
    const key = s.cwd.replace(/[\\/]+$/, "").toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    folders.push({ cwd: s.cwd, name: s.cwd.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? s.cwd })
  }
  return jumpListMessage(folders, profiles.ok && profiles.data ? profiles.data.profiles : [])
}
