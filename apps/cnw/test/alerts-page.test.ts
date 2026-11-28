// @vitest-environment jsdom
// O56, feature 2: a channel on the Server page says what it tells of, and a new one is added with the kinds ticked;
// requests waiting are ticked to start with, as before.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const sent: Array<{ url: string; body: unknown }> = []

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  history.replaceState(null, "", "/#server")
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === "POST") sent.push({ url, body: JSON.parse(init.body ?? "{}") })
      if (url === "/api/me") return json({ access: "user", user: "ana@example.com", email: "ana@example.com", role: "owner", csrf: "t", passkeys: true })
      if (url === "/api/board") return json({ board: [], inbox: [], fleet: [] })
      if (url === "/api/channels")
        return json({ channels: [{ id: "k1", kind: "ntfy", on: true, config: { url: "https://ntfy.sh/ana" }, rule: { minRisk: 0, kinds: ["finished", "pr"] } }, { id: "k2", kind: "ntfy", on: true, config: { url: "https://ntfy.sh/old" }, rule: { minRisk: 70 } }] })
      if (init?.method === "POST") return json({})
      // Every other panel: as if it had nothing to show.
      return { ok: false, status: 404, json: async () => ({ error: "Not here." }) }
    }),
  )
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.body.textContent).toContain("Add a channel"), { timeout: 10_000 })
})

describe("alert kinds on the Server page (O56)", () => {
  it("says what each channel tells of, an older one requests only", () => {
    const text = document.body.textContent ?? ""
    expect(text).toContain("ntfy (ntfy.sh): finished, pull request opened; every request")
    expect(text).toContain("ntfy (ntfy.sh): needs me; High and Severe requests")
  })

  it("adds a channel with the kinds ticked, requests waiting ticked to start with", async () => {
    const form = [...document.querySelectorAll("h2")].find((h) => h.textContent === "Add a channel")!.parentElement!
    const box = (k: string) => form.querySelector<HTMLInputElement>(`fieldset.kinds input[value="${k}"]`)!
    expect(box("needs-me").checked).toBe(true)
    expect(box("stalled").checked).toBe(false)
    box("stalled").click()
    box("offline").click()
    form.querySelector<HTMLInputElement>("input[autocomplete=off]")!.value = "https://ntfy.sh/ana-new"
    ;[...form.querySelectorAll("button")].find((b) => b.textContent === "Add it")!.click()
    await vi.waitFor(() => expect(sent.find((s) => s.url === "/api/channels")).toBeTruthy())
    expect((sent.find((s) => s.url === "/api/channels")!.body as { rule: { kinds: string[] } }).rule.kinds).toEqual(["needs-me", "stalled", "offline"])
  })
})
