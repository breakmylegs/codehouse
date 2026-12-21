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
    // Review, 19 Dec (CNW 14): and in the tab's title.
    expect(document.title).toMatch(/^\(1\) /)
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
  // Owner, 9 Dec (ADR 0087): CNW on a phone. Board, Inbox and Sessions on the tab bar, the rest under More, which lists
  // them; the page keys a phone needs: no zoom on a box (16 px), a tap is a tap, the keyboard shrinks the page.
  it("puts Usage, Activity, Server, Transfer and You under More on a phone, and lists them there", async () => {
    const shown = [...document.querySelectorAll<HTMLAnchorElement>("#tabs a:not(.tab-extra)")].map((a) => a.textContent?.replace(/\d+$/, "").trim())
    expect(shown).toEqual(["Board", "Inbox", "Sessions", "More"])
    expect([...document.querySelectorAll("#tabs a.tab-extra")].map((a) => a.getAttribute("data-tab"))).toEqual(["usage", "activity", "server", "transfer", "you"])
    location.hash = "#more"
    window.dispatchEvent(new HashChangeEvent("hashchange"))
    await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("More"))
    expect([...document.querySelectorAll(".more-list a")].map((a) => a.getAttribute("href"))).toEqual(["#usage", "#activity", "#server", "#transfer", "#you"])
    expect(document.querySelector("#tabs a[data-tab=more]")?.getAttribute("aria-current")).toBe("page")
    location.hash = "#board"
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  })

  it("sets the page up for a phone: the viewport, 16 px boxes and touch-action", () => {
    const html = fs.readFileSync(path.join(here, "../public/index.html"), "utf8")
    const css = fs.readFileSync(path.join(here, "../public/cnw.css"), "utf8")
    expect(html).toMatch(/name="viewport" content="[^"]*viewport-fit=cover[^"]*interactive-widget=resizes-content/)
    expect(html).not.toMatch(/user-scalable=no|maximum-scale=1/)
    expect(css).toMatch(/textarea\) \{\s*font-size: 16px !important;/)
    expect(css).toMatch(/html \{\s*touch-action: manipulation;/)
    // Persona round, 20 Dec: tick boxes and radio buttons are 24 px targets.
    expect(css).toMatch(/input:is\(\[type="checkbox"\], \[type="radio"\]\) \{\s*width: 24px;\s*height: 24px;/)
    // And beside its words, not on a line above them.
    expect(css).toMatch(/label:has\(> input:is\(\[type="checkbox"\], \[type="radio"\]\)\) \{\s*display: flex;/)
  })

  it("filters the inbox by computer and risk, and keeps an opened request open (persona round, 20 Dec)", async () => {
    location.hash = "#inbox"
    await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("Inbox"))
    const which = document.querySelector<HTMLSelectElement>('select[aria-label="Show requests from"]')!
    expect([...which.options].map((o) => o.textContent)).toEqual(["Every computer (1)", "Laptop (1)"])
    const high = [...document.querySelectorAll<HTMLLabelElement>("main label")].find((l) => l.textContent?.includes("High and Severe only"))!.querySelector("input")!
    high.click()
    await vi.waitFor(() => expect(document.querySelector("main")?.textContent).toContain("Nothing waiting matches"))
    document.querySelector<HTMLInputElement>("main label input")!.click()
    const row = await vi.waitFor(() => {
      const b = document.querySelector<HTMLButtonElement>('main [role="listitem"] button[aria-expanded]')
      expect(b).not.toBeNull()
      return b!
    })
    row.click()
    expect(row.getAttribute("aria-expanded")).toBe("true")
    // Drawn again (as after a look that changed something): still open.
    location.hash = "#board"
    await vi.waitFor(() => expect(document.querySelector("main h1")?.textContent).toBe("Board"))
    location.hash = "#inbox"
    await vi.waitFor(() => expect(document.querySelector('main [role="listitem"] button[aria-expanded]')?.getAttribute("aria-expanded")).toBe("true"))
  })
})
