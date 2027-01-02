import type { SessionInfo } from "@gatehouse/shared/ws-protocol"

/**
 * What a session's mode picker offers: Claude Code's own permission modes. R-506 (1 Jan 2027): Max approval is gone;
 * what a session may do without asking is decided by Claude Code's own settings.
 */
export type UiMode = "auto" | "default" | "acceptEdits" | "plan"

export const MODE_OPTIONS: Array<{ id: UiMode; label: string; help: string }> = [
  {
    id: "auto",
    label: "Auto",
    help: "Claude Code's own check decides routine actions",
  },
  { id: "default", label: "Manual", help: "Ask before anything your Claude Code settings do not allow" },
  {
    id: "acceptEdits",
    label: "Accept edits",
    help: "Accept file edits in the folder without asking",
  },
  { id: "plan", label: "Plan", help: "Make a plan before changing anything" },
]

/** Never offered: it would skip every permission question. Shown so its absence is explained. */
export const BYPASS_NOTE =
  "Bypass permissions is not offered: a question your settings leave open always comes to you."

export const EFFORTS = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium (recommended)" },
  { id: "high", label: "High" },
  { id: "xhigh", label: "Extra" },
  { id: "max", label: "Max" },
] as const
export type EffortId = (typeof EFFORTS)[number]["id"]

export function uiModeOf(s: Pick<SessionInfo, "mode">): UiMode {
  return s.mode
}

/** The wire mode for a choice. The Extreme flag is always off, so a session an older version left in it comes out. */
export function wireOf(m: UiMode): { mode: SessionInfo["mode"]; extreme: boolean; extremeMax?: true } {
  return { mode: m, extreme: false }
}
