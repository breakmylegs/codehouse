// R-506 redirect guard (Everworld, probe 24b, 2 Jan 2027): in a session HQ runs or no one watches, a shell command may
// not write a file by redirection, tee or a writing cmdlet, which Claude Code's own settings cannot see.
import { describe, expect, it } from "vitest"
import { createHoldHook, shellWrite, type SessionHookDeps } from "../src/hooks.js"

describe("a shell write (R-506 redirect guard)", () => {
  it("is found in a redirect, tee or a writing cmdlet, and not in quotes, a descriptor or the null device", () => {
    for (const c of [
      "printf x > S/x.txt",
      "echo hi >> log.txt",
      "ls 2> err.txt",
      "cat a &> out",
      "npm test | tee out.txt",
      "echo x >|out",
      "cd a && echo x>out",
    ])
      expect(shellWrite(c, "Bash"), c).toBeDefined()
    for (const c of [
      "git status",
      'echo "a > b"',
      "echo 'x >> y'",
      "npm test 2>&1",
      "ls > /dev/null 2>&1",
      "node -e 'a => a'",
      "grep -c '>' file",
      "echo hi >&2",
    ])
      expect(shellWrite(c, "Bash"), c).toBeUndefined()
    expect(shellWrite("Get-Date | Out-File x.txt", "PowerShell")).toBe("Out-File")
    expect(shellWrite("Set-Content -Path a -Value b", "PowerShell")).toBe("Set-Content")
    expect(shellWrite("dir > $null", "PowerShell")).toBeUndefined()
    expect(shellWrite("dir > nul", "PowerShell")).toBeUndefined()
    expect(shellWrite("Get-ChildItem", "PowerShell")).toBeUndefined()
  })

  it("is refused by the hold hook in a guarded session, counted without the command, and left alone elsewhere", async () => {
    let guarded = true
    let refused = 0
    const deps = {
      sessionId: "s",
      cwd: "C:/ew",
      audit: {} as never,
      kill: () => false,
      decided: new Set<string>(),
      onEvent: () => undefined,
      log: () => undefined,
      guardRedirects: () => guarded,
      onRedirectRefused: () => void refused++,
    } as unknown as SessionHookDeps
    const hook = createHoldHook(deps)
    const call = (command: string, tool = "Bash") =>
      hook({ hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command }, tool_use_id: "t", session_id: "s", transcript_path: "", cwd: "C:/ew" } as never, "t", { signal: new AbortController().signal })
    const denied = (o: unknown) => JSON.stringify(o).includes('"deny"')
    expect(denied(await call("printf x > S/x.txt"))).toBe(true)
    expect(denied(await call("Get-Date | Out-File x", "PowerShell"))).toBe(true)
    expect(denied(await call("git status"))).toBe(false)
    expect(refused).toBe(2)
    guarded = false
    expect(denied(await call("printf x > S/x.txt"))).toBe(false)
  })
})
