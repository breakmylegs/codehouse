// Persona round, 20 Dec: a session's menu had about 90 actions in one list; its tools are now under headings.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import type { MenuItem } from "../src/components/Menu"
import { groupMenu, SESSION_MENU_GROUPS } from "../src/lib/menuGroups"

const item = (label: string): MenuItem => ({ label, onSelect: () => undefined })
const labels = (list: MenuItem[]) => list.map((i) => (i.kind === "heading" ? `# ${i.label}` : i.kind === "separator" ? "---" : i.label))

describe("the session menu's tools under headings", () => {
  it("puts each under its heading, in the groups' order, and a new one under More", () => {
    const out = groupMenu([item("Logs..."), item("Copy conversation"), item("Tests first..."), item("Test data..."), item("Something new...")])
    expect(labels(out)).toEqual([
      "# Share and export",
      "Copy conversation",
      "# Tests and debugging",
      "Logs...",
      "Tests first...",
      "Test data...",
      "# More",
      "Something new...",
    ])
  })

  it("has a heading for every tool the session menu lists now", () => {
    const here = path.dirname(fileURLToPath(import.meta.url))
    const src = fs.readFileSync(path.join(here, "../src/surfaces/Workspace.tsx"), "utf8")
    const block = src.slice(src.indexOf("...groupMenu(["), src.indexOf("    ]),", src.indexOf("...groupMenu([")))
    const found = [...block.matchAll(/label: (?:"([^"]+)"|[^,]*\? "([^"]+)" : "([^"]+)")/g)].flatMap((m) => [m[1], m[2], m[3]].filter(Boolean) as string[])
    // A guard that finds nothing proves nothing.
    expect(found.length).toBeGreaterThan(60)
    const starts = SESSION_MENU_GROUPS.flatMap((g) => g.starts)
    const loose = found.filter((l) => !starts.some((s) => l.startsWith(s)))
    expect(loose).toEqual([])
  })
})
