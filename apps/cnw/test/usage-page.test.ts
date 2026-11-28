// @vitest-environment jsdom
// O56, feature 4: CNW's Usage page: the total, then by computer, project and model, for today, 7 days or 30 days (kept
// for the tab), naming any computer that could not be asked.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const asked: string[] = []
const usage = (days: number) => ({
  days,
  from: days === 1 ? "2026-11-28" : "2026-11-22",
  to: "2026-11-28",
  total: { costUsd: 1234.5, tokens: 2_500_000 },
  byComputer: [{ key: "c1", label: "Laptop", costUsd: 1234.5, tokens: 2_500_000 }],
  byProject: [{ key: "billing", label: "billing", costUsd: 1000, tokens: 2_000_000 }],
  byModel: [{ key: "opus", label: "opus", costUsd: 6.25, tokens: 1500 }],
  unsplit: { costUsd: 0, tokens: 0 },
  missing: [{ id: "c2", label: "Desktop" }],
  plans: [{ id: "c1", label: "Laptop", plan: "enterprise", limits: [{ label: "5-hour limit", percent: 42 }, { label: "Weekly, all models", percent: 85 }] }],
})

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  history.replaceState(null, "", "/#usage")
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/me") return json({ access: "user", user: "ana@example.com", email: "ana@example.com", role: "owner", csrf: "t", passkeys: true })
      if (url === "/api/board") return json({ board: [], inbox: [], fleet: [] })
      if (url.startsWith("/api/usage")) {
        asked.push(url)
        return json(usage(Number(new URL(url, "https://x").searchParams.get("days"))))
      }
      return { ok: false, status: 404, json: async () => ({ error: "Not here." }) }
    }),
  )
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.querySelector(".usage-total")).toBeTruthy(), { timeout: 10_000 })
})

describe("the Usage page (O56)", () => {
  it("shows the total and each breakdown, and names a computer it could not ask", () => {
    expect(document.querySelector("main h1")?.textContent).toBe("Usage")
    expect(document.querySelector(".usage-total")?.textContent).toBe("$1,235 at API prices, 2.5 million tokens, 2026-11-22 to 2026-11-28")
    const list = (name: string) => [...document.querySelectorAll(`[role="list"][aria-label="${name}"] [role="listitem"]`)].map((r) => r.textContent)
    expect(list("By computer")).toEqual(["Laptop$1,235, 2.5 million tokens"])
    expect(list("By project")).toEqual(["billing$1,000, 2.0 million tokens"])
    expect(list("By model")).toEqual(["opus$6.25, 2 thousand tokens"])
    expect(document.body.textContent).toContain("Not counted, as they could not be asked: Desktop.")
    expect(list("Plan limits")).toEqual(["Laptop (enterprise)5-hour limit 42%, Weekly, all models 85%"])
    // 80% and over stands out.
    expect([...document.querySelectorAll(".usage-near")].map((e) => e.textContent)).toEqual([", Weekly, all models 85%"])
  })

  it("starts at 7 days and keeps the range chosen for the tab", async () => {
    expect(asked[0]).toBe("/api/usage?days=7")
    ;[...document.querySelectorAll<HTMLButtonElement>('[aria-label="Range"] button')].find((b) => b.textContent === "Today")!.click()
    await vi.waitFor(() => expect(document.querySelector(".usage-total")?.textContent).toContain("today"))
    expect(asked.at(-1)).toBe("/api/usage?days=1")
    expect(sessionStorage.getItem("cnw-usage-days")).toBe("1")
    expect(document.querySelector('[aria-label="Range"] button[aria-pressed="true"]')?.textContent).toBe("Today")
  })
})
