// /tasks: each background task's kind and what it did last, the ones that ended with how, and the end of a finished
// task's output only from its own file in the temporary folder.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { isTaskOutputFile, taskTypeOf } from "../src/sessions.js"
import { buildStack, type Stack } from "./stack.js"

let s: Stack
beforeAll(async () => {
  s = await buildStack({ hardTimeoutMs: 1500, phoneExpiryMs: 800 })
}, 60000)
afterAll(() => s.stop())

describe("the background tasks of a session", () => {
  it("say their kind and what they did last, and keep the ten that ended last", async () => {
    const session = await s.manager.start({ cwd: s.repo })
    const q = s.sdk.queries.at(-1)!
    q.emit({ type: "system", subtype: "background_tasks_changed", tasks: [{ task_id: "m1", task_type: "monitor_mcp", description: "watch the build" }] })
    q.emit({ type: "system", subtype: "task_progress", task_id: "m1", description: "watch the build", summary: "3 errors so far", usage: { total_tokens: 0, tool_uses: 0, duration_ms: 1 } })
    await vi.waitFor(() =>
      expect(session.info().backgroundTasks).toEqual([expect.objectContaining({ id: "m1", type: "monitor", progress: "3 errors so far" })]),
    )
    for (let i = 0; i < 12; i++) {
      q.emit({ type: "system", subtype: "background_tasks_changed", tasks: [{ task_id: `t${i}`, task_type: "local_bash", description: `job ${i}` }] })
      q.emit({ type: "system", subtype: "task_notification", task_id: `t${i}`, status: i === 11 ? "failed" : "completed", output_file: "", summary: `done ${i}` })
    }
    await vi.waitFor(() => expect(session.info().finishedTasks).toHaveLength(10))
    expect(session.info().finishedTasks?.at(-1)).toMatchObject({ id: "t11", type: "shell", status: "failed", summary: "done 11", description: "job 11" })
    expect(session.info().finishedTasks?.at(-1)?.output).toBeUndefined()
    expect(session.info().backgroundTasks).toBeUndefined()
  })

  it("read output only from the task's own file in the temporary folder", () => {
    const top = fs.mkdtempSync(path.join(os.tmpdir(), "claude-test-"))
    const dir = path.join(top, "proj", "sess", "tasks")
    fs.mkdirSync(dir, { recursive: true })
    try {
      const own = path.join(dir, "abc.output")
      fs.writeFileSync(own, "hi")
      expect(isTaskOutputFile(own, "abc")).toBe(true)
      expect(isTaskOutputFile(own, "other")).toBe(false)
      expect(isTaskOutputFile(path.join(dir, "missing.output"), "missing")).toBe(false)
      expect(isTaskOutputFile(own, "../abc")).toBe(false)
      // A file of that name anywhere else, or a link out to one, is refused.
      const outside = path.join(s.repo, "abc.output")
      fs.writeFileSync(outside, "secret")
      expect(isTaskOutputFile(outside, "abc")).toBe(false)
      const link = path.join(dir, "lnk.output")
      // Windows lets only an administrator or Developer Mode make a file link (EPERM otherwise): checked where it can
      // be made, which is every Mac and a Windows set up for it.
      let linked = true
      try {
        fs.symlinkSync(outside, link)
      } catch (e) {
        if (process.platform !== "win32" || (e as NodeJS.ErrnoException).code !== "EPERM") throw e
        linked = false
      }
      if (linked) expect(isTaskOutputFile(link, "lnk")).toBe(false)
    } finally {
      fs.rmSync(top, { recursive: true, force: true })
    }
    expect([taskTypeOf("local_bash"), taskTypeOf("local_agent"), taskTypeOf("local_workflow"), taskTypeOf(undefined)]).toEqual(["shell", "subagent", "workflow", undefined])
  })
})
