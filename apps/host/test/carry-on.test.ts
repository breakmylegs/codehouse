import { describe, expect, it } from "vitest"
import {
  CarryOn,
  carryOnLimits,
  likeness,
  noteFor,
  recommendedAnswers,
  saysQueueEmpty,
  wordsOf,
} from "../src/carry-on.js"

const run = (turns = 3, usd = 5) => new CarryOn(() => ({ turns, usd }))
const ok = (text = "Done the next item.", costUsd?: number) => ({
  text,
  isError: false,
  ...(costUsd !== undefined ? { costUsd } : {}),
})

describe("Extreme approval carrying on by itself", () => {
  it("carries on after each turn until Claude says the queue is empty, and then says so once", () => {
    const c = run()
    c.started()
    expect(c.next(ok())).toEqual({ go: true, turn: 1, of: 3 })
    expect(c.next(ok())).toEqual({ go: true, turn: 2, of: 3 })
    expect(c.next(ok("All built.\nQUEUE EMPTY"))).toMatchObject({ go: false, why: "done" })
    expect(c.next(ok())).toBeUndefined()
    expect(c.status()).toMatchObject({ turns: 2, ended: "done" })
  })

  it("goes on counting from where it was after a restart, so the limits hold across it (review, 19 Dec)", () => {
    const c = run(3, 5)
    // Two turns and $4.50 before the restart; the new Claude Code process counts its cost from nothing.
    c.resumed({ turns: 2, spentUsd: 4.5 }, 0)
    expect(c.status()).toMatchObject({ turns: 2, spentUsd: 4.5 })
    expect(c.next(ok("Next.", 0.2))).toEqual({ go: true, turn: 3, of: 3 })
    expect(c.next(ok("Next.", 0.6))).toMatchObject({ go: false })
    expect(c.status().spentUsd).toBeCloseTo(5.1)
  })

  it("tells the phone why a run ended and when a turn may be stuck, and nothing for a queue emptied or a stop (O16)", () => {
    expect(noteFor("carry_on_end", { why: "turns", turns: 200 })).toMatchObject({
      title: "Stopped at the turn limit",
      body: expect.stringContaining("after 200 automatic turns"),
    })
    expect(noteFor("carry_on_end", { why: "spend", turns: 1 })?.body).toContain("1 automatic turn,")
    for (const why of ["goal", "stalled", "error"])
      expect(noteFor("carry_on_end", { why, turns: 3 }), why).toBeDefined()
    expect(noteFor("carry_on_end", { why: "done", turns: 3 })).toBeUndefined()
    expect(noteFor("carry_on_end", { why: "stopped", turns: 3 })).toBeUndefined()
    expect(noteFor("stuck", {})?.title).toBe("Possibly stuck")
  })

  it("counts QUEUE EMPTY and GOAL MET only as the reply's last line, never quoted part way through (O11)", () => {
    expect(saysQueueEmpty("All built.\n\n**QUEUE EMPTY**\n")).toBe(true)
    expect(saysQueueEmpty("All built.\nQUEUE EMPTY.")).toBe(true)
    for (const text of [
      "When nothing is left, I will end with the line QUEUE EMPTY. Next: the parser.",
      "QUEUE EMPTY\nActually one more item: the parser.",
      "The queue is not QUEUE EMPTY yet",
      "",
    ])
      expect(saysQueueEmpty(text), text).toBe(false)
    const c = run()
    c.started()
    expect(c.next(ok("I must not end with GOAL MET until it passes.\nStill fixing."))).toEqual({
      go: true,
      turn: 1,
      of: 3,
    })
    expect(c.next(ok("Checked.\nGOAL MET"))).toMatchObject({ go: false, why: "goal" })
  })

  it("stops at the most automatic turns, and at the spend since your message", () => {
    const turns = run(2, 100)
    turns.started()
    turns.next(ok())
    turns.next(ok())
    expect(turns.next(ok())).toMatchObject({ go: false, why: "turns", turns: 2 })
    // Spend counts from your message: the session had already cost 10 before it.
    const spend = run(50, 5)
    spend.started(10)
    expect(spend.next(ok("next", 12))).toMatchObject({ go: true })
    expect(spend.next(ok("next", 15.5))).toMatchObject({ go: false, why: "spend", spentUsd: 5.5 })
  })

  it("stops on a failed turn and when you stop it, and your next message starts again", () => {
    const c = run()
    c.started()
    expect(c.next({ text: "", isError: true })).toMatchObject({ go: false, why: "error" })
    c.started()
    c.stopped()
    expect(c.next(ok())).toBeUndefined()
    expect(c.status().ended).toBe("stopped")
    c.started()
    expect(c.next(ok())).toEqual({ go: true, turn: 1, of: 3 })
  })

  it("keeps going with no limit when Settings says so, and an older reader still gets a number", () => {
    const c = new CarryOn(() =>
      carryOnLimits({ turns: 500, usd: 1000, noTurnLimit: true, noSpendLimit: true }),
    )
    c.started()
    for (let i = 1; i <= 600; i++) expect(c.next(ok("next", i * 10))).toEqual({ go: true, turn: i })
    expect(c.status()).not.toHaveProperty("maxTurns")
    expect(c.status()).not.toHaveProperty("maxUsd")
    // Owner, 31 Oct: the defaults leave room for a long build queue.
    expect(carryOnLimits()).toEqual({ turns: 200, usd: 500 })
    expect(carryOnLimits({ turns: 40, usd: 60, noSpendLimit: true })).toEqual({ turns: 40 })
  })

  it("stops when two turns in a row did no work, even with no limit", () => {
    const c = new CarryOn(() => ({}))
    c.started()
    expect(c.next({ ...ok("Shall I go on?"), steps: 1 })).toMatchObject({ go: true })
    expect(c.next({ ...ok("Built it."), steps: 9 })).toMatchObject({ go: true })
    expect(c.next({ ...ok("Nothing to do."), steps: 1 })).toMatchObject({ go: true })
    expect(c.next({ ...ok("Still nothing."), steps: 1 })).toMatchObject({
      go: false,
      why: "stalled",
    })
  })

  // Owner, 16 Dec: a session ran one check each turn and reported the same blocker dozens of times; each turn made a
  // tool call, so "stalled" never caught it.
  it("stops when three replies in a row say much the same, even though each turn ran a tool", () => {
    const blocked = (n: number) =>
      `Still blocked, so nothing was done this round (check ${n}). PowerShell 7 isn't installed and the release key and update routes aren't on this laptop. Copy the release files from the old laptop, install PowerShell 7, or check the Local models card on the Mac. Every automatic round will stop here until one is done.`
    const c = new CarryOn(() => ({}))
    c.started()
    expect(c.next({ ...ok(blocked(1)), steps: 2 })).toMatchObject({ go: true })
    expect(c.next({ ...ok(blocked(2)), steps: 2 })).toMatchObject({ go: true })
    expect(c.next({ ...ok(blocked(3).replace("Still blocked", "Nothing has changed")), steps: 2 })).toMatchObject({ go: false, why: "repeating" })
    expect(noteFor("carry_on_end", { why: "repeating", turns: 3 })?.title).toBe("Stopped: saying the same thing")
  })

  it("does not stop turns that each do real work, however alike their reports", () => {
    const c = new CarryOn(() => ({}))
    c.started()
    for (let i = 0; i < 6; i++)
      expect(c.next({ ...ok(`Fixed the next failing test and ran the suite again (${i}); more remain to fix.`), steps: 8 })).toMatchObject({ go: true })
  })

  it("carries on through turns that do different work, and a new message starts the count again", () => {
    const c = new CarryOn(() => ({}))
    c.started()
    for (const text of [
      "Fixed the code-intel path comparison and gated it; pushed.",
      "Tidied the sidebar's old Ask branches; the gate passed and it is pushed.",
      "Ran npm audit fix: two patch updates, lockfile only, waiting on the full gate.",
      "Wrote ADR 0091 and the pinned Ollama download with its tests.",
    ])
      expect(c.next({ ...ok(text), steps: 5 })).toMatchObject({ go: true })
    const same = "Waiting for the full gate on the lockfile change; nothing else to do until it finishes, then I will push it."
    c.next({ ...ok(same), steps: 2 })
    c.next({ ...ok(same), steps: 2 })
    c.started()
    expect(c.next({ ...ok(same), steps: 2 })).toMatchObject({ go: true })
  })
})

