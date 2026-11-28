// @vitest-environment jsdom
// O56, feature 6: the Server page's audit log filters by words and dates, and its Download CSV link carries the same
// filters.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const asked: string[] = []

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  history.replaceState(null, "", "/#server")
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/me") return json({ access: "user", user: "ana@example.com", email: "ana@example.com", role: "owner", csrf: "t", passkeys: true })
      if (url === "/api/board") return json({ board: [], inbox: [], fleet: [] })
      if (url.startsWith("/api/audit?")) {
        asked.push(url)
        return json({ entries: url.includes("q=") ? [] : [{ at: "2026-11-28T10:00:00.000Z", user: "ana@example.com", action: "channel-added", detail: "ntfy" }], total: 1 })
      }
      return { ok: false, status: 404, json: async () => ({ error: "Not here." }) }
    }),
  )
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.querySelector('[role="list"][aria-label="Audit log"] [role="listitem"]')).toBeTruthy(), { timeout: 10_000 })
})

describe("the audit log's filters (O56)", () => {
  it("searches as you type and points Download CSV at the same filter", async () => {
    const csv = [...document.querySelectorAll<HTMLAnchorElement>("a.btn")].find((a) => a.textContent === "Download CSV")!
    expect(csv.getAttribute("href")).toBe("/api/audit.csv")
    const words = document.querySelector<HTMLInputElement>('input[aria-label="Search the audit log"]')!
    words.value = "channel"
    words.dispatchEvent(new Event("input"))
    const from = document.querySelector<HTMLInputElement>('input[aria-label="From"]')!
    from.value = "2026-11-01"
    from.dispatchEvent(new Event("change"))
    await vi.waitFor(() => expect(csv.getAttribute("href")).toBe("/api/audit.csv?q=channel&from=2026-11-01"))
    expect(asked.at(-1)).toBe("/api/audit?limit=30&q=channel&from=2026-11-01")
    await vi.waitFor(() => expect(document.body.textContent).toContain("Nothing matches."))
  })
})
