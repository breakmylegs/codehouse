import { useState } from "react"
import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import { useStore } from "../store"

/**
 * D-061: results that looked like prompt injection, in a session, with what was found in each. Claude read them with
 * those parts taken out. O58 (owner, 27 Nov): with "Hold network commands after a prompt-injection flag" on, the
 * session's network commands then ask you, except in Max approval, which answers them (invariant 3, 14 Nov); off, as it
 * is unless switched on, nothing is held for a flag. Web fetches are decided as before either way.
 */

const KIND: Record<string, string> = {
  instruction: "instructions aimed at Claude",
  "tool-syntax": "tool-call syntax",
  hidden: "hidden text",
  encoded: "an encoded payload",
}

/**
 * Owner, 27 Dec: "I should also be able to dismiss these notifications so they clear off the screen." Dismiss hides the
 * flags shown so far, on this device; a newer one shows again. They stay in the audit log.
 */
const SEEN_KEY = (id: string) => `codehouse.flagsDismissed.${id}`
const dismissedAt = (id: string) => {
  try {
    return localStorage.getItem(SEEN_KEY(id)) ?? ""
  } catch {
    return ""
  }
}

export function InjectionFlags({ session }: { session: SessionInfo }) {
  const [seen, setSeen] = useState(() => dismissedAt(session.id))
  const all = session.flagged ?? []
  const flagged = all.filter((f) => f.at > seen)
  const holds = useStore((s) => s.health?.holdNetworkAfterInjection === true)
  if (!flagged.length) return null
  const dismiss = () => {
    const latest = all.reduce((m, f) => (f.at > m ? f.at : m), "")
    try {
      localStorage.setItem(SEEN_KEY(session.id), latest)
    } catch {
      // storage blocked: hidden until the window closes
    }
    setSeen(latest)
  }
  return (
    <div className="flex items-start gap-2">
    <details className="min-w-0 flex-1 rounded-md border border-warn bg-s1 p-2 text-[13px]" aria-label="Results that looked like prompt injection">
      <summary className="cursor-pointer font-semibold">
        {flagged.length === 1 ? "A result" : `${flagged.length} results`} looked like prompt injection. Claude read{" "}
        {flagged.length === 1 ? "it" : "them"} with those parts taken out.{" "}
        {holds
          ? "Commands that send over the network (such as curl or a push) now ask you, except in Max approval, which answers them."
          : "Nothing is held for it: network commands run as your rules and mode decide."}
      </summary>
      <ul className="m-0 mt-1.5 grid list-none gap-1.5 p-0">
        {flagged.map((f, i) => (
          <li key={`${f.at}-${i}`} className="grid gap-0.5">
            <span>
              <strong>{f.tool}</strong> <span className="text-mut">{new Date(f.at).toLocaleTimeString("en-GB")}</span>
            </span>
            {f.findings.map((x, j) => (
              <span key={j} className="mono break-all text-[12px]">
                <span className="text-mut">{KIND[x.kind] ?? x.kind}: </span>
                {x.sample}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </details>
    <button type="button" className="btn shrink-0" onClick={dismiss} aria-label="Dismiss the prompt injection notice">
      Dismiss
    </button>
    </div>
  )
}
