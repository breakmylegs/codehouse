// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest"
import { describeEvent, pendingList, useStore } from "../src/store"

const session = {
  id: "s1",
  cwd: "C:\p",
  project: "p",
  mode: "default" as const,
  state: "idle" as const,
  pendingApprovals: 0,
  createdAt: "2026-01-01T00:00:00Z",
}
const view = (id: string, createdAt: string) => ({
  request: {
    id,
    nonce: "n",
    kind: "permission" as const,
    sessionId: "s1",
    toolUseId: "t",
    toolName: "Bash",
    input: {},
    cwd: "C:\p",
    project: "p",
    createdAt,
    expiresAt: createdAt,
    payloadHash: "h",
    verdict: {
      outcome: "escalate" as const,
      ruleId: "r",
      reason: "why",
      risk: 50,
      decidedBy: "rules" as const,
      policyHash: "h",
    },
  },
  rawInput: {},
  defaultToNo: false,
  phone: "none" as const,
  hardDeadline: createdAt,
})
const resolution = (summary: string) => ({
  outcome: "allow" as const,
  channel: "desktop" as const,
  at: "2026-01-01T00:01:00Z",
  waitedMs: 5,
  summary,
})

beforeEach(() => {
  useStore.setState({
    sessions: {},
    pending: {},
    resolved: {},
    transcripts: {},
    audit: [],
    selectedRequest: undefined,
  })
})

describe("the Codehouse window", () => {
  it("is told, with one fixed word and no detail, when a request arrives, and only then", () => {
    const sent: string[] = []
    ;(globalThis as { chrome?: unknown }).chrome = {
      webview: { postMessage: (m: string) => sent.push(m) },
    }
    try {
      const h = useStore.getState().handleEvent
      h({ type: "session", info: session })
      h({ type: "audit", record: { seq: 1 } })
      expect(sent).toEqual([])
      h({ type: "approval_request", view: view("a", "2026-01-01T00:00:01Z") })
      // The fixed word, once; and E-025's taskbar count, a number only, which is no detail either.
      expect(sent.filter((m) => !m.startsWith("badge:"))).toEqual(["attention"])
      expect(sent.filter((m) => m.startsWith("badge:"))).toEqual(["badge:1"])
      expect(sent.every((m) => m === "attention" || /^badge:\d+$/.test(m))).toBe(true)
    } finally {
      delete (globalThis as { chrome?: unknown }).chrome
    }
  })

  it("does nothing, and does not fail, in a plain browser", () => {
    expect(() =>
      useStore
        .getState()
        .handleEvent({ type: "approval_request", view: view("b", "2026-01-01T00:00:02Z") }),
    ).not.toThrow()
  })
})