describe("how alike two replies are", () => {
  it("ignores numbers, punctuation and short words, and counts the words shared", () => {
    expect(likeness(wordsOf("Round 12: still blocked."), wordsOf("round 13 - still blocked"))).toBe(1)
    expect(likeness(wordsOf("pushed my fix"), wordsOf("waiting on its gate"))).toBe(0)
  })
})

describe("answering questions with the recommended option", () => {
  it("picks the option marked Recommended, else the first, for each question", () => {
    expect(
      recommendedAnswers({
        questions: [
          {
            question: "Which database?",
            options: [{ label: "SQLite" }, { label: "Postgres (Recommended)" }],
          },
          { question: "Which port?", options: [{ label: "8080" }, { label: "3000" }] },
          {
            question: "Which checks?",
            multiSelect: true,
            options: [
              { label: "Lint (Recommended)" },
              { label: "Types" },
              { label: "Tests (recommended)" },
            ],
          },
        ],
      }),
    ).toEqual({
      "Which database?": "Postgres (Recommended)",
      "Which port?": "8080",
      "Which checks?": "Lint (Recommended), Tests (recommended)",
    })
  })

  it("leaves it to you when there is nothing to choose from", () => {
    expect(recommendedAnswers({})).toBeUndefined()
    expect(
      recommendedAnswers({ questions: [{ question: "Anything else?", options: [] }] }),
    ).toBeUndefined()
    expect(recommendedAnswers({ questions: [{ options: [{ label: "Yes" }] }] })).toBeUndefined()
  })
})
