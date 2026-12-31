import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import { toast } from "sonner"
import { send, useStore } from "../store"
import { copyText } from "./copy"
import { toMarkdown } from "./exportMarkdown"

/** The name a session is shown by: your title, or its project. */
export const titleOf = (s: Pick<SessionInfo, "title" | "project">): string => s.title ?? s.project

/**
 * Sets your title, pin or archive on a session, by its Claude Code id, and says so. A session that has not told
 * Codehouse its id yet (it is still starting) cannot be changed.
 */
export async function setSessionMeta(
  s: { sdkSessionId?: string; cwd?: string; title?: string; pinned?: boolean; archived?: boolean; group?: string; project?: string },
  change: { title?: string | null; pinned?: boolean; archived?: boolean; group?: string | null },
  said: string,
): Promise<boolean> {
  if (!s.sdkSessionId) {
    toast.error("This session is still starting. Try again in a moment.", { id: "session" })
    return false
  }
  const r = await send({
    type: "session_meta",
    sdkSessionId: s.sdkSessionId,
    ...change,
    ...(s.cwd ? { cwd: s.cwd } : {}),
  })
  if (!r.ok) {
    toast.error(r.error?.message ?? "That did not change", { id: "session" })
    return false
  }
  // T-026 (t3code review): an Undo for a few seconds, putting back what the session had before.
  const before = undoOf(s, change)
  toast(said, {
    id: "session",
    ...(before
      ? { duration: 5000, action: { label: "Undo", onClick: () => void setSessionMeta(s, before, change.archived ? "Brought back to the sidebar. It stays stopped: Resume starts it again." : "Undone.") } }
      : {}),
  })
  return true
}

/** T-026: the change that puts a session back as it was, from what it carries; undefined when it carries nothing. */
export function undoOf(
  s: { title?: string; pinned?: boolean; archived?: boolean; group?: string; project?: string },
  change: { title?: string | null; pinned?: boolean; archived?: boolean; group?: string | null },
): { title?: string | null; pinned?: boolean; archived?: boolean; group?: string | null } | undefined {
  const known = (k: string) => k in s
  const out: { title?: string | null; pinned?: boolean; archived?: boolean; group?: string | null } = {}
  if ("title" in change && (known("title") || known("project"))) out.title = s.title ?? null
  if ("pinned" in change) out.pinned = s.pinned === true
  if ("archived" in change) out.archived = s.archived === true
  if ("group" in change && (known("group") || known("project"))) out.group = s.group ?? null
  return Object.keys(out).length ? out : undefined
}

/** Owner, 17 Dec: starts a closed session again on the same conversation, in its place in the sidebar, and opens it. */
export async function reopenSession(s: SessionInfo): Promise<void> {
  const r = await send({ type: "reopen_session", sessionId: s.id })
  if (!r.ok) {
    toast.error(`${titleOf(s)}: ${r.error?.message ?? "it did not start again"}`, { id: "session" })
    return
  }
  const st = useStore.getState()
  st.selectSession(s.id)
  st.setRoute("workspace")
}

/** Whether a session is in the middle of something a close would cut short. */
const busy = (s: SessionInfo): boolean =>
  s.state === "running" || s.state === "waiting" || (s.backgroundTasks?.length ?? 0) > 0

/**
 * Review, 19 Dec (Window 11): Close session asks first while the session is working or waits on you, and once closed
 * says so with Reopen, so a slip of the menu costs nothing.
 */
export async function closeSession(s: SessionInfo): Promise<boolean> {
  if (busy(s) && !confirm(`Close ${titleOf(s)}? It is working now: its turn and any background task stop.`)) return false
  const r = await send({ type: "close_session", sessionId: s.id })
  if (!r.ok) {
    toast.error(`${titleOf(s)}: ${r.error?.message ?? "it did not close"}`, { id: "session" })
    return false
  }
  // R-473: one that had ended or failed already leaves the list now, rather than staying until a restart.
  if (s.state === "ended" || s.state === "error") useStore.getState().forgetSession(s.id)
  toast(`Closed ${titleOf(s)}.`, { id: "session", action: { label: "Reopen", onClick: () => void reopenSession(s) } })
  return true
}

