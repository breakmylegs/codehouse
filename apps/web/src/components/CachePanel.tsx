import { useEffect, useState } from "react"
import { api } from "../lib/api"

/** What the Host reports (apps/host/src/cache-insight.ts). */
export interface CacheReport {
  turns: number
  share?: number
  readTokens: number
  writeTokens: number
  inputTokens: number
  breaks: Array<{ at: string; cause: string; tokens: number; usd?: number; idleMinutes?: number; words: string }>
  breaksUsd?: number
}

const tokens = (n: number) => `${n.toLocaleString("en-GB")} tokens`
const usd = (n: number) => `$${n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })

/** The cache's share in a sentence. */
export function shareWords(r: CacheReport): string {
  if (r.share === undefined) return "No turn has finished yet, so there is nothing to say about the cache."
  const pct = Math.round(r.share * 100)
  return `${pct}% of this session's input came from the prompt cache, over ${r.turns} ${r.turns === 1 ? "turn" : "turns"}.`
}

/**
 * E-019: how much of the session's input the prompt cache served, and each turn that broke it, with the likely cause
 * and its cost where your price sheet has the model's cache rates.
 */
export function CachePanel({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [r, setR] = useState<CacheReport>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    let live = true
    void api<CacheReport>("GET", `/api/session/cache?session=${encodeURIComponent(sessionId)}`).then((x) => {
      if (!live) return
      if (x.ok && x.data) setR(x.data)
      else setError(x.error ?? "The cache figures could not be read.")
    })
    return () => {
      live = false
    }
  }, [sessionId])
  return (
    <section aria-label="Prompt cache" className="panel grid gap-2 p-3 text-[13px]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 text-[15px]">Prompt cache</h2>
        <button type="button" className="btn !min-h-7" onClick={onClose}>
          Close
        </button>
      </div>
      {error ? <p className="m-0 text-sev">{error}</p> : null}
      {r ? (
        <>
          <p className="m-0">{shareWords(r)}</p>
          <p className="m-0 text-mut">
            Read from the cache {tokens(r.readTokens)}, written to it {tokens(r.writeTokens)}, sent without it{" "}
            {tokens(r.inputTokens)}.
          </p>
          {r.breaks.length ? (
            <>
              <h3 className="m-0 text-[13px] font-semibold">
                Turns that broke the cache{r.breaksUsd !== undefined ? `, about ${usd(r.breaksUsd)} extra` : ""}
              </h3>
              <ul className="m-0 grid gap-1 pl-4">
                {r.breaks.map((b, i) => (
                  <li key={i}>
                    <span className="mono">{time(b.at)}</span> {b.words} {tokens(b.tokens)} written again
                    {b.usd !== undefined ? `, about ${usd(b.usd)}` : ""}.
                  </li>
                ))}
              </ul>
            </>
          ) : r.turns > 1 ? (
            <p className="m-0 text-mut">No turn broke the cache.</p>
          ) : null}
          <p className="m-0 text-xs text-mut">
            The cache keeps a prompt for five minutes after it was last used, and each model keeps its own. A cost is shown
            only where your price sheet (Settings, Usage) has the model's cache rates.
          </p>
        </>
      ) : null}
    </section>
  )
}
