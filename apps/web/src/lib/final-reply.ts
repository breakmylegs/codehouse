/**
 * Owner, 7 Dec: Claude's last message of each run stands out from the working steps before it, so you can pick out
 * its answer when you scroll back. A run ends at its result line or at your next message; its last message is the last
 * thing Claude itself wrote in it (a subagent's words do not count). A run still going has none yet.
 */
export function finalReplies(items: ReadonlyArray<{ kind: string; subagent?: string }>): Set<number> {
  const out = new Set<number>()
  let last = -1
  items.forEach((it, i) => {
    if (it.kind === "text" && !it.subagent) last = i
    else if (it.kind === "result" || it.kind === "user") {
      if (last >= 0) out.add(last)
      last = -1
    }
  })
  return out
}
