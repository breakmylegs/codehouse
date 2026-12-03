/**
 * E-038 (enhancements rank 38, 3 Dec; ADR 0074): a changed image in the Changes pane shown as images, side by side, as
 * a swipe and as an overlay, with their sizes, instead of a line that says "binary". Agents change icons and
 * screenshots; "changed" alone says nothing.
 *
 *  - Only a file the Changes pane lists (changed since the session's checkpoint, the secret files left out as there),
 *    an image by its name (PNG, JPEG, GIF, WebP, SVG), at most 5 MB a version.
 *  - The window draws them in <img>, where a browser never runs an SVG's scripts or lets it fetch anything: sandboxed,
 *    as artifacts are (ADR 0003).
 */
import { execFile } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { changesSince } from "@gatehouse/shared/node"

export const IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
}
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const imageType = (file: string): string | undefined => IMAGE_TYPES[path.extname(file).toLowerCase()]

export interface ImageVersions {
  path: string
  /** data: addresses, ready for <img>. */
  before?: string
  after?: string
  beforeBytes?: number
  afterBytes?: number
}

function gitBuffer(cwd: string, args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    execFile("git", args, { cwd, windowsHide: true, timeout: 15_000, maxBuffer: MAX_IMAGE_BYTES + 1024, encoding: "buffer" }, (e, out) =>
      e ? reject(e) : resolve(out as Buffer),
    ),
  )
}

const dataUrl = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString("base64")}`

/** The image as it was at the checkpoint and as it is now. */
export async function imageVersions(cwd: string, ref: string, file: string, excludeGlobs?: readonly string[]): Promise<ImageVersions> {
  const type = imageType(file)
  if (!type) throw new Error("That file is not an image Codehouse shows.")
  const { commit, files } = await changesSince(cwd, ref, excludeGlobs)
  const f = files.find((x) => x.path === file)
  if (!f) throw new Error("That file is not one this session changed since the checkpoint.")
  const top = (await gitBuffer(cwd, ["rev-parse", "--show-toplevel"])).toString("utf8").trim()
  const out: ImageVersions = { path: f.path }
  if (f.change !== "added") {
    const size = Number((await gitBuffer(top, ["cat-file", "-s", `${commit}:${f.path}`])).toString("utf8").trim())
    if (size <= MAX_IMAGE_BYTES) {
      const bytes = await gitBuffer(top, ["cat-file", "blob", `${commit}:${f.path}`])
      out.before = dataUrl(type, bytes)
      out.beforeBytes = bytes.length
    }
  }
  if (f.change !== "deleted") {
    const full = path.join(top, ...f.path.split("/"))
    const st = fs.statSync(full)
    if (st.isFile() && st.size <= MAX_IMAGE_BYTES) {
      const bytes = fs.readFileSync(full)
      out.after = dataUrl(type, bytes)
      out.afterBytes = bytes.length
    }
  }
  return out
}
