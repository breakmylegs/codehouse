/**
 * Owner, 12 Dec: "On CNW if I want to start a new session i can't open the file browser link. It does nothing."
 * Choose a folder... opened Windows' own folder window on this computer's screen, which nobody looks at when the page is
 * open through Neighbourhood Watch (or on a phone), so it waited. This lists folders for the page to browse itself:
 * folder names only, never files, starting from the places sessions work in (the policy's workspace roots and the
 * folders that hold your sessions' projects), and never outside them, links and ".." resolved first.
 */
import fs from "node:fs"
import path from "node:path"
import type { FastifyInstance } from "fastify"

/** Folders no one starts a session in: version control, dependencies, build output, caches. */
const SKIP = new Set(["node_modules", "dist", "build", "out", "coverage", "target", "vendor", "__pycache__", "$recycle.bin", "system volume information"])
const MAX = 300

export interface FolderDeps {
  /** Where browsing may start: the policy's workspace roots and the folders that hold sessions' projects. */
  roots: () => string[]
}

const same = (a: string, b: string) => (process.platform === "win32" || process.platform === "darwin" ? a.toLowerCase() === b.toLowerCase() : a === b)
const under = (child: string, root: string) => same(child, root) || (process.platform === "win32" || process.platform === "darwin" ? child.toLowerCase() : child).startsWith((process.platform === "win32" || process.platform === "darwin" ? root.toLowerCase() : root).replace(/[\\/]+$/, "") + path.sep)

function realDir(p: string): string | undefined {
  try {
    const r = fs.realpathSync.native(p)
    return fs.statSync(r).isDirectory() ? r : undefined
  } catch {
    return undefined
  }
}

/** The roots that exist, real paths, without one that sits inside another. */
export function folderRoots(candidates: string[]): string[] {
  const real = [...new Set(candidates.filter((c) => typeof c === "string" && c.trim() && !c.includes("\0")).map((c) => realDir(c)).filter((r): r is string => Boolean(r)))]
  return real.filter((r) => !real.some((o) => o !== r && !same(o, r) && under(r, o))).sort((a, b) => a.localeCompare(b))
}

/** The folders in a folder that may be browsed, or why not. */
export function listFolders(dir: string, roots: string[]): { path: string; parent?: string; folders: Array<{ name: string; path: string }>; more: number } | { error: string; status: number } {
  if (dir.includes("\0") || dir.length > 4096) return { error: "That is not a folder.", status: 400 }
  const real = realDir(dir)
  if (!real) return { error: "That folder is not there.", status: 404 }
  const root = roots.find((r) => under(real, r))
  if (!root) return { error: "That folder is outside the places sessions work in.", status: 403 }
  let names: fs.Dirent[]
  try {
    names = fs.readdirSync(real, { withFileTypes: true })
  } catch {
    return { error: "That folder cannot be read.", status: 403 }
  }
  const folders = names
    .filter((d) => (d.isDirectory() || d.isSymbolicLink()) && !d.name.startsWith(".") && !SKIP.has(d.name.toLowerCase()))
    .map((d) => path.join(real, d.name))
    // A link is followed only to a folder that is still inside a root.
    .filter((p) => {
      const r = realDir(p)
      return Boolean(r && roots.some((x) => under(r, x)))
    })
    .map((p) => ({ name: path.basename(p), path: p }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
  const up = path.dirname(real)
  return {
    path: real,
    ...(!same(real, root) && roots.some((r) => under(up, r)) ? { parent: up } : {}),
    folders: folders.slice(0, MAX),
    more: Math.max(0, folders.length - MAX),
  }
}

export function registerFolderRoutes(app: FastifyInstance, deps: FolderDeps): void {
  app.get("/api/folders", async (req, reply) => {
    const roots = folderRoots(deps.roots())
    const q = req.query as { path?: unknown }
    if (typeof q.path !== "string" || !q.path) return { roots: roots.map((r) => ({ name: path.basename(r) || r, path: r })) }
    const r = listFolders(q.path, roots)
    if ("error" in r) return reply.code(r.status).send({ error: r.error })
    return r
  })
}
