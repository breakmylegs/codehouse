import { api } from "./api"

/**
 * Owner, 24 Dec: "I tried to add a video to a session through CNW and it says it needs to be under 2.5MB. That needs
 * fixed." Through Neighbourhood Watch one request reaches the computer in a message of at most 4 MB, so a file over
 * PART_BYTES goes in parts of that size (/api/files/attach-part), in order, and the computer puts it together. The
 * same at the computer itself, where one request was limited to 20 MB. Matches the Host's attach-api.ts.
 */
export const PART_BYTES = 2 * 1024 * 1024
export const MAX_FILE_BYTES = 250 * 1024 * 1024

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "")
    reader.onerror = () => reject(reader.error ?? new Error("The file could not be read."))
    reader.readAsDataURL(blob)
  })

const uploadId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("")

/**
 * Sends one file to a session's attachments and gives its path in the session folder, or the reason it was not sent.
 * progress is told the share sent so far (0 to 1) for a file sent in parts.
 */
export async function sendFile(
  session: string,
  f: File,
  progress?: (done: number) => void,
): Promise<{ rel: string } | { error: string }> {
  if (f.size === 0) return { error: "it is empty" }
  if (f.size > MAX_FILE_BYTES) return { error: `over ${MAX_FILE_BYTES / 1024 / 1024} MB, so it was not attached` }
  if (f.size <= PART_BYTES) {
    const r = await api<{ rel: string }>("POST", "/api/files/attach-data", {
      session,
      kind: "file",
      name: f.name,
      type: f.type || "application/octet-stream",
      data: await base64(f),
    })
    return r.ok && r.data ? { rel: r.data.rel } : { error: r.error ?? "it was not attached" }
  }
  const upload = uploadId()
  const total = Math.ceil(f.size / PART_BYTES)
  for (let index = 0; index < total; index++) {
    const data = await base64(f.slice(index * PART_BYTES, (index + 1) * PART_BYTES))
    const r = await api<{ rel?: string }>("POST", "/api/files/attach-part", {
      session,
      upload,
      index,
      total,
      ...(index === 0 ? { name: f.name, type: f.type || "application/octet-stream" } : {}),
      data,
    })
    if (!r.ok) return { error: r.error ?? "it was not attached" }
    progress?.((index + 1) / total)
    if (index === total - 1) return r.data?.rel ? { rel: r.data.rel } : { error: "it was not attached" }
  }
  return { error: "it was not attached" }
}
