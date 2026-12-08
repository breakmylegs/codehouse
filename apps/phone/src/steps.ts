/**
 * Owner, 8 Dec: as on the desktop, Claude's last message of each run stands out from its working steps. A run ends at
 * your next message, or, for the latest, once the session has stopped working. Returns those steps' places.
 */
export function finalSteps(steps: ReadonlyArray<{ who: string }>, running: boolean): Set<number> {
  const out = new Set<number>()
  let last = -1
  steps.forEach((e, i) => {
    if (e.who === "claude") last = i
    else if (e.who === "you") {
      if (last >= 0) out.add(last)
      last = -1
    }
  })
  if (!running && last >= 0) out.add(last)
  return out
}
