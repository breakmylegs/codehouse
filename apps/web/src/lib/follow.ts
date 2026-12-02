import { relInside } from "./attachments"

/**
 * E-022 (enhancements rank 22, 2 Dec; ADR 0058): Follow the agent. With it on, the file viewer opens each file Claude
 * reads or edits as it happens, a read at the line it starts from. Read only, and only inside the session's own folder.
 */
export interface FollowTarget {
  rel: string
  line?: number
}

const FILE_TOOLS = new Set(["Read", "Edit", "MultiEdit", "Write", "NotebookEdit"])

/** The file a tool call works on, inside the folder, and the line to show; anything else is not followed. */
export function followTarget(item: { name: string; input: Record<string, unknown> }, cwd: string): FollowTarget | undefined {
  if (!FILE_TOOLS.has(item.name)) return undefined
  const file = item.input.file_path ?? item.input.notebook_path
  if (typeof file !== "string" || !file) return undefined
  const rel = relInside(cwd, file)
  if (!rel) return undefined
  const offset = item.input.offset
  return item.name === "Read" && typeof offset === "number" && Number.isInteger(offset) && offset > 0 ? { rel, line: offset } : { rel }
}
