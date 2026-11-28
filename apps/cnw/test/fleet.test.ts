// O56, the fleet view (owner, 25 Nov): every session on every paired computer, from what each computer already sends for
// the board (its GET /api/state), never a transcript. Each session's state (waiting on you, working, stalled when it has
// said nothing while working for longer than the setting, idle, stopped), project, branch, model, context, last
// activity and PR links; what needs you first.
import { describe, expect, it } from "vitest"
import { fleetOrder, fleetSession, order, STALL_MS, summarise, type BoardRow } from "../src/board.js"

const NOW = Date.parse("2026-11-28T12:00:00Z")
const ago = (ms: number) => new Date(NOW - ms).toISOString()
const c = { id: "c1", label: "Laptop" }

describe("the fleet view (O56)", () => {
  it("shows each session with its state, project, branch, model, context, activity and PRs", () => {
    const state = {
      sessions: [
        { id: "s1", state: "running", project: "billing", title: "CSV export", model: "opus", activeAt: ago(60_000), worktree: { branch: "feat/csv", repo: "x" }, contextPct: 61.4, prs: [{ url: "https://github.com/acme/billing/pull/42", number: 42 }] },
        { id: "s2", state: "running", project: "docs", activeAt: ago(STALL_MS + 60_000) },
        { id: "s3", state: "idle", project: "docs", pendingApprovals: 1, activeAt: ago(5_000) },
        { id: "s4", state: "error", project: "infra", activeAt: ago(1_000) },
        { id: "s5", state: "ended", project: "old", activeAt: ago(3 * 86_400_000) },
      ],
      pending: [{ request: { id: "r1", sessionId: "s3", toolName: "Bash", project: "docs", createdAt: ago(5_000), verdict: { risk: 40 } } }],
    }
    const s = summarise(c, state, NOW)
    expect(s.fleet?.map((f) => [f.sessionId, f.state])).toEqual([
      ["s1", "working"],
      ["s2", "stalled"],
      ["s3", "waiting"],
      ["s4", "error"],
    ])
    expect(s.fleet?.[0]).toEqual({
      computer: "c1",
      computerLabel: "Laptop",
      sessionId: "s1",
      title: "CSV export",
      project: "billing",
      state: "working",
      kind: "code",
      branch: "feat/csv",
      model: "opus",
      contextPct: 61,
      activeAt: ago(60_000),
      prs: [{ url: "https://github.com/acme/billing/pull/42", number: 42 }],
      waiting: 0,
    })
    expect(s.fleet?.[2]).toMatchObject({ waiting: 1, title: "docs" })
  })

  it("never takes a link that is not a pull request's web address, or a context outside 0 to 100", () => {
    const f = fleetSession(c, { id: "s", state: "idle", project: "p", contextPct: 400, prs: [{ url: "javascript:alert(1)//pull/1", number: 1 }, { url: "https://evil.example/x" }, { url: "https://github.com/a/b/pull/7" }] }, 0, NOW)
    expect(f?.contextPct).toBe(100)
    expect(f?.prs).toEqual([{ url: "https://github.com/a/b/pull/7", number: 7 }])
    expect(fleetSession(c, { state: "idle" }, 0, NOW)).toBeUndefined()
  })

  it("puts what needs you first across computers, then the newest", () => {
    const rows = [
      { id: "a", label: "A", online: true, waiting: [], fleet: [fleetSession({ id: "a", label: "A" }, { id: "1", state: "idle", project: "p", activeAt: ago(1_000) }, 0, NOW)!, fleetSession({ id: "a", label: "A" }, { id: "2", state: "running", project: "p", activeAt: ago(2_000) }, 0, NOW)!] },
      { id: "b", label: "B", online: true, waiting: [], fleet: [fleetSession({ id: "b", label: "B" }, { id: "3", state: "running", project: "p", activeAt: ago(STALL_MS * 2) }, 0, NOW)!, fleetSession({ id: "b", label: "B" }, { id: "4", state: "waiting", project: "p", activeAt: ago(9_000) }, 0, NOW)!] },
    ] as BoardRow[]
    expect(fleetOrder(rows).map((f) => `${f.computer}/${f.sessionId}:${f.state}`)).toEqual(["b/4:waiting", "b/3:stalled", "a/2:working", "a/1:idle"])
    expect(order(rows).fleet).toHaveLength(4)
  })
})
