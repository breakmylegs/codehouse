// @vitest-environment jsdom
// O56: CNW's Sessions page, the fleet view: every session on every computer as a row that opens it on its computer in
// a new tab (the address names the session), its PR links beside it; filters by computer, project and state, and a
// search box, kept for the tab.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const fleet = [
  { computer: "c1", computerLabel: "Laptop", sessionId: "s4", title: "Deploy", project: "infra", state: "waiting", kind: "code", activeAt: new Date().toISOString(), waiting: 1 },
  { computer: "c2", computerLabel: "Desktop", sessionId: "s1", title: "CSV export", project: "billing", state: "working", kind: "code", branch: "feat/csv", model: "opus", contextPct: 61, activeAt: new Date().toISOString(), prs: [{ url: "https://github.com/acme/billing/pull/42", number: 42 }], waiting: 0 },
  { computer: "c2", computerLabel: "Desktop", sessionId: "s2", title: "Docs", project: "docs", state: "stalled", kind: "code", waiting: 0 },
]

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  history.replaceState(null, "", "/#fleet")
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/me") return json({ access: "user", user: "ana@example.com", email: "ana@example.com", role: "owner", csrf: "t", passkeys: true })
      if (url === "/api/board") return json({ board: [], inbox: [], fleet })
      return json({})
    }),
  )
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("Sessions"))
})

const rows = () => [...document.querySelectorAll<HTMLElement>('[role="list"][aria-label="Sessions"] > [role="listitem"]')]

describe("the Sessions page (O56)", () => {
  it("lists each session as a link that opens it on its computer in a new tab, with its PRs beside it", () => {
    expect(rows().map((r) => r.dataset.state)).toEqual(["waiting", "working", "stalled"])
    const open = rows()[1]!.querySelector<HTMLAnchorElement>("a.fleet-open")!
    expect(open.getAttribute("href")).toBe("/app/?computer=c2&session=s1")
    expect(open.getAttribute("target")).toBe("_blank")
    expect(open.getAttribute("rel")).toBe("noopener")
    expect(open.getAttribute("aria-label")).toBe("CSV export on Desktop: Working. Opens in a new tab.")
    expect(open.textContent).toContain("Desktop, billing, branch feat/csv, opus, context 61% full")
    const pr = rows()[1]!.querySelector<HTMLAnchorElement>(".fleet-prs a")!
    expect([pr.textContent, pr.getAttribute("href"), pr.getAttribute("target")]).toEqual(["PR #42", "https://github.com/acme/billing/pull/42", "_blank"])
    // What needs you is lit.
    expect(rows()[0]!.classList.contains("lit")).toBe(true)
    expect(rows()[1]!.classList.contains("lit")).toBe(false)
  })

  it("filters by computer and state, and searches, keeping the filter for the tab", async () => {
    const computer = document.querySelector<HTMLSelectElement>('select[aria-label="Computer"]')!
    computer.value = "c2"
    computer.dispatchEvent(new Event("change"))
    await vi.waitFor(() => expect(rows().map((r) => r.dataset.state)).toEqual(["working", "stalled"]))
    const search = document.querySelector<HTMLInputElement>("#fleet-search")!
    search.value = "csv"
    search.dispatchEvent(new Event("input"))
    expect(rows()).toHaveLength(1)
    expect(JSON.parse(sessionStorage.getItem("cnw.fleet")!)).toMatchObject({ computer: "c2", q: "csv" })
    search.value = "nothing like this"
    search.dispatchEvent(new Event("input"))
    expect(document.querySelector('[aria-label="Sessions"]')!.textContent).toBe("No session matches.")
  })
})
