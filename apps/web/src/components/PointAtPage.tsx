import { useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { api } from "../lib/api"
import { composeIn } from "../lib/compose"

/** A box on the page's picture, in its own pixels (1280 by 800). */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** The box between two points shown on screen, in the picture's pixels: scaled, ordered and kept inside it. */
export function boxOf(a: { x: number; y: number }, b: { x: number; y: number }, shown: { w: number; h: number }, real: { w: number; h: number }): Box {
  const sx = real.w / shown.w
  const sy = real.h / shown.h
  const clamp = (v: number, max: number) => Math.min(Math.max(0, v), max)
  const x1 = clamp(Math.min(a.x, b.x) * sx, real.w)
  const y1 = clamp(Math.min(a.y, b.y) * sy, real.h)
  const x2 = clamp(Math.max(a.x, b.x) * sx, real.w)
  const y2 = clamp(Math.max(a.y, b.y) * sy, real.h)
  return { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) }
}

/** The words that go with the marked part. */
export const pointText = (url: string, b: Box, real: { w: number; h: number }) =>
  `On ${url}, this part of the page (the picture attached: ${b.w} by ${b.h} pixels, ${b.x} from the left and ${b.y} from the top of the page at ${real.w} by ${real.h}):`

/** The marked part of the picture as a PNG file, drawn on a canvas. */
async function cropToFile(img: HTMLImageElement, b: Box): Promise<File | undefined> {
  const canvas = document.createElement("canvas")
  canvas.width = b.w
  canvas.height = b.h
  const g = canvas.getContext("2d")
  if (!g) return undefined
  g.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"))
  return blob ? new File([blob], "Part of the page.png", { type: "image/png" }) : undefined
}

/**
 * Point at the page: a picture of the local page, taken on this computer the way look_at_page takes one. Drag a box over
 * the part you mean; it goes into the prompt box as a picture with where it is, for you to write about and send. The
 * page itself is only looked at: nothing is clicked, typed or run in it.
 */
export function PointAtPage({
  sessionId,
  url,
  onClose,
  crop = cropToFile,
}: {
  sessionId: string
  url: string
  onClose: () => void
  /** For tests, which have no canvas. */
  crop?: (img: HTMLImageElement, b: Box) => Promise<File | undefined>
}) {
  const id = useId()
  const [image, setImage] = useState<string>()
  const [error, setError] = useState<string>()
  const [start, setStart] = useState<{ x: number; y: number }>()
  const [box, setBox] = useState<Box>()
  const img = useRef<HTMLImageElement>(null)
  const back = useRef<HTMLElement | null>(null)
  useEffect(() => {
    back.current = document.activeElement as HTMLElement | null
    return () => back.current?.focus?.()
  }, [])
  useEffect(() => {
    let gone = false
    void api<{ image: string }>("GET", `/api/session/page-shot?session=${encodeURIComponent(sessionId)}&url=${encodeURIComponent(url)}`).then((r) => {
      if (gone) return
      if (r.ok && r.data?.image) setImage(r.data.image)
      else setError(r.error ?? "The page's picture could not be taken.")
    })
    return () => {
      gone = true
    }
  }, [sessionId, url])
  const real = () => ({ w: img.current?.naturalWidth || 1280, h: img.current?.naturalHeight || 800 })
  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const shownSize = () => ({ w: img.current?.clientWidth || real().w, h: img.current?.clientHeight || real().h })
  const shownBox = box && img.current ? { x: (box.x * shownSize().w) / real().w, y: (box.y * shownSize().h) / real().h, w: (box.w * shownSize().w) / real().w, h: (box.h * shownSize().h) / real().h } : undefined
  const use = async () => {
    if (!box || !img.current || box.w < 4 || box.h < 4) return
    const file = await crop(img.current, box)
    if (!file) {
      setError("That part could not be cut out of the picture.")
      return
    }
    composeIn(sessionId, pointText(url, box, real()), undefined, [file])
    onClose()
  }
  return createPortal(
    <div className="picture-viewer !cursor-default" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-h`}
        className="panel grid max-h-[92vh] w-[min(1100px,94vw)] gap-3 overflow-auto p-4"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <h2 id={`${id}-h`} className="m-0 text-[17px]">
          Point at part of the page
        </h2>
        <p className="m-0 text-[13px] text-mut">Drag a box over the part you mean. It goes into the prompt box as a picture, for you to say what to change.</p>
        {error ? (
          <p role="alert" className="m-0 font-semibold text-sev">
            {error}
          </p>
        ) : !image ? (
          <p className="m-0 text-mut">Taking a picture of {url}...</p>
        ) : (
          <div
            className="relative select-none"
            style={{ touchAction: "none", cursor: "crosshair" }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId)
              setStart(at(e))
              setBox(undefined)
            }}
            onPointerMove={(e) => {
              if (start) setBox(boxOf(start, at(e), shownSize(), real()))
            }}
            onPointerUp={(e) => {
              if (start) setBox(boxOf(start, at(e), shownSize(), real()))
              setStart(undefined)
            }}
          >
            <img ref={img} src={`data:image/png;base64,${image}`} alt={`A picture of ${url}`} className="block w-full" draggable={false} />
            {shownBox ? (
              <div
                aria-hidden="true"
                className="absolute border-2 border-acc"
                style={{ left: shownBox.x, top: shownBox.y, width: shownBox.w, height: shownBox.h, background: "color-mix(in srgb, var(--c-acc) 15%, transparent)" }}
              />
            ) : null}
          </div>
        )}
        <div className="flex gap-2">
          <button type="button" className="btn btn-primary" disabled={!box || box.w < 4 || box.h < 4} onClick={() => void use()}>
            Put it in the prompt
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
