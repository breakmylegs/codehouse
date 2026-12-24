import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { FastifyInstance, FastifyReply } from "fastify"
import type { AdminContext } from "./api.js"
import { insideRoot } from "./files-api.js"

/**
 * Attachments for the composer. A file inside the session folder is mentioned where it is. A file from elsewhere,
 * or a picture pasted or dropped into the composer, is copied into the session folder under .codehouse/attachments so
 * Claude can read it without leaving the folder. A file the policy floor would refuse to read (secrets, keys) is
 * never copied. Every copy is recorded in the audit log by name.
 */
const MAX_ATTACH = 20 * 1024 * 1024
const PICTURE = /^image\/(png|jpeg|gif|webp)$/
/**
 * Owner, 24 Dec: "I tried to add a video to a session through CNW and it says it needs to be under 2.5MB. That needs
 * fixed." Through Neighbourhood Watch one request reaches the computer in one message of at most 4 MB, so a larger file
 * comes in parts (attach-part), each at most PART_BYTES before base64, in order, and is put together here.
 */
export const PART_BYTES = 2 * 1024 * 1024
export const MAX_PARTS_FILE = 250 * 1024 * 1024
const UPLOAD_IDLE_MS = 10 * 60_000
const MAX_UPLOADS = 4

const bad = (reply: FastifyReply, status: number, error: string) =>
  reply.code(status).header("cache-control", "no-store").send({ error })

export type FilePicker = () => Promise<string[]>

/** The Windows file window, several files at once. The script is fixed; nothing from the request reaches it. */
export const pickFilesWithWindows: FilePicker = () =>
  new Promise((resolve, reject) => {
    if (process.platform !== "win32") {
      reject(new Error("Choosing files in a window is only available on Windows."))
      return
    }
    const script = [
      "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
      "Add-Type -AssemblyName System.Windows.Forms",
      "$f = New-Object System.Windows.Forms.Form; $f.TopMost = $true; $f.ShowInTaskbar = $false",
      "$f.StartPosition = 'Manual'; $f.Location = New-Object System.Drawing.Point(-2000, -2000); $f.Show()",
      "$d = New-Object System.Windows.Forms.OpenFileDialog; $d.Multiselect = $true; $d.Title = 'Add files or photos'",
      'if ($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write(($d.FileNames -join "`n")) }',
      "$f.Close()",
    ].join("; ")
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-STA", "-Command", script],
      {
        stdio: ["ignore", "pipe", "ignore"],
        windowsHide: true,
      },
    )
    const chunks: Buffer[] = []
    child.stdout.on("data", (c: Buffer) => chunks.push(c))
    child.on("error", reject)
    child.on("exit", () =>
      resolve(
        Buffer.concat(chunks)
          .toString("utf8")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean),
      ),
    )
  })

function safeName(name: string): string {
  const base =
    path
      .basename(name)
      .replace(/[^A-Za-z0-9._ -]/g, "_")
      .slice(0, 80) || "file"
  return `${randomBytes(3).toString("hex")}-${base}`
}

