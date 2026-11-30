import { toast } from "sonner"
import { send } from "../store"

/**
 * /add-dir: a folder for this coding session. The Host checks it, records it, and starts the session again on the same
 * conversation with it; your rules then treat it as part of the project. Says how it went.
 */
export async function addDir(sessionId: string, dir: string): Promise<boolean> {
  const r = await send({ type: "add_dir", sessionId, dir: dir.trim() }, 60_000)
  if (!r.ok) {
    toast.error(r.error?.message ?? "The folder was not added", { id: "add-dir" })
    return false
  }
  toast(`Added ${dir.trim()}. The session started again on the same conversation, and can work there too.`, { id: "add-dir" })
  return true
}
