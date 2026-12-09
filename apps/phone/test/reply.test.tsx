// @vitest-environment jsdom
// Owner, 9 Dec: Claude's words on the phone are formatted, not shown with their Markdown marks. What Claude writes is
// not trusted: raw HTML stays text, a picture is never fetched, and a script link is not a link.
import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Reply } from "../src/Reply"

describe("Claude's words on the phone", () => {
  it("draws headings, bold, lists and code instead of their marks", () => {
    const { container } = render(<Reply text={"## Plan\n\n**Done:** the index.\n\n- one\n- two\n\nRun `npm test`."} />)
    expect(container.querySelector("h2")?.textContent).toBe("Plan")
    expect(container.querySelector("strong")?.textContent).toBe("Done:")
    expect(container.querySelectorAll("li")).toHaveLength(2)
    expect(container.querySelector("code")?.textContent).toBe("npm test")
    expect(container.textContent).not.toMatch(/\*\*|##/)
  })

  it("keeps raw HTML as text and never fetches a picture", () => {
    const { container } = render(<Reply text={'<img src="https://t.example/x.png" onerror="alert(1)">\n\n![chart](https://t.example/c.png)'} />)
    expect(container.querySelector("img")).toBeNull()
    expect(container.querySelector("[onerror]")).toBeNull()
    expect(container.textContent).toContain("[Picture: chart]")
  })

  it("opens links outside the app, and drops a script link", () => {
    const { container } = render(<Reply text={"[docs](https://example.com) and [run](javascript:alert(1))"} />)
    const links = [...container.querySelectorAll("a")]
    expect(links[0]?.getAttribute("target")).toBe("_blank")
    expect(links[0]?.getAttribute("rel")).toContain("noopener")
    expect(links.some((a) => (a.getAttribute("href") ?? "").startsWith("javascript"))).toBe(false)
  })
})
