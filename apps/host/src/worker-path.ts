import fs from "node:fs"
import { fileURLToPath } from "node:url"

/**
 * A worker script kept in apps/host/src. Run from source, it sits beside the code that starts it. In the package the
 * Host runs as one built file in apps/host/dist (scripts/bundle.mjs) and the sources are shipped beside it, so the
 * script is found in ../src. Without this, a worker started from the built Host pointed at a file that is not there.
 */
export function workerScript(name: string, from: string): URL {
  const here = new URL(`./${name}`, from)
  if (fs.existsSync(fileURLToPath(here))) return here
  return new URL(`../src/${name}`, from)
}
