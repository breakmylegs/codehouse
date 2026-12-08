// The phone's demo build (vite.demo.config.ts) swaps ./core and ./storage for stand-ins in src/demo, for looking at the
// screens without a Relay or Face ID. Each stand-in must offer every value the app takes from the real file, or the demo
// build fails (it did, unnoticed, until 8 Dec).
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const src = path.resolve(__dirname, "../src")
const read = (f: string) => fs.readFileSync(path.join(src, f), "utf8")

/** The values (not types) imported from a module, across the app's own files. */
function imported(from: string): Set<string> {
  const names = new Set<string>()
  for (const f of fs.readdirSync(src).filter((n) => /\.tsx?$/.test(n) && n !== `${from.slice(2)}.ts`)) {
    for (const m of read(f).matchAll(new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*"${from.replace(".", "\\.")}"`, "g"))) {
      for (const part of m[1]!.split(",").map((p) => p.trim()).filter(Boolean)) {
        if (!part.startsWith("type ")) names.add(part.split(/\s+as\s+/)[0]!)
      }
    }
  }
  return names
}
function exported(file: string): Set<string> {
  const text = read(file)
  const names = new Set<string>()
  for (const m of text.matchAll(/export\s+(?:async\s+)?(?:const|function|class|let)\s+(\w+)/g)) names.add(m[1]!)
  return names
}

describe("the phone's demo build", () => {
  it.each(["./core", "./storage"])("offers every value the app takes from %s", (from) => {
    const have = exported(`demo/${from.slice(2)}.ts`)
    expect([...imported(from)].filter((n) => !have.has(n))).toEqual([])
  })
})
