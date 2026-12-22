// @vitest-environment jsdom
// Persona round, 21 Dec (an approver on her phone): Server and Transfer only said "not for your role" to an approver,
// so her tab bar and More leave them out. The owner's menu (page.test.ts) keeps all five.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/me") return json({ access: "user", user: "ines@example.com", email: "ines@example.com", role: "approver", csrf: "t", passkeys: true })
      if (url === "/api/board") return json({ board: [], inbox: [] })
      return json({})
    }),
  )
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("Board"))
})

describe("CNW's menu for an approver", () => {
  it("leaves out Server and Transfer, on the tab bar and under More", async () => {
    const visible = [...document.querySelectorAll<HTMLAnchorElement>("#tabs a")].filter((a) => !a.hidden).map((a) => a.dataset.tab)
    expect(visible).toEqual(["board", "inbox", "fleet", "usage", "activity", "you", "more"])
    location.hash = "#more"
    window.dispatchEvent(new HashChangeEvent("hashchange"))
    await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("More"))
    expect([...document.querySelectorAll(".more-list a")].map((a) => a.getAttribute("href"))).toEqual(["#usage", "#activity", "#you"])
  })
})
