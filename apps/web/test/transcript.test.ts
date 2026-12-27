import { describe, expect, it } from "vitest"
import {
  addSystem,
  addUser,
  emptyTranscript,
  markStopping,
  MAX_ITEMS,
  reduce,
  reduceHistory,
  splitPictures,
  withHistory,
  type Item,
} from "../src/lib/transcript"

const assistant = (content: unknown[], extra: object = {}) => ({
  type: "assistant",
  message: { content },
  ...extra,
})

describe("transcript reducer", () => {
  it("collects text, thinking and tool calls in order", () => {
    let t = emptyTranscript()
    t = reduce(
      t,
      assistant([
        { type: "thinking", thinking: "hmm" },
        { type: "text", text: "Hello" },
        { type: "tool_use", id: "t1", name: "Bash", input: { command: "ls" } },
      ]),
    )
    expect(t.items.map((i) => i.kind)).toEqual(["thinking", "text", "tool"])
  })
  it("attaches a tool result to its call, including errors and mixed content", () => {
    let t = reduce(
      emptyTranscript(),
      assistant([{ type: "tool_use", id: "t1", name: "Bash", input: {} }]),
    )
    t = reduce(t, {
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "t1",
            is_error: true,
            content: [{ type: "text", text: "boom" }, { type: "image" }],
          },
        ],
      },
    })
    const tool = t.items[0]
    expect(tool).toMatchObject({ kind: "tool", result: { isError: true, text: "boom\n[image]" } })
  })
  it("ignores a result for an unknown call and leaves the transcript the same object", () => {
    const t = reduce(
      emptyTranscript(),
      assistant([{ type: "tool_use", id: "t1", name: "Bash", input: {} }]),
    )
    expect(
      reduce(t, {
        type: "user",
        message: { content: [{ type: "tool_result", tool_use_id: "zzz", content: "x" }] },
      }),
    ).toBe(t)
  })
  it("keeps the todo list from the latest TodoWrite and tolerates bad statuses", () => {
    let t = reduce(
      emptyTranscript(),
      assistant([
        {
          type: "tool_use",
          id: "a",
          name: "TodoWrite",
          input: {
            todos: [
              { content: "one", status: "completed" },
              { content: "two", status: "weird" },
            ],
          },
        },
      ]),
    )
    expect(t.todos).toEqual([
      { content: "one", status: "completed" },
      { content: "two", status: "pending" },
    ])
    t = reduce(t, assistant([{ type: "text", text: "more" }]))
    expect(t.todos.length).toBe(2)
  })
  it("keeps the task list from Claude Code's task tools too: created, updated by id, removed (O10)", () => {
    const result = (id: string, text: string, structured?: unknown) => ({
      type: "user",
      ...(structured ? { tool_use_result: structured } : {}),
      message: { content: [{ type: "tool_result", tool_use_id: id, content: text }] },
    })
    let t = reduce(
      emptyTranscript(),
      assistant([
        {
          type: "tool_use",
          id: "c1",
          name: "TaskCreate",
          input: { subject: "Write the parser", description: "x" },
        },
        {
          type: "tool_use",
          id: "c2",
          name: "TaskCreate",
          input: { subject: "Test it", description: "y", activeForm: "Testing it" },
        },
      ]),
    )
    expect(t.todos.map((x) => [x.content, x.status])).toEqual([
      ["Write the parser", "pending"],
      ["Test it", "pending"],
    ])
    t = reduce(t, result("c1", "Task #1 created successfully: Write the parser"))
    t = reduce(t, result("c2", "created", { task: { id: "2", subject: "Test it" } }))
    t = reduce(
      t,
      assistant([
        {
          type: "tool_use",
          id: "u1",
          name: "TaskUpdate",
          input: { taskId: "1", status: "completed" },
        },
      ]),
    )
    t = reduce(
      t,
      assistant([
        {
          type: "tool_use",
          id: "u2",
          name: "TaskUpdate",
          input: { taskId: "2", status: "in_progress" },
        },
      ]),
    )
    expect(t.todos.map((x) => [x.content, x.status, x.activeForm])).toEqual([
      ["Write the parser", "completed", undefined],
      ["Test it", "in_progress", "Testing it"],
    ])
    // An update for a task it does not know changes nothing; a deleted one goes.
    t = reduce(
      t,
      assistant([
        {
          type: "tool_use",
          id: "u3",
          name: "TaskUpdate",
          input: { taskId: "9", status: "completed" },
        },
      ]),
    )
    t = reduce(
      t,
      assistant([
        {
          type: "tool_use",
          id: "u4",
          name: "TaskUpdate",
          input: { taskId: "1", status: "deleted" },
        },
      ]),
    )
    expect(t.todos.map((x) => x.content)).toEqual(["Test it"])
  })
  it("ties a step to the commits made while it was in progress, and marks one ticked after failing tests (G17)", () => {
    const todo = (id: string, todos: Array<[string, string]>) =>
      assistant([
        {
          type: "tool_use",
          id,
          name: "TodoWrite",
          input: { todos: todos.map(([content, status]) => ({ content, status })) },
        },
      ])
    const run = (id: string, command: string, text: string, isError = false) => [
      assistant([{ type: "tool_use", id, name: "Bash", input: { command } }]),
      {
        type: "user",
        message: {
          content: [{ type: "tool_result", tool_use_id: id, is_error: isError, content: text }],
        },
      },
    ]
    let t = emptyTranscript()
    for (const m of [
      todo("w1", [
        ["Write the parser", "in_progress"],
        ["Test it", "pending"],
      ]),
      ...run(
        "b1",
        'git add . && git commit -m "parser"',
        "[main 1a2b3c4d] parser\n 1 file changed",
      ),
      ...run("b2", "npm test", "1 failed", true),
      // Written again whole: the first step keeps its commit; the second is ticked while the tests fail.
      todo("w2", [
        ["Write the parser", "completed"],
        ["Test it", "completed"],
      ]),
    ])
      t = reduce(t, m)
    expect(t.todos).toEqual([
      {
        content: "Write the parser",
        status: "completed",
        commits: ["1a2b3c4"],
        afterFailedTests: true,
      },
      { content: "Test it", status: "completed", afterFailedTests: true },
    ])
    // Tests passing later do not clear a mark already given; a step ticked after they pass has none.
    for (const m of [
      ...run("b3", "npx vitest run", "all passed"),
      todo("w3", [
        ["Write the parser", "completed"],
        ["Test it", "completed"],
        ["Tidy", "completed"],
      ]),
    ])
      t = reduce(t, m)
    expect(t.todos.map((x) => x.afterFailedTests ?? false)).toEqual([true, true, false])
  })

  it("records the end of a turn and marks subagent text", () => {
    let t = reduce(emptyTranscript(), {
      type: "result",
      subtype: "success",
      result: "All done",
      total_cost_usd: 0.5,
      num_turns: 3,
    })
    expect(t.items[0]).toMatchObject({ kind: "result", isError: false, costUsd: 0.5, turns: 3 })
    t = reduce(t, { type: "result", subtype: "error_max_turns" })
    expect(t.items[1]).toMatchObject({ isError: true })
    t = reduce(t, assistant([{ type: "text", text: "inner" }], { parent_tool_use_id: "p1" }))
    expect(t.items[2]).toMatchObject({ kind: "text", subagent: "p1" })
  })
  it("says a turn you stopped was stopped, not that it failed", () => {
    const failed = { type: "result", subtype: "error_during_execution", is_error: true }
    // The Host says it is stopping the turn before the result arrives; text from the turn still lands.
    let t = markStopping(emptyTranscript(), "you")
    t = reduce(t, assistant([{ type: "text", text: "half way" }]))
    t = reduce(t, failed)
    expect(t.items[1]).toMatchObject({
      kind: "result",
      text: "You stopped this turn.",
      isError: false,
      stopped: true,
    })
    // Only that turn: the next failure is an error again, and says so without repeating itself.
    t = reduce(t, failed)
    expect(t.items[2]).toMatchObject({ text: "Claude Code did not say why.", isError: true })
    expect(reduce(t, { type: "result", subtype: "error_max_turns" }).items[3]).toMatchObject({
      text: "Claude reached the most steps a turn may take.",
    })
    expect(reduce(markStopping(t, "kill-switch"), failed).items.at(-1)).toMatchObject({
      text: "The kill switch stopped this turn.",
      isError: false,
    })
    // G19: the loop guard says why it stopped the turn.
    expect(reduce(markStopping(t, "loop"), failed).items.at(-1)).toMatchObject({
      text: expect.stringMatching(/same command failed the same way three times/),
      isError: false,
    })
    // A turn that finished just before the stop: your next message clears it.
    expect(addUser(markStopping(t, "you"), "next").stopping).toBeUndefined()
  })
  it("never throws on messages it does not understand", () => {
    const t = emptyTranscript()
    for (const m of [
      null,
      undefined,
      5,
      "x",
      [],
      {},
      { type: "assistant" },
      { type: "assistant", message: { content: "text" } },
      { type: "user", message: {} },
      { type: "system" },
    ])
      expect(() => reduce(t, m)).not.toThrow()
  })
  it("caps the transcript at MAX_ITEMS", () => {
    let t = emptyTranscript()
    for (let i = 0; i < MAX_ITEMS + 50; i++) t = addSystem(t, `s${i}`)
    expect(t.items.length).toBe(MAX_ITEMS)
    expect(t.items.at(-1)).toMatchObject({ text: `s${MAX_ITEMS + 49}` })
    expect(addUser(t, "hi").items.at(-1)).toMatchObject({ kind: "user", text: "hi" })
  })
})

