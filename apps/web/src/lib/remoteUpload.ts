/**
 * Owner, 21 Dec (through Home Ops, R-140): "When on a CNW session I want to be able to add files and images from my
 * local phone storage or by pasting something in." Through Neighbourhood Watch a file goes to the computer in one
 * message, which may be 4 MB at most, as base64 (a third larger). So a photo is made smaller first (its longest side
 * 2000 px, as a JPEG), which keeps a phone's photo well under; another file over the limit is refused with its size.
 */
export const REMOTE = import.meta.env.VITE_CODEHOUSE_REMOTE === "cnw"
/** The most a file may be through Neighbourhood Watch, before base64. */
export const REMOTE_MAX_BYTES = 2.5 * 1024 * 1024
const LONGEST = 2000
const QUALITY = 0.85

const isPicture = (f: File) => /^image\/(png|jpeg|gif|webp|heic|heif)$/.test(f.type)

/** A picture made small enough to send, or the file as it is when it already is (or cannot be drawn). */
export async function shrinkPicture(f: File, longest = LONGEST): Promise<File> {
  if (!isPicture(f) || f.type === "image/gif") return f
  if (f.size <= REMOTE_MAX_BYTES * 0.6 && f.type !== "image/heic" && f.type !== "image/heif") return f
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(f)
  } catch {
    return f
  }
  const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement("canvas")
  canvas.width = w
  canvas.height = h
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY))
  if (!blob) return f
  const name = f.name.replace(/\.[^.]+$/, "") + ".jpg"
  return new File([blob], name || "photo.jpg", { type: "image/jpeg" })
}

/**
 * The files ready to send through Neighbourhood Watch: pictures made smaller, and any still over the limit left out,
 * each named in what is returned so the window can say so. At the computer itself every file goes as it is.
 */
export async function readyToSend(files: File[]): Promise<{ ok: File[]; tooBig: string[] }> {
  if (!REMOTE) return { ok: files, tooBig: [] }
  const ok: File[] = []
  const tooBig: string[] = []
  for (const f of files) {
    const g = await shrinkPicture(f)
    if (g.size > REMOTE_MAX_BYTES) tooBig.push(`${f.name || "a file"} (${(f.size / 1024 / 1024).toFixed(1)} MB)`)
    else ok.push(g)
  }
  return { ok, tooBig }
}
