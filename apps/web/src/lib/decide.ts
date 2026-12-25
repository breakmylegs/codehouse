import type { ClientCommand } from "@gatehouse/shared/ws-protocol"
import { send } from "../store"
import { confirmIdentity } from "./reauth"

/**
 * Sends an allow, deny or answer for a waiting request. Resolves to undefined when the Host took it, or to the
 * sentence to show when it did not. Every place that decides uses this, so they all say the same thing.
 */
/** D-021: the reason and the code, so a card can tell a friction from a refusal. */
export async function decideFull(cmd: ClientCommand): Promise<{ error?: string; code?: string }> {
  let r = await send(cmd)
  // Owner, 25 Dec: a Severe Allow through Neighbourhood Watch that wants a recent sign-in asks for it here and is sent
  // again, instead of only saying to sign in (lib/reauth.ts). Cancelled, the refusal is shown as before.
  if (!r.ok && r.error?.code === "reauth" && (await confirmIdentity())) r = await send(cmd)
  if (r.ok) return {}
  return {
    error:
      r.error?.code === "disconnected"
        ? "The Host is not connected, so nothing was sent. The request is still waiting."
        : (r.error?.message ?? "The Host refused that and gave no reason. The request is still waiting."),
    ...(r.error?.code ? { code: r.error.code } : {}),
  }
}

export async function decide(cmd: ClientCommand): Promise<string | undefined> {
  return (await decideFull(cmd)).error
}