describe("store events", () => {
  it("queues requests oldest first and selects the first without moving an existing choice", () => {
    const h = useStore.getState().handleEvent
    h({ type: "approval_request", view: view("b", "2026-01-01T00:00:02Z") })
    h({ type: "approval_request", view: view("a", "2026-01-01T00:00:01Z") })
    expect(pendingList(useStore.getState()).map((p) => p.request.id)).toEqual(["a", "b"])
    expect(useStore.getState().selectedRequest).toBe("b")
  })

  it("keeps a resolved request visible with its summary and moves selection to the next waiting one", () => {
    const h = useStore.getState().handleEvent
    h({ type: "approval_request", view: view("a", "2026-01-01T00:00:01Z") })
    h({ type: "approval_request", view: view("b", "2026-01-01T00:00:02Z") })
    useStore.getState().selectRequest("a")
    h({
      type: "approval_resolved",
      id: "a",
      sessionId: "s1",
      resolution: resolution("Approved on iPhone at 14:02"),
    })
    const s = useStore.getState()
    expect(s.pending.a).toBeUndefined()
    expect(s.resolved.a?.summary).toBe("Approved on iPhone at 14:02")
    expect(s.resolved.a?.view?.request.id).toBe("a")
    expect(s.selectedRequest).toBe("b")
  })

  it("stays on a request answered elsewhere, so a click meant for it never lands on the next (review, 19 Dec)", () => {
    const h = useStore.getState().handleEvent
    h({ type: "approval_request", view: view("a", "2026-01-01T00:00:01Z") })
    h({ type: "approval_request", view: view("b", "2026-01-01T00:00:02Z") })
    useStore.getState().selectRequest("a")
    h({ type: "approval_resolved", id: "a", sessionId: "s1", resolution: { ...resolution("Approved on iPhone at 14:02"), channel: "phone" } })
    expect(useStore.getState().selectedRequest).toBe("a")
    expect(useStore.getState().resolved.a?.view?.request.id).toBe("a")
  })

  it("updates the phone status of a waiting request and ignores one that has gone", () => {
    const h = useStore.getState().handleEvent
    h({ type: "approval_request", view: view("a", "2026-01-01T00:00:01Z") })
    h({ type: "phone_status", id: "a", status: "delivered" })
    h({ type: "phone_status", id: "gone", status: "expired" })
    expect(useStore.getState().pending.a?.phone).toBe("delivered")
    expect(useStore.getState().pending.gone).toBeUndefined()
  })

  it("replaces everything on hello, keeping the selection only if it is still waiting", () => {
    const h = useStore.getState().handleEvent
    useStore.setState({ selectedRequest: "old" })
    h({
      type: "hello",
      sessions: [session],
      pending: [view("a", "2026-01-01T00:00:01Z")],
      usage: {},
      health: undefined as never,
    })
    expect(Object.keys(useStore.getState().sessions)).toEqual(["s1"])
    expect(useStore.getState().selectedRequest).toBe("a")
  })

  it("caps the live audit tail and the resolved list", () => {
    const h = useStore.getState().handleEvent
    for (let i = 0; i < 520; i++) h({ type: "audit", record: { seq: i } })
    expect(useStore.getState().audit.length).toBe(500)
    expect((useStore.getState().audit[0] as { seq: number }).seq).toBe(519)
    for (let i = 0; i < 120; i++)
      h({ type: "approval_resolved", id: `r${i}`, sessionId: "s1", resolution: resolution("x") })
    expect(Object.keys(useStore.getState().resolved).length).toBe(100)
  })

  it("builds a transcript from sdk messages and describes only meaningful session events", () => {
    const h = useStore.getState().handleEvent
    h({
      type: "sdk_message",
      sessionId: "s1",
      message: { type: "assistant", message: { content: [{ type: "text", text: "Hi" }] } },
    })
    h({ type: "session_event", sessionId: "s1", event: "stop", data: {} })
    h({
      type: "session_event",
      sessionId: "s1",
      event: "subagent_start",
      data: { agent_type: "Explore" },
    })
    expect(useStore.getState().transcripts.s1?.items.map((i) => i.kind)).toEqual(["text", "system"])
    expect(describeEvent("notification", { message: "Needs input" })).toBe("Needs input")
    // Persona round, 20 Dec: the request's card says it while it waits; the line stayed after you answered.
    expect(describeEvent("notification", { message: "Claude needs your permission to use PowerShell" })).toBeUndefined()
    expect(describeEvent("stop", {})).toBeUndefined()
    expect(describeEvent("subagent_stop", {})).toBe("Subagent finished")
    // E-051: a conflict found before merging says so, and that nothing was merged.
    expect(describeEvent("merge_conflict_ahead", { line: "a and b would conflict in app.ts." })).toBe(
      "Merge conflict ahead: a and b would conflict in app.ts. Nothing has been merged; sort it out before merging back.",
    )
  })

  it("says when Max approval carries on by itself, and why it stopped", () => {
    expect(describeEvent("carry_on", { turn: 2, of: 25 })).toBe(
      "Max approval: carrying on by itself, turn 2 of 25.",
    )
    expect(describeEvent("carry_on", { restart: true })).toMatch(
      /Codehouse restarted while this session was working/,
    )
    expect(describeEvent("carry_on_end", { why: "done" })).toBe(
      "Stopped carrying on: the build queue is empty.",
    )
    expect(describeEvent("carry_on_end", { why: "spend", spentUsd: 25.4 })).toBe(
      "Stopped carrying on: it spent $25.40 since your last message, the most allowed. Send a message to carry on, or raise the limit in Settings, Max approval.",
    )
    expect(describeEvent("carry_on", { turn: 7 })).toBe(
      "Max approval: carrying on by itself, turn 7.",
    )
    expect(describeEvent("carry_on_end", { why: "stalled" })).toMatch(/did no work/)
    expect(describeEvent("carry_on_waiting", { tasks: 1 })).toMatch(/waiting for a background task to finish/)
    expect(describeEvent("carry_on_waiting", { tasks: 2 })).toMatch(/waiting for 2 background tasks/)
  })

  it("reads the result after Interrupt as stopped by you, not as an error", () => {
    const h = useStore.getState().handleEvent
    h({ type: "session_event", sessionId: "s1", event: "interrupted", data: { by: "you" } })
    h({
      type: "sdk_message",
      sessionId: "s1",
      message: { type: "result", subtype: "error_during_execution", is_error: true },
    })
    expect(useStore.getState().transcripts.s1?.items.at(-1)).toMatchObject({
      kind: "result",
      text: "You stopped this turn.",
      isError: false,
    })
  })
})
