// Audit, 18 Dec: the Host logged "no checkpoint: git init failed: " with nothing after it. git had failed with nothing
// on stderr, and an empty stderr hid the error's own message.
import { describe, expect, it } from "vitest"
import { gitFailure } from "../src/node/checkpoint.js"

describe("why a git call failed", () => {
  it("is git's own first line when it wrote one", () => {
    expect(gitFailure({ stderr: "fatal: not a git repository\nmore", message: "Command failed", code: 128 })).toBe(
      "fatal: not a git repository",
    )
  })

  it("is the error's message and exit code when git said nothing", () => {
    expect(gitFailure({ stderr: "", message: "Command failed: git init", code: 3221225477 })).toBe(
      "Command failed: git init, exit code 3221225477",
    )
    expect(gitFailure({ stderr: "  ", message: "Command failed: git init", signal: "SIGTERM" })).toBe(
      "Command failed: git init, stopped by SIGTERM",
    )
    expect(gitFailure({ message: "spawn git ENOENT", code: "ENOENT" })).toBe("spawn git ENOENT, exit code ENOENT")
  })

  it("never comes back empty", () => {
    expect(gitFailure({ stderr: "" })).toBe("no reason given")
  })
})