export function registerAttachRoutes(
  app: FastifyInstance,
  ctx: AdminContext & { sessionCwd?: (id: string) => string | undefined; pickFiles?: FilePicker },
): void {
  const rootOf = (id: unknown) => (typeof id === "string" ? ctx.sessionCwd?.(id) : undefined)
  const blocked = async (abs: string, cwd: string) =>
    (await ctx.engine.evaluate({ toolName: "Read", input: { file_path: abs } }, { cwd }))
      .outcome === "deny"
  // CH-08: a picture of the screen from the quick prompt is recorded as what it is, since pictures are not redacted.
  const audit = (session: string, cwd: string, names: string[], capture = false) =>
    ctx.audit.record({
      session,
      event: capture ? "screen_capture" : "files_attached",
      channel: "desktop",
      tool: "attach",
      cwd,
      input: { names },
      verdict: {
        outcome: "allow",
        ruleId: capture ? "screen-capture" : "files-attached",
        reason: capture
          ? "A picture of the screen was attached from the quick prompt. Pictures are not redacted."
          : "Files were attached to a prompt from the desktop.",
        risk: 0,
        decidedBy: "human-desktop",
        policyHash: ctx.store.current?.hash ?? "",
      },
      latencyMs: 0,
    })

  /** Copies one file into the attachments folder and returns its path relative to the session folder. */
  const copyIn = (cwd: string, name: string, bytes: Buffer): string => {
    const dir = path.join(cwd, ".codehouse", "attachments")
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, safeName(name))
    fs.writeFileSync(file, bytes)
    return path.relative(cwd, file).split(path.sep).join("/")
  }

  app.post("/api/files/pick-files", async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    const cwd = rootOf(b.session)
    if (!cwd) return bad(reply, 404, "That session is not running.")
    if (!ctx.pickFiles) return bad(reply, 501, "Choosing files in a window is not available here.")
    try {
      return { paths: await ctx.pickFiles() }
    } catch (e) {
      return bad(reply, 500, (e as Error).message)
    }
  })

  app.post("/api/files/attach", async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    const cwd = rootOf(b.session)
    if (!cwd) return bad(reply, 404, "That session is not running.")
    const paths = Array.isArray(b.paths)
      ? b.paths.filter((p): p is string => typeof p === "string").slice(0, 20)
      : []
    if (paths.length === 0) return bad(reply, 400, "Give the files to attach.")
    const out: Array<{ path: string; rel?: string; error?: string }> = []
    const copied: string[] = []
    for (const p of paths) {
      if (!path.isAbsolute(p) || !fs.existsSync(p) || !fs.statSync(p).isFile()) {
        out.push({ path: p, error: "That file is not there." })
        continue
      }
      if (await blocked(p, cwd)) {
        out.push({ path: p, error: "That file is blocked by the policy and was not attached." })
        continue
      }
      const inside = insideRoot(cwd, path.relative(cwd, p))
      if (inside.abs) {
        out.push({
          path: p,
          rel: path.relative(fs.realpathSync.native(cwd), inside.abs).split(path.sep).join("/"),
        })
        continue
      }
      if (fs.statSync(p).size > MAX_ATTACH) {
        out.push({ path: p, error: "That file is over 20 MB." })
        continue
      }
      const rel = copyIn(cwd, p, fs.readFileSync(p))
      copied.push(path.basename(p))
      out.push({ path: p, rel })
    }
    if (copied.length) await audit(String(b.session), cwd, copied)
    return { files: out }
  })

  // A picture pasted or dropped into the composer, or any file dropped on it (kind "file", owner 1 Nov). A dropped
  // file arrives as its bytes and name, with no path, so its name goes through the policy as Add files does: a
  // secrets file (.env, keys) is refused and never written.
  app.post("/api/files/attach-data", { bodyLimit: 30 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    const cwd = rootOf(b.session)
    if (!cwd) return bad(reply, 404, "That session is not running.")
    const type = typeof b.type === "string" ? b.type : ""
    const picture = PICTURE.test(type)
    if (!picture && b.kind !== "file")
      return bad(reply, 415, "Only png, jpeg, gif and webp pictures can be pasted.")
    const given = typeof b.name === "string" ? path.basename(b.name.trim()) : ""
    if (!picture && !given) return bad(reply, 400, "A dropped file needs its name.")
    const data = typeof b.data === "string" ? Buffer.from(b.data, "base64") : Buffer.alloc(0)
    if (data.length === 0 || data.length > MAX_ATTACH)
      return bad(
        reply,
        413,
        picture ? "The picture is empty or over 20 MB." : "The file is empty or over 20 MB.",
      )
    if (!picture && (await blocked(path.join(cwd, given), cwd)))
      return bad(reply, 403, "That file is blocked by the policy and was not attached.")
    const ext = type.split("/")[1] === "jpeg" ? "jpg" : type.split("/")[1]
    const name = given || `pasted.${ext}`
    const rel = copyIn(cwd, name, data)
    await audit(
      String(b.session),
      cwd,
      [path.basename(rel)],
      picture && b.source === "screen-capture",
    )
    return { rel }
  })

  // A file sent in parts: part 0 names it (checked against the policy before anything is written), each part comes in
  // order, and the last puts it in the attachments folder and records it. An upload left idle for ten minutes, or
  // one that goes wrong, is removed.
  const uploads = new Map<string, { session: string; cwd: string; name: string; file: string; next: number; total: number; bytes: number; at: number }>()
  const drop = (id: string) => {
    const u = uploads.get(id)
    uploads.delete(id)
    if (u) fs.rmSync(u.file, { force: true })
  }
  const sweep = (now: number) => {
    for (const [id, u] of uploads) if (now - u.at > UPLOAD_IDLE_MS) drop(id)
  }
  app.post("/api/files/attach-part", { bodyLimit: Math.ceil(PART_BYTES * 1.4) + 64 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, unknown>
    const now = Date.now()
    sweep(now)
    const id = typeof b.upload === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(b.upload) ? b.upload : undefined
    const index = typeof b.index === "number" && Number.isInteger(b.index) && b.index >= 0 ? b.index : -1
    const total = typeof b.total === "number" && Number.isInteger(b.total) && b.total >= 1 ? b.total : 0
    if (!id || index < 0 || !total || index >= total) return bad(reply, 400, "Give the upload, its part and how many parts there are.")
    if (total > Math.ceil(MAX_PARTS_FILE / PART_BYTES)) return bad(reply, 413, `A file may be up to ${MAX_PARTS_FILE / 1024 / 1024} MB.`)
    const data = typeof b.data === "string" ? Buffer.from(b.data, "base64") : Buffer.alloc(0)
    if (data.length === 0 || data.length > PART_BYTES) return bad(reply, 413, "Each part must hold up to 2 MB.")
    let u = uploads.get(id)
    if (index === 0) {
      if (u) drop(id)
      const cwd = rootOf(b.session)
      if (!cwd) return bad(reply, 404, "That session is not running.")
      const given = typeof b.name === "string" ? path.basename(b.name.trim()) : ""
      if (!given) return bad(reply, 400, "A file needs its name.")
      if (await blocked(path.join(cwd, given), cwd)) return bad(reply, 403, "That file is blocked by the policy and was not attached.")
      if (uploads.size >= MAX_UPLOADS) return bad(reply, 429, "Several files are being sent already. Try again when they are done.")
      const dir = path.join(cwd, ".codehouse", "attachments", ".incoming")
      fs.mkdirSync(dir, { recursive: true })
      u = { session: String(b.session), cwd, name: given, file: path.join(dir, `${id}.part`), next: 0, total, bytes: 0, at: now }
      fs.writeFileSync(u.file, Buffer.alloc(0))
      uploads.set(id, u)
    }
    if (!u || u.session !== b.session || u.total !== total) return bad(reply, 409, "That upload is not under way. Send the file again.")
    if (index !== u.next) {
      drop(id)
      return bad(reply, 409, "A part came out of order. Send the file again.")
    }
    if (u.bytes + data.length > MAX_PARTS_FILE) {
      drop(id)
      return bad(reply, 413, `A file may be up to ${MAX_PARTS_FILE / 1024 / 1024} MB.`)
    }
    fs.appendFileSync(u.file, data)
    u.bytes += data.length
    u.next++
    u.at = now
    if (index < total - 1) return { received: index }
    uploads.delete(id)
    const dir = path.join(u.cwd, ".codehouse", "attachments")
    const dest = path.join(dir, safeName(u.name))
    fs.renameSync(u.file, dest)
    await audit(u.session, u.cwd, [path.basename(dest)])
    return { rel: path.relative(u.cwd, dest).split(path.sep).join("/") }
  })
}
