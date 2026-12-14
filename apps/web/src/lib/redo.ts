import { toast } from "sonner"
import { chatName } from "./chatName"
import { send, useStore } from "../store"
import { api } from "./api"

/** How long starting the fork may take before it gives up waiting. */
const START_WAIT_MS = 120_000

/**
 * The sessions being carried on now (owner, 14 Dec: "If I stop a response and then edit and resend the message,
 * currently Codehouse creates 3 new sessions"). Starting the fork takes a few seconds, and a second Send or Enter in
 * that time started another; while one is under way, another for the same session does nothing.
 */
const carrying = new Set<string>()
export const isCarryingOn = (sessionId: string) => carrying.has(sessionId)

/**
 * Retry and Edit (owner, 2 Nov: the everyday features of the Claude and ChatGPT apps): the conversation carries on from
 * just before one of your messages, with that message (Retry) or a changed one (Edit). It is a fork of the conversation
 * (the SDK's resume, forkSession and resumeSessionAt), so the version left behind stays under Earlier sessions; it
 * replaces the session in its pane. The first message starts a new conversation with the words. Files a coding
 * session changed after that point stay changed, unless (T-042) you ask Edit to put them back: `revertRef` is the
 * checkpoint to put them back to, which the Host checks, records and restores before anything else happens.
 */
export async function carryOnFrom(
  sessionId: string,
  point: { before?: string; first?: boolean },
  text: string,
  o: { revertRef?: string } = {},
): Promise<boolean> {
  if (carrying.has(sessionId)) return false
  carrying.add(sessionId)
  try {
    return await carryOn(sessionId, point, text, o)
  } finally {
    carrying.delete(sessionId)
  }
}

async function carryOn(
  sessionId: string,
  point: { before?: string; first?: boolean },
  text: string,
  o: { revertRef?: string },
): Promise<boolean> {
  const st = useStore.getState()
  const s = st.sessions[sessionId]
  if (!s) return false
  if (s.state === "running" || s.state === "waiting" || s.state === "starting") {
    toast("Claude is still working here. Stop it first, or wait for it to finish.", { id: "redo" })
    return false
  }
  const fork =
    point.before && s.sdkSessionId
      ? { resume: s.sdkSessionId, fork: true, resumeAt: point.before }
      : undefined
  if (!fork && !point.first) return false
  if (o.revertRef) {
    const back = await send({ type: "edit_revert", sessionId, ref: o.revertRef })
    if (!back.ok) {
      toast.error(back.error?.message ?? "The files could not be put back, so nothing was sent.", { id: "redo" })
      return false
    }
  }
  const chat = s.kind === "chat"
  // At once, so a press shows it was taken: starting takes a few seconds.
  toast.loading("Carrying on from that point…", { id: "redo" })
  const r = await send(
    {
      type: "create_session",
      cwd: chat && !fork ? "chat" : s.cwd,
      ...(s.kind ? { kind: s.kind } : {}),
      mode: s.mode,
      ...(s.local && s.model ? { localModel: s.model } : s.model ? { model: s.model } : {}),
      ...(s.chatProject ? { chatProject: s.chatProject } : {}),
      ...(s.research ? { research: true } : {}),
      ...(s.account ? { account: s.account } : {}),
      title: chatName(text),
      ...(fork ?? {}),
      // A chat keeps both versions as branches of one conversation (CH-03): the Host records which this replaces.
      ...(chat ? { replaces: sessionId } : {}),
    },
    START_WAIT_MS,
  )
  if (!r.ok) {
    toast.error(r.error?.message ?? "It could not start again from there.", { id: "redo" })
    return false
  }
  const id = (r.data as { sessionId: string }).sessionId
  const at = st.panes.indexOf(sessionId)
  if (at >= 0) st.setPane(at, id)
  else st.selectSession(id)
  st.addUserText(id, text)
  void send({ type: "prompt", sessionId: id, text })
  void send({ type: "close_session", sessionId })
  toast(
    chat
      ? "Carried on from that point. Use the arrows on the message to go back to the earlier version."
      : "Carried on from that point. The earlier version is under Earlier sessions.",
    { id: "redo" },
  )
  return true
}

/**
 * Opens a chat found by search (CH-03), where the branch it shows ends: the open session when it is already open,
 * otherwise that conversation carried on in its own folder, in Plan mode like every chat.
 */
export async function openConversation(conversation: string): Promise<boolean> {
  const to = await api<{ sdkSessionId: string; cwd: string }>("POST", "/api/chat/open", {
    conversation,
  })
  if (!to.ok || !to.data) {
    toast.error(to.error ?? "That chat could not be opened.", { id: "open-chat" })
    return false
  }
  const st = useStore.getState()
  const open = Object.values(st.sessions).find(
    (s) => s.sdkSessionId === to.data?.sdkSessionId && s.state !== "ended",
  )
  if (open) {
    st.selectSession(open.id)
    st.setRoute("workspace")
    return true
  }
  const r = await send(
    {
      type: "create_session",
      cwd: to.data.cwd,
      kind: "chat",
      mode: "plan",
      resume: to.data.sdkSessionId,
    },
    START_WAIT_MS,
  )
  if (!r.ok) {
    toast.error(r.error?.message ?? "That chat could not be opened.", { id: "open-chat" })
    return false
  }
  st.selectSession((r.data as { sessionId: string }).sessionId)
  st.setRoute("workspace")
  return true
}

/**
 * Shows another version of a chat message (CH-03, the "2 of 3" arrows): the Host moves the chat to that branch and
 * says which conversation it ends in, and that conversation is opened in this pane in place of the one shown.
 */
export async function switchBranch(sessionId: string, messageId: string): Promise<boolean> {
  const st = useStore.getState()
  const s = st.sessions[sessionId]
  if (!s) return false
  if (s.state === "running" || s.state === "waiting" || s.state === "starting") {
    toast("Claude is still working here. Stop it first, or wait for it to finish.", { id: "redo" })
    return false
  }
  const to = await api<{ sdkSessionId: string }>("POST", "/api/chat/switch", {
    session: sessionId,
    messageId,
  })
  if (!to.ok || !to.data) {
    toast.error(to.error ?? "That version could not be shown.", { id: "redo" })
    return false
  }
  if (to.data.sdkSessionId === s.sdkSessionId) return true
  const r = await send(
    {
      type: "create_session",
      cwd: s.cwd,
      kind: "chat",
      mode: s.mode,
      ...(s.local && s.model ? { localModel: s.model } : s.model ? { model: s.model } : {}),
      ...(s.chatProject ? { chatProject: s.chatProject } : {}),
      ...(s.research ? { research: true } : {}),
      ...(s.account ? { account: s.account } : {}),
      ...(s.title ? { title: s.title } : {}),
      resume: to.data.sdkSessionId,
      replaces: sessionId,
    },
    START_WAIT_MS,
  )
  if (!r.ok) {
    toast.error(r.error?.message ?? "That version could not be opened.", { id: "redo" })
    return false
  }
  const id = (r.data as { sessionId: string }).sessionId
  const at = st.panes.indexOf(sessionId)
  if (at >= 0) st.setPane(at, id)
  else st.selectSession(id)
  void send({ type: "close_session", sessionId })
  return true
}