/** Archives an open session: it stops, and leaves the sidebar. Earlier sessions on Sessions can show it again. */
export async function archiveSession(s: SessionInfo): Promise<void> {
  // Review, 19 Dec (Window 14): asked first while it works, and archived only once it has stopped; before, a close
  // that failed still hid a working session from the sidebar.
  if (s.state !== "ended" && s.state !== "error") {
    if (busy(s) && !confirm(`Archive ${titleOf(s)}? It is working now: it stops first.`)) return
    const r = await send({ type: "close_session", sessionId: s.id })
    if (!r.ok) {
      toast.error(`${titleOf(s)} did not stop, so it was not archived: ${r.error?.message ?? "no reason given"}`, { id: "session" })
      return
    }
  }
  // R-473: one that ended before Claude Code gave it an id has nothing to archive. Before, Archive did nothing for it
  // and it stayed until a restart; now it is closed on the Host (which already forgot it, or puts it away) and leaves.
  if (!s.sdkSessionId) {
    const r = await send({ type: "close_session", sessionId: s.id })
    if (!r.ok) {
      toast.error(`${titleOf(s)} was not put away: ${r.error?.message ?? "no reason given"}`, { id: "session" })
      return
    }
    useStore.getState().forgetSession(s.id)
    toast(`Put away ${titleOf(s)}. It ended before it started, so there is nothing to archive.`, { id: "session" })
    return
  }
  await setSessionMeta(
    s,
    { archived: true },
    `Archived ${titleOf(s)}. Earlier sessions on Sessions can show it.`,
  )
}

/**
 * Archives every ended session at once, with one message. One that never told Codehouse its Claude Code id (it ended
 * while starting) has nothing to archive and stays; the count says how many were archived.
 */
export async function archiveEnded(list: SessionInfo[]): Promise<number> {
  const ended = list.filter((s) => s.state === "ended" && !s.archived && s.sdkSessionId)
  const done = await Promise.all(
    ended.map((s) =>
      send({
        type: "session_meta",
        sdkSessionId: s.sdkSessionId!,
        archived: true,
        cwd: s.cwd,
      }).then((r) => r.ok),
    ),
  )
  const n = done.filter(Boolean).length
  if (n < ended.length) toast.error(`${ended.length - n} could not be archived.`, { id: "session" })
  else
    toast(
      n === 1
        ? "Archived 1 ended session. Earlier sessions on Sessions can show it."
        : `Archived ${n} ended sessions. Earlier sessions on Sessions can show them.`,
      { id: "session" },
    )
  return n
}

/** Copies an open session's whole conversation as Markdown, as Export would save it. */
export async function copyConversation(s: SessionInfo): Promise<void> {
  const items = useStore.getState().transcripts[s.id]?.items ?? []
  const ok = await copyText(toMarkdown(items, { title: titleOf(s), cwd: s.cwd, at: Date.now() }))
  if (ok) toast(`Copied the conversation in ${titleOf(s)}.`, { id: "session" })
  else toast.error("The conversation could not be copied.", { id: "session" })
}

/** T-031: the id Claude Code knows a session by, for claude --resume or a note. */
export async function copySessionId(sdkSessionId: string): Promise<void> {
  if (await copyText(sdkSessionId)) toast(`Copied the session id ${sdkSessionId}.`, { id: "session" })
  else toast.error("The session id could not be copied.", { id: "session" })
}

/** The last code block in what Claude said, newest first: the code inside the last fenced block. */
export function lastCodeBlock(texts: string[]): string | undefined {
  for (let i = texts.length - 1; i >= 0; i--) {
    const blocks = [
      ...(texts[i] ?? "").matchAll(/^ {0,3}(`{3,}|~{3,})[^\n]*\n([\s\S]*?)^ {0,3}\1[ \t]*$/gm),
    ]
    const last = blocks.at(-1)?.[2]
    if (last !== undefined) return last.replace(/\n$/, "")
  }
  return undefined
}

/**
 * Ctrl+Shift+C copies Claude's last reply in the session on screen, and Ctrl+Shift+; its last code block, as in the
 * ChatGPT app (owner, 1 Nov).
 */
export async function copyLatest(what: "reply" | "code"): Promise<void> {
  const st = useStore.getState()
  const id = st.route === "workspace" ? st.selectedSession : undefined
  const texts = (id ? (st.transcripts[id]?.items ?? []) : [])
    .filter((i) => i.kind === "text" && !i.subagent)
    .map((i) => (i as { text: string }).text)
  const text = what === "reply" ? texts.at(-1) : lastCodeBlock(texts)
  if (text === undefined) {
    toast(
      what === "reply" ? "Claude has not replied here yet." : "There is no code block here yet.",
      {
        id: "copy",
      },
    )
    return
  }
  const ok = await copyText(text)
  if (ok)
    toast(what === "reply" ? "Copied Claude's last reply." : "Copied the last code block.", {
      id: "copy",
    })
  else toast.error("That could not be copied.", { id: "copy" })
}
