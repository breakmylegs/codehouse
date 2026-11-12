// @vitest-environment jsdom
// Every Settings section has a (?) button that opens its documentation in a pane on the right (owner, 12 Nov: "At the
// moment it isnt clear to users what some settings are for"). Every section has documentation, none is left over, and
// it is written to the house style.
import fs from "node:fs"
import path from "node:path"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { SECTION_HELP } from "../src/settings/sectionHelp"
import { Settings } from "../src/surfaces/Settings"

vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: () => undefined }), Toaster: () => null }))
vi.mock("../src/lib/api", () => ({
  api: vi.fn(async (method: string, url: string) =>
    url === "/api/settings" && method === "GET"
      ? {
          ok: true,
          status: 200,
          data: {
            path: "C:\\Users\\x\\AppData\\Local\\Gatehouse\\config.json",
            saved: {},
            running: { redactTerms: [], phoneExpiryMs: 600_000, hardTimeoutMs: 1_800_000, checkpoints: { beforeEscalation: true, editBursts: true, burstWindowMs: 60_000 }, extremeCarryOn: { turns: 200, usd: 500 } },
            workspaceRootsInEffect: [],
            quietHoursInPolicy: null,
          },
        }
      : { ok: false, status: 404, error: "no route" },
  ),
}))
vi.mock("../src/components/UpdatesPanel", () => ({ UpdatesPanel: () => <p>Updates panel</p> }))
afterEach(cleanup)

const source = fs.readFileSync(path.join(import.meta.dirname, "..", "src", "surfaces", "Settings.tsx"), "utf8")
const groups = [...source.matchAll(/<Group\s+section="(\w+)"\s+title="([^"]+)"/g)].map((m) => `${m[1]}|${m[2]}`)

describe("documentation for every Settings section", () => {
  it("has an entry for every section, and none for a section that is not there", () => {
    expect(groups.length).toBeGreaterThan(40)
    expect(groups.filter((k) => !SECTION_HELP[k])).toEqual([])
    expect(Object.keys(SECTION_HELP).filter((k) => !groups.includes(k))).toEqual([])
  })

  it("says what each section is for in some detail, in the house style", () => {
    for (const [key, h] of Object.entries(SECTION_HELP)) {
      const all = [h.summary, ...h.body, ...(h.notes ?? [])]
      expect(h.summary.length, key).toBeGreaterThan(20)
      expect(h.body.length, key).toBeGreaterThan(0)
      expect(all.join(" ").length, key).toBeGreaterThan(250)
      for (const t of all) {
        expect(t, key).not.toMatch(/[\u2013\u2014`]/)
        expect(t, key).not.toMatch(/\bdocs\/|\.md\b/i)
      }
    }
  })

  it("opens a section's documentation in a pane on the right from its (?) button, and closes it", async () => {
    render(<Settings />)
    const nav = within(await screen.findByRole("navigation", { name: "Settings sections" }))
    fireEvent.click(nav.getByRole("button", { name: "Sessions" }))
    // The group keeps its name: the button does not become part of it.
    const group = await screen.findByRole("group", { name: "Extreme approval" })
    const button = within(group).getByRole("button", { name: "About Extreme approval" })
    expect(button.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(button)
    const pane = screen.getByRole("complementary", { name: "About Extreme approval" })
    expect(pane.textContent).toContain(SECTION_HELP["sessions|Extreme approval"]!.summary)
    expect(button.getAttribute("aria-expanded")).toBe("true")
    expect(document.activeElement?.textContent).toBe("Extreme approval")
    fireEvent.keyDown(window, { key: "Escape" })
    expect(screen.queryByRole("complementary", { name: "About Extreme approval" })).toBeNull()
    fireEvent.click(button)
    fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: "Close" }))
    expect(screen.queryByRole("complementary")).toBeNull()
  })
})
