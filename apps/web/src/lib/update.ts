import { toast } from "sonner"
import { useStore } from "../store"
import { api, cnwPost } from "./api"
import { cnwComputer } from "./cnwConnection"

/** What the Host says about updates (apps/host/src/update/service.ts). */
export interface UpdateStatus {
  current: string
  kind: "release" | "source"
  canInstall: boolean
  why?: string
  previous?: string
  settings: {
    checkEveryMinutes: number
    downloadInBackground: boolean
    skipped: string[]
    /** FI-015: install by itself at a quiet moment, inside autoWindow when set. Absent from older Hosts. */
    autoInstall?: boolean
    autoWindow?: { start: string; end: string }
  }
  /** FI-022 (R-312): an automatic update is coming: this version, at or after this moment. */
  autoNotice?: { version: string; dueAt: string }
  where: string
  tokenSet: boolean
  checking: boolean
  lastCheck?: string
  nextCheck?: string
  checkError?: string
  latest?: { version: string; notes: string; publishedAt?: string }
  available: boolean
  phase: "idle" | "preparing" | "ready" | "applying" | "failed"
  progress?: { step: string; done: number; total: number; label: string }
  error?: string
  ready?: string
  applyWhenReady?: string
  /** E-098: the last rehearsal of a version before switching to it (an older Host sends none). */
  rehearsal?: { version: string; state: "passed" | "failed" | "skipped"; why: string }
  lastResult?: {
    ok: boolean
    mode?: string
    from?: string
    to?: string
    reason?: string
    at?: string
  }
  /** This copy arrived by an update route for installs made before a rename and is moving into its own folder. */
  moveOver?: { phase: "waiting" | "preparing" | "applying" | "failed"; error?: string }
}

/** What the move into Codehouse's own folder is doing, in words. */
export function moveOverLine(m: NonNullable<UpdateStatus["moveOver"]>): string {
  if (m.phase === "failed")
    return `Codehouse could not finish moving into its own folder: ${m.error ?? "the installer did not finish."} Your data and sessions are safe.`
  if (m.phase === "applying")
    return "Codehouse is moving into its own folder. It closes and opens again by itself in a minute."
  return "Codehouse is finishing its update: it moves into its own folder, then opens again by itself. Your data and sessions stay as they are."
}

export const INTERVALS = [
  { value: 15, label: "Every 15 minutes" },
  { value: 30, label: "Every 30 minutes" },
  { value: 60, label: "Every hour" },
  { value: 240, label: "Every 4 hours" },
  { value: 1440, label: "Once a day" },
  { value: 0, label: "Never (check by hand)" },
] as const

/** Calls an update route and keeps the store's copy current. Says what went wrong, with the status. */
export async function updateCall(
  method: "GET" | "POST" | "PUT" | "DELETE",
  url: string,
  body?: unknown,
): Promise<UpdateStatus | undefined> {
  const r = await api<UpdateStatus>(method, url, body)
  if (r.ok && r.data) {
    useStore.getState().setUpdate(r.data)
    return r.data
  }
  if (r.status !== 404) toast.error(r.error ?? `The update request failed (${r.status}).`)
  return undefined
}

/** The release notes as lines, without the list markers. */
export const noteLines = (notes: string): string[] =>
  notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*]\s+/, "").trim())
    .filter(Boolean)

export const when = (iso?: string): string =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""

/**
 * Update now (owner, 12 Dec: "When I click update now from within a CNW session it should update and restart the
 * remote Codehouse app"). At the computer it is the Host's own install. In a page opened through Neighbourhood Watch it
 * asks CNW to update that computer and restart it, as CNW's Update and restart now does: CNW checks for the newest
 * version first, so a page that has been open a while cannot ask for one that is no longer the newest, and whatever
 * CNW or the computer answers is said, never dropped.
 */
export async function updateNow(version: string): Promise<void> {
  const computer = cnwComputer()
  if (!computer) return void (await updateCall("POST", "/api/update/install", { version }))
  let r: Response
  try {
    r = await cnwPost(`/api/computers/${encodeURIComponent(computer)}/update`, { now: true })
  } catch {
    return void toast.error("Neighbourhood Watch could not be reached, so nothing was asked.")
  }
  const j = (await r.json().catch(() => ({}))) as { sent?: string; error?: string }
  if (!r.ok) return void toast.error(j.error ?? `Neighbourhood Watch answered ${r.status}, so the update was not asked for.`)
  toast(j.sent ?? "Asked this computer to update and restart.")
  // The bar follows the computer's own state from here: getting ready, then switching.
  await updateCall("GET", "/api/update")
}
