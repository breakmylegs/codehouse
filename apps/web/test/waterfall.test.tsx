// @vitest-environment jsdom
// E-028: where a turn's time went: the model, each tool, waiting for you.
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { TurnTimings } from "../src/components/TurnTimings"
import { emptyTranscript, reduce, type Item } from "../src/lib/transcript"
import { took, waterfall } from "../src/lib/waterfall"
import { useStore } from "../src/store"

afterEach(cleanup)

const T0 = Date.parse("2026-12-02T10:15:00Z")
const items = (): Item[] => [
  { id: "u1", kind: "user", at: T0, text: "fix it" },
  { id: "a1", kind: "text", at: T0 + 2_000, text: "Running the tests" },
  { id: "t1", kind: "tool", at: T0 + 3_000, toolUseId: "tu1", name: "Bash", input: { command: "npm test" }, result: { text: "ok", isError: false, doneAt: T0 + 63_000 } },
  { id: "t2", kind: "tool", at: T0 + 64_000, toolUseId: "tu2", name: "Bash", input: { command: "git push" }, result: { text: "", isError: false, doneAt: T0 + 95_000 } },
  { id: "r1", kind: "result", at: T0 + 100_000, text: "Done", isError: false },
]
const decisions = {
  tu2: { outcome: "allow" as const, decidedBy: "human-desktop" as const, ruleId: "git-remote", reason: "", risk: 80, at: T0 + 94_000 },
}

describe("E-028: turn timings", () => {
  it("splits a turn into the tools, your wait and the model's own time, and names the slowest", () => {
    const [t] = waterfall(items(), decisions)
    expect(t?.ms).toBe(100_000)
    expect(t?.parts).toEqual([
      { kind: "model", label: "Claude", ms: 9_000 },
      { kind: "tool", label: "Bash npm test", ms: 60_000 },
      { kind: "you", label: "your decision on Bash", ms: 30_000 },
      { kind: "tool", label: "Bash git push", ms: 1_000 },
    ])
    expect(t?.slowest.map((p) => p.label)).toEqual(["Bash npm test", "your decision on Bash", "Claude"])
  })

  it("counts only a person's decision as your wait, and a call with no result as no step", () => {
    const byRules = { ...decisions, tu1: { outcome: "allow" as const, decidedBy: "rules" as const, ruleId: "safe-shell", reason: "", risk: 10, at: T0 + 10_000 } }
    expect(waterfall(items(), byRules)[0]?.parts.filter((p) => p.kind === "you")).toEqual([{ kind: "you", label: "your decision on Bash", ms: 30_000 }])
    // A call stopped part way has no result: it is left out, and its time is the model's.
    const stopped = items().map((i) => (i.id === "t2" ? ({ ...i, result: undefined } as Item) : i))
    const t = waterfall(stopped, {})[0]
    expect(t?.parts.map((p) => p.label)).toEqual(["Claude", "Bash npm test"])
    expect(t?.parts[0]?.ms).toBe(40_000)
  })

  it("leaves out what has no times: history read back, a turn still going", () => {
    const old: Item[] = items().map(({ at: _at, ...i }) => i as Item)
    expect(waterfall(old)).toEqual([])
    expect(waterfall(items().slice(0, 3))).toEqual([])
    expect([took(850), took(12_400), took(185_000)]).toEqual(["850 ms", "12 s", "3 min 5 s"])
  })

  it("stamps when a tool's result came back, as the transcript takes it in", () => {
    let t = reduce(emptyTranscript(), { type: "assistant", message: { content: [{ type: "tool_use", id: "x1", name: "Bash", input: { command: "ls" } }] } })
    t = reduce(t, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "x1", content: "a.ts" }] } })
    const done = (t.items[0] as Extract<Item, { kind: "tool" }>).result?.doneAt
    expect(typeof done).toBe("number")
  })

  it("says each turn in words beside its bar", () => {
    useStore.setState({ transcripts: { s1: { items: items(), todos: [], seq: 5 } }, decisions } as never)
    render(<TurnTimings sessionId="s1" onClose={() => undefined} />)
    const panel = screen.getByRole("region", { name: "Turn timings" })
    expect(panel.textContent).toContain("1 min 40 s. Slowest: Bash npm test 1 min, your decision on Bash 30 s, Claude 9 s.")
  })
})
