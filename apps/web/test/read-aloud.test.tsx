// @vitest-environment jsdom
// E-040: Read aloud through the system voice, on request only: code and addresses are named, not spelled out; one
// thing at a time; Stop reading stops it; no button where the system cannot speak.
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ReadAloud } from "../src/components/ReadAloud"
import { forSpeech, MAX_SPOKEN } from "../src/lib/speak"

class Utterance {
  lang = ""
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(public text: string) {}
}
const spoken: Utterance[] = []
const synth = {
  speak: vi.fn((u: Utterance) => spoken.push(u)),
  cancel: vi.fn(),
}

beforeEach(() => {
  spoken.length = 0
  Object.assign(window, { speechSynthesis: synth })
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  delete (window as { speechSynthesis?: unknown }).speechSynthesis
})

describe("E-040: read aloud", () => {
  it("hears code and addresses named, without Markdown's marks", () => {
    expect(forSpeech("## Done\n\n**All** tests pass. See [the log](https://x.test/a) or https://x.test/b\n\n```ts\nconst a = 1\n```\nRun `npm test`.")).toBe(
      "Done\nAll tests pass. See the log or a link\n (a code block) \nRun npm test.",
    )
    expect(forSpeech("a".repeat(MAX_SPOKEN + 10))).toMatch(/The rest is not read aloud\.$/)
  })

  it("reads only when asked, and Stop reading stops it", () => {
    render(<ReadAloud text="All **done**." what="Claude's reply" />)
    expect(synth.speak).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Read aloud: Claude's reply" }))
    expect(spoken.map((u) => u.text)).toEqual(["All done."])
    fireEvent.click(screen.getByRole("button", { name: "Stop reading: Claude's reply" }))
    expect(synth.cancel).toHaveBeenCalled()
    expect(screen.getByRole("button", { name: "Read aloud: Claude's reply" })).toBeTruthy()
  })

  it("is not offered where the system cannot speak", () => {
    delete (window as { speechSynthesis?: unknown }).speechSynthesis
    render(<ReadAloud text="x" what="this summary" />)
    expect(screen.queryByRole("button")).toBeNull()
  })
})
