// E-002 (30 Nov): whether anyone is using this Windows PC, for the escalation ladder, as away-mac.ts does on the Mac:
// away at once while the lock screen is up, or after 2 minutes without input; anything unreadable counts as here.
import { describe, expect, it } from "vitest"
import { AWAY_AFTER_MS, parseWinIdle, windowsAway } from "../src/away-windows.js"

describe("whether anyone is using this Windows PC", () => {
  it("reads the idle time and the lock screen, and nothing from output it does not know", () => {
    expect(parseWinIdle("1234 False\r\n")).toEqual({ idleMs: 1234, locked: false })
    expect(parseWinIdle("5 True")).toEqual({ idleMs: 5, locked: true })
    expect(parseWinIdle("-1 False")).toBeUndefined()
    expect(parseWinIdle("Add-Type : error")).toBeUndefined()
  })

  it("is away while locked or after 2 minutes, here before, or when it cannot be read", async () => {
    const at = (out: string | Error) => windowsAway(async () => (out instanceof Error ? Promise.reject(out) : out))()
    expect(await at(`${AWAY_AFTER_MS} False`)).toBe(true)
    expect(await at(`${AWAY_AFTER_MS - 1000} False`)).toBe(false)
    expect(await at("10 True")).toBe(true)
    expect(await at("")).toBe(false)
    expect(await at(new Error("timed out"))).toBe(false)
  })

  it.skipIf(process.platform !== "win32")("asks Windows for real and gets an answer it can read", async () => {
    const { execFileSync } = await import("node:child_process")
    const { IDLE_PS } = await import("../src/away-windows.js")
    const out = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", IDLE_PS], { encoding: "utf8", windowsHide: true, timeout: 30_000 })
    expect(parseWinIdle(out)).toEqual({ idleMs: expect.any(Number), locked: expect.any(Boolean) })
  }, 60_000)
})
