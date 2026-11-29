// @vitest-environment jsdom
// O56, 5: the Activity tab lists what happened by day, each session's entry opening that session in a new tab, filters by
// kind (kept for the tab), and says when the feed is switched off.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  history.replaceState(null, "", "/#activity")
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/me") return json({ access: "user", user: "vi@example.com", email: "vi@example.com", role: "viewer", csrf: "t", passkeys: true })
      if (url === "/api/board") return json({ board: [], inbox: [], fleet: [] })
      if (url.startsWith("/api/activity"))
        return json({
          on: true,
          entries: [
            { at: "2026-11-29T11:05:00.000Z", computer: "c1", computerLabel: "Laptop", kind: "finished", session: "s1", project: "billing" },
            { at: "2026-11-29T09:00:00.000Z", computer: "c2", computerLabel: "Desktop", kind: "offline" },
            { at: "2026-11-28T16:30:00.000Z", computer: "c1", computerLabel: "Laptop", kind: "waiting", project: "docs" },
          ],
        })
      return { ok: false, status: 404, json: async () => ({ error: "Not here." }) }
    }),
  )
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("Activity"), { timeout: 10_000 })
  await vi.waitFor(() => expect(document.querySelectorAll("main h2").length).toBeGreaterThan(0))
})

const days = () => [...document.querySelectorAll<HTMLElement>("main h2")].map((h) => h.textContent)
const rows = () => [...document.querySelectorAll<HTMLElement>('main [role="listitem"]')].map((r) => r.textContent)

describe("the Activity tab (O56, 5)", () => {
  it("lists what happened by day, newest first, a session's entry opening it in a new tab", () => {
    expect(days()).toEqual(["2026-11-29", "2026-11-28"])
    expect(rows()).toEqual(["11:05Laptop: a session finished, billing", "09:00Desktop went offline", "16:30Laptop: a request waited on you, docs"])
    const link = document.querySelector<HTMLAnchorElement>('main [role="listitem"] a')!
    expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual(["/app/?computer=c1&session=s1", "_blank"])
    // A viewer has no settings.
    expect(document.body.textContent).not.toContain("Daily digest")
  })

  it("filters by kind, keeping the choice for the tab", async () => {
    const pick = document.querySelector<HTMLSelectElement>('select[aria-label="What happened"]')!
    pick.value = "offline"
    pick.dispatchEvent(new Event("change"))
    await vi.waitFor(() => expect(rows()).toEqual(["09:00Desktop went offline"]))
    expect(sessionStorage.getItem("cnw-activity-kind")).toBe("offline")
  })
})