describe("pictures in the transcript", () => {
  const png = "iVBORw0KGgo="
  it("keeps a picture a tool gave back, named by the file it read, and leaves it out of the words", () => {
    let t = reduce(
      emptyTranscript(),
      assistant([
        { type: "tool_use", id: "t1", name: "Read", input: { file_path: "C:\\p\\shot.png" } },
      ]),
    )
    t = reduce(t, {
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "t1",
            content: [
              { type: "image", source: { type: "base64", media_type: "image/png", data: png } },
              { type: "text", text: "Captured." },
            ],
          },
        ],
      },
    })
    expect(t.items[0]).toMatchObject({
      kind: "tool",
      result: {
        text: "Captured.",
        images: [{ name: "shot.png", url: `data:image/png;base64,${png}` }],
      },
    })
  })

  it("names any other tool's picture as a capture, takes the MCP shape too, and never shows a type it should not", () => {
    let t = reduce(
      emptyTranscript(),
      assistant([{ type: "tool_use", id: "t1", name: "mcp__browser__capture", input: {} }]),
    )
    t = reduce(t, {
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "t1",
            content: [
              { type: "image", data: png, mimeType: "image/jpeg" },
              { type: "image", source: { type: "base64", media_type: "image/svg+xml", data: png } },
            ],
          },
        ],
      },
    })
    const r = (t.items[0] as Extract<Item, { kind: "tool" }>).result
    expect(r?.images).toEqual([
      { name: "Picture Claude captured", url: `data:image/jpeg;base64,${png}` },
    ])
    expect(r?.text).toBe("[image]")
  })

  // Owner, 22 Dec: on CNW every message read back showed the time it was read.
  it("gives each message read back the time it was written, or no time, never the time it was read", () => {
    let t = reduceHistory(emptyTranscript(), { type: "user", timestamp: "2026-12-20T09:15:00.000Z", message: { content: "Fix the login page" } })
    t = reduceHistory(t, {
      type: "assistant",
      timestamp: "2026-12-20T09:16:30.000Z",
      message: { content: [{ type: "text", text: "Done." }, { type: "tool_use", id: "tu1", name: "Read", input: { file_path: "a.ts" } }] },
    })
    // A tool result changes the tool's item; it keeps the time of the call.
    t = reduceHistory(t, {
      type: "user",
      timestamp: "2026-12-20T09:20:00.000Z",
      message: { content: [{ type: "tool_result", tool_use_id: "tu1", content: "ok" }] },
    })
    // One without a time (an older Host) shows none.
    t = reduceHistory(t, { type: "assistant", message: { content: [{ type: "text", text: "And that." }] } })
    expect(t.items.map((i) => [i.kind, i.at])).toEqual([
      ["user", Date.parse("2026-12-20T09:15:00.000Z")],
      ["text", Date.parse("2026-12-20T09:16:30.000Z")],
      ["tool", Date.parse("2026-12-20T09:16:30.000Z")],
      ["text", undefined],
    ])
    // Put before what the session shows now, the times stay.
    expect(withHistory(undefined, t).items[0]?.at).toBe(Date.parse("2026-12-20T09:15:00.000Z"))
  })

  // Owner, 27 Dec: "It keeps moving me back to the bottom on an active session." Read again on each CNW reconnect, every
  // item's id changed, so the list started over at its end.
  it("gives an item read back the same id in every read, from its message's uuid, wherever the read starts", () => {
    const msgs = [
      { type: "user", uuid: "u-1", message: { content: "first" } },
      { type: "assistant", uuid: "a-1", message: { content: [{ type: "text", text: "one" }, { type: "tool_use", id: "t1", name: "Read", input: { file_path: "a" } }] } },
      { type: "user", uuid: "u-2", message: { content: "second" } },
    ]
    const read = (list: unknown[]) => list.reduce<ReturnType<typeof emptyTranscript>>((t, m) => reduceHistory(t, m), emptyTranscript())
    const all = read(msgs).items.map((i) => i.id)
    const later = read(msgs.slice(2)).items.map((i) => i.id)
    expect(all).toEqual(["m:u-1:0", "m:a-1:0", "m:a-1:1", "m:u-2:0"])
    expect(later).toEqual(["m:u-2:0"])
  })

  it("shows a picture you attached as a picture again when the conversation is read back", () => {
    const t = reduceHistory(emptyTranscript(), {
      type: "user",
      message: {
        content: "What is wrong here?\n\n@.codehouse/attachments/0a1b2c-image.png @docs/flow.png",
      },
    })
    expect(t.items[0]).toEqual(
      expect.objectContaining({
        kind: "user",
        text: "What is wrong here?",
        images: [
          { path: ".codehouse/attachments/0a1b2c-image.png", name: "Pasted picture" },
          { path: "docs/flow.png", name: "flow.png" },
        ],
      }),
    )
  })

  it("leaves a mention outside the folder, or of something that is not a picture, as words", () => {
    for (const said of [
      "see @../secret.png",
      "see @C:/Users/x/a.png",
      "see @notes.md",
      "mail a@b.png",
    ])
      expect(splitPictures(said)).toEqual({ text: said, images: [] })
  })
})
