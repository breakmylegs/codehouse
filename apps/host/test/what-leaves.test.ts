// UX audit, 18 Dec (personas 18, 3): what leaves this computer, worked out from the settings, so it says on only for
// what is on, and names where each goes.
import { describe, expect, it } from "vitest"
import type { GatehouseConfig } from "@gatehouse/shared/node"
import { whatLeaves } from "../src/what-leaves.js"

const on = (items: ReturnType<typeof whatLeaves>) => items.filter((i) => i.on).map((i) => i.id)

describe("what leaves this computer", () => {
  it("on a fresh install: Claude and the update check, nothing else", () => {
    const items = whatLeaves({ config: {} as GatehouseConfig })
    expect(on(items)).toEqual(["claude", "updates"])
    expect(items.find((i) => i.id === "updates")?.to).toBe("github.com")
  })

  it("follows each setting, and names where each goes", () => {
    const config = {
      push: { ntfy: { enabled: true, server: "https://ntfy.example.org" }, slack: { enabled: false } },
      localRelay: { enabled: true, publicUrl: "https://relay.example.org/x" },
      telemetry: { file: true },
      providers: { multi: { enabled: true }, local: { url: "http://127.0.0.1:11434" } },
      updates: { checkEveryMinutes: 60, downloadInBackground: false },
    } as unknown as GatehouseConfig
    const items = whatLeaves({ config, cnw: { paired: true, on: false } })
    expect(on(items)).toEqual(["claude", "ntfy", "phone", "updates", "local-models", "telemetry"])
    expect(items.find((i) => i.id === "ntfy")?.to).toBe("ntfy.example.org")
    expect(items.find((i) => i.id === "phone")?.to).toBe("relay.example.org")
    expect(items.find((i) => i.id === "updates")?.sends).toMatch(/every 60 minutes\. Nothing/)
    expect(items.find((i) => i.id === "telemetry")?.to).toMatch(/this computer only/)
  })

  it("lists the GitHub and 1Password connectors when they are on", () => {
    const items = whatLeaves({ config: { forges: { github: true }, onePassword: true } as unknown as GatehouseConfig })
    expect(on(items)).toEqual(["claude", "updates", "github", "1password"])
    expect(items.find((i) => i.id === "github")?.to).toBe("github.com")
  })

  it("counts a paired phone, and Neighbourhood Watch only when paired and on", () => {
    const items = whatLeaves({ config: {} as GatehouseConfig, cnw: { paired: true, on: true }, phoneDevices: 1 })
    expect(on(items)).toEqual(["claude", "phone", "cnw", "updates"])
  })
})
