import { api } from "./api"
import { checkSecrets, kindsText } from "./promptSecrets"
import { accountForNew, send, useStore } from "../store"

/** E-011 (ADR 0044): a named set-up to start a session from. Never Extreme approval. */
export interface LaunchProfile {
  id: string
  name: string
  cwd: string
  model?: string
  effort?: "low" | "medium" | "high" | "xhigh" | "max"
  mode?: "default" | "plan" | "acceptEdits" | "auto"
  worktree?: boolean
  prompt?: string
  /** The prompt's blanks, in order. */
  blanks: string[]
}

export const listProfiles = () => api<{ profiles: LaunchProfile[] }>("GET", "/api/launch-profiles")
export const saveProfile = (p: Omit<LaunchProfile, "id" | "blanks">, id?: string) =>
  id ? api<LaunchProfile>("PUT", `/api/launch-profiles/${encodeURIComponent(id)}`, p) : api<LaunchProfile>("POST", "/api/launch-profiles", p)
export const removeProfile = (id: string) => api<{ removed: string }>("DELETE", `/api/launch-profiles/${encodeURIComponent(id)}`)

/** The prompt with each blank filled in; a blank left empty stays as written. */
export function fillBlanks(prompt: string, values: Record<string, string>): string {
  return prompt.replace(/\{([A-Za-z][\w -]{0,30})\}/g, (all, k: string) => (values[k]?.trim() ? values[k]!.trim() : all))
}

/**
 * Starts a session from a profile through create_session, as the Sessions page's form would, then sends its first
 * prompt. Every check a start has still applies (the autonomy cap, the limits, the org guard).
 */
export async function startProfile(p: LaunchProfile, values: Record<string, string>): Promise<{ id?: string; error?: string }> {
  const r = await send(
    {
      type: "create_session",
      cwd: p.cwd,
      ...(p.worktree ? { worktree: {} } : {}),
      ...(p.model ? { model: p.model } : {}),
      ...(p.effort ? { effort: p.effort } : {}),
      mode: p.mode ?? "default",
      extreme: false,
      ...accountForNew(),
    },
    120_000,
  )
  if (!r.ok) return { error: r.error?.message ?? "The session did not start." }
  const id = (r.data as { sessionId: string }).sessionId
  const text = p.prompt?.trim() ? fillBlanks(p.prompt.trim(), values) : ""
  const st = useStore.getState()
  // E-009 here too: a filled-in blank holding a secret is not sent; it waits in the session's box for you.
  const held = text ? await checkSecrets([text]) : undefined
  if (held) {
    try {
      localStorage.setItem(`gatehouse.draft.${id}`, text)
    } catch {
      // storage blocked: the prompt is lost, as a draft would be
    }
  } else if (text) {
    st.addUserText(id, text)
    void send({ type: "prompt", sessionId: id, text })
  }
  st.selectSession(id)
  st.setRoute("workspace")
  return { id, ...(held ? { error: `The first prompt holds ${kindsText(held.kinds)}, so it was not sent: it waits in the session's box.` } : {}) }
}
