// @vitest-environment jsdom
// Uplift phase 6: CNW's own page, against a stubbed server. Each computer on the board is a link a screen reader
// reads as one, inside a list item; the Needs you count shows what waits; and removing a computer opens the danger
// notice, Cancel first and focused, sending nothing until confirmed.
import fs from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it, vi } from "vitest"

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))
const sent: Array<{ method: string; url: string }> = []

beforeAll(async () => {
  const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
  document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/g, "")
  // jsdom has no showModal: the open attribute stands in for it.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "")
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open")
  }
  const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string }) => {
      sent.push({ method: init?.method ?? "GET", url })
      if (url === "/api/me") return json({ access: "user", user: "ana@example.com", email: "ana@example.com", role: "owner", csrf: "t", passkeys: true })
      if (url === "/api/board")
        return json({
          board: [{ id: "c1", label: "Laptop", tags: ["work"], online: true, pairedAt: "2026-11-01T10:00:00.000Z", sessions: { total: 1, working: 0, waiting: 1 }, waiting: [{ computer: "c1", computerLabel: "Laptop", requestId: "r1", tool: "Bash", project: "billing", risk: 40, since: new Date().toISOString() }] }],
          inbox: [{ computer: "c1", computerLabel: "Laptop", requestId: "r1", tool: "Bash", project: "billing", risk: 40, since: new Date().toISOString() }],
        })
      return json({})
    }),
  )
  // A plain script, not typed: imported by name so TypeScript does not look for its types.
  const page = "../public/cnw.js"
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("Board"))
})

describe("CNW's page", () => {
  it("lists each computer as a link inside a list item, and shows what needs you", () => {
    // Grouped under its first tag, with the tag as the group's heading.
    const group = document.querySelector('[role="list"][aria-label="work"]')!
    expect(group.previousElementSibling?.textContent).toBe("work")
    const link = group.querySelector<HTMLAnchorElement>(':scope > [role="listitem"] > a.item')!
    expect(link.getAttribute("href")).toBe("/app/?computer=c1")
    expect(link.getAttribute("role")).toBeNull()
    expect(link.getAttribute("aria-label")).toMatch(/Laptop: online, 1 waiting on you/)
    // Owner, 25 Nov: a computer opens in a new tab, without giving that tab a hold on this one, and says so.
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toBe("noopener")
    expect(link.getAttribute("aria-label")).toMatch(/Opens in a new tab.$/)
    expect(document.getElementById("needs")!.textContent).toBe("1 needs you")
    expect(document.getElementById("needs")!.classList.contains("on")).toBe(true)
  })

  // O64: Remove is on the Board too, and both name the pairing (its paired date), so two of one name are told apart.
  it("offers Remove on the Board, naming the pairing", () => {
    const b = document.querySelector<HTMLButtonElement>('main button[aria-label^="Remove the pairing Laptop"]')
    expect(b).not.toBeNull()
    expect(b!.getAttribute("aria-label")).toMatch(/Paired /)
  })

  it("asks before removing a computer, Cancel first and focused, and sends nothing when cancelled", async () => {
    location.hash = "#you"
    await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("You"))
    const remove = await vi.waitFor(() => {
      const b = document.querySelector<HTMLButtonElement>('button[aria-label^="Remove the pairing Laptop"]')
      expect(b).not.toBeNull()
      return b!
    })
    remove.click()
    const dialog = await vi.waitFor(() => {
      const d = document.querySelector("dialog[open]")
      expect(d).not.toBeNull()
      return d!
    })
    // The confirm says which pairing it is.
    expect(dialog.textContent).toMatch(/This pairing: Paired /)
    const buttons = [...dialog.querySelectorAll("button")].map((b) => b.textContent)
    expect(buttons).toEqual(["Cancel", "Remove it"])
    expect(document.activeElement?.textContent).toBe("Cancel")
    ;(dialog.querySelector("button") as HTMLButtonElement).click()
    await new Promise((r) => setTimeout(r, 20))
    expect(sent.some((x) => x.method === "DELETE")).toBe(false)
    expect(document.querySelector("dialog")).toBeNull()
  })
})
