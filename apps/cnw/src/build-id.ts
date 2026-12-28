import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

/**
 * Owner, 27 Dec (R-284): "When CNW is updated the iOS Home Screen app should detect that and offer a button to
 * update." What the page is built from, as a short hash of every file it serves (names and contents), so an open page
 * can tell the server now has another. Not the version number: compose.yml may set that to "latest", and a rebuild of
 * the same version with other pages is still news to an open page. Worked out once; a folder that is not there counts
 * as empty.
 */
export function buildId(dirs: readonly string[]): string {
  const h = crypto.createHash("sha256")
  const walk = (root: string, dir: string) => {
    let names: fs.Dirent[]
    try {
      names = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of names.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) walk(root, full)
      else if (e.isFile()) {
        h.update(path.relative(root, full).split(path.sep).join("/"))
        h.update("\0")
        h.update(fs.readFileSync(full))
        h.update("\0")
      }
    }
  }
  for (const d of dirs) {
    h.update(`${path.basename(d)}\0`)
    walk(d, d)
  }
  return h.digest("hex").slice(0, 16)
}
