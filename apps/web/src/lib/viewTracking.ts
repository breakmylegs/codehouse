import { useStore } from "../store"
import { markViewed } from "./sessionTriage"

let started = false

/**
 * Review, 19 Dec (Window 15): what counts as looking at a session, wherever the window is. Opening it in the workspace,
 * and a reply arriving in a pane on screen while the window is shown. Before, only the triage list on Approvals kept
 * this, and only while it was open, so a session read in the workspace stayed "Ready for review".
 */
export function startViewTracking(): void {
  if (started) return
  started = true
  let last = useStore.getState().selectedSession
  const seenAt: Record<string, string | undefined> = {}
  useStore.subscribe((s) => {
    if (s.route !== "workspace") {
      last = s.selectedSession
      return
    }
    if (s.selectedSession && s.selectedSession !== last) markViewed(s.selectedSession)
    last = s.selectedSession
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return
    const shown = s.panes.length ? s.panes : s.selectedSession ? [s.selectedSession] : []
    for (const id of shown) {
      const at = s.sessions[id]?.activeAt
      if (at && at !== seenAt[id]) {
        seenAt[id] = at
        markViewed(id)
      }
    }
  })
}
