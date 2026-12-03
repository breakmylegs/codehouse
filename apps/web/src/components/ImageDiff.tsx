import { useEffect, useState } from "react"
import { send } from "../store"

/** E-038: the images a changed file holds, before and after (apps/host/src/image-diff.ts). */
interface Versions {
  path: string
  before?: string
  after?: string
  beforeBytes?: number
  afterBytes?: number
}

type Mode = "side" | "swipe" | "overlay"

const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i
/** Whether a changed file is one this view shows. */
export const isImage = (file: string) => IMAGE.test(file)

const size = (bytes: number | undefined, dims: { w: number; h: number } | undefined) =>
  [dims ? `${dims.w} x ${dims.h}` : "", bytes !== undefined ? (bytes < 1024 ? `${bytes} bytes` : `${(bytes / 1024).toFixed(1)} KB`) : ""].filter(Boolean).join(", ")

/**
 * E-038: a changed image as images: side by side, as a swipe (drag to move the edge between before and after) and as
 * an overlay (after drawn over before, as see-through as you choose), with each version's size. Drawn in <img>, so an
 * SVG's scripts never run (ADR 0003).
 */
export function ImageDiff({ sessionId, at, path }: { sessionId: string; at: string; path: string }) {
  const [v, setV] = useState<Versions>()
  const [error, setError] = useState<string>()
  const [mode, setMode] = useState<Mode>("side")
  const [cut, setCut] = useState(50)
  const [dims, setDims] = useState<{ before?: { w: number; h: number }; after?: { w: number; h: number } }>({})
  useEffect(() => {
    let live = true
    void send({ type: "change_images", sessionId, ref: at, path }).then((r) => {
      if (!live) return
      if (r.ok) setV(r.data as Versions)
      else setError(r.error?.message ?? "The images could not be read.")
    })
    return () => {
      live = false
    }
  }, [sessionId, at, path])
  if (error) return <p className="m-0 border-t border-line px-2.5 py-2 text-[12.5px] text-sev">{error}</p>
  if (!v) return null
  const loaded = (side: "before" | "after") => (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    setDims((d) => ({ ...d, [side]: { w: img.naturalWidth, h: img.naturalHeight } }))
  }
  const both = v.before !== undefined && v.after !== undefined
  return (
    <div className="grid gap-2 border-t border-line p-2.5 text-[12.5px]" role="group" aria-label={`${path}, before and after`}>
      {both ? (
        <div role="radiogroup" aria-label="How to show the images" className="flex gap-1">
          {(
            [
              ["side", "Side by side"],
              ["swipe", "Swipe"],
              ["overlay", "Overlay"],
            ] as const
          ).map(([m, label]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className="pane-tool" onClick={() => setMode(m)}>
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {mode === "side" || !both ? (
        <div className="image-diff-side">
          {(["before", "after"] as const).map((side) => (
            <figure key={side} className="m-0 grid gap-1">
              {v[side] ? (
                <img src={v[side]} alt={`${path}, ${side === "before" ? "as it was" : "as it is now"}`} onLoad={loaded(side)} className="image-diff-img" />
              ) : (
                <p className="m-0 text-mut">{side === "before" ? "Not there before: the session added it." : "Not there now: the session removed it, or it is larger than 5 MB."}</p>
              )}
              <figcaption className="text-mut">
                {side === "before" ? "Before" : "After"}
                {v[side] ? `: ${size(side === "before" ? v.beforeBytes : v.afterBytes, dims[side])}` : ""}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <div className="grid gap-1">
          <div className="image-diff-stack">
            <img src={v.before} alt={`${path}, as it was`} onLoad={loaded("before")} className="image-diff-img" />
            <img
              src={v.after}
              alt={`${path}, as it is now`}
              onLoad={loaded("after")}
              className="image-diff-img image-diff-top"
              style={mode === "swipe" ? { clipPath: `inset(0 0 0 ${cut}%)` } : { opacity: cut / 100 }}
            />
          </div>
          <label className="flex items-center gap-2">
            <span>{mode === "swipe" ? "Before | after" : "How much of the after shows"}</span>
            <input type="range" min={0} max={100} value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label={mode === "swipe" ? "Where before ends and after starts" : "How see-through the after is"} />
          </label>
          <p className="m-0 text-mut">
            Before: {size(v.beforeBytes, dims.before)}. After: {size(v.afterBytes, dims.after)}.
          </p>
        </div>
      )}
    </div>
  )
}
