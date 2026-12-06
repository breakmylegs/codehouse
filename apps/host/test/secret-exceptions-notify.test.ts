// ADR 0086: a use of a secrets file under a secret exception is decided on the desktop: a push channel names the
// exception and the file, and never offers Allow for it.
import { describe, expect, it } from "vitest"
import { PushCodes, summarise } from "../src/push/codes.js"

const view = (ruleId: string, risk = 95) =>
  ({
    request: {
      id: "r1",
      kind: "permission",
      toolName: "Bash",
      input: { command: 'ssh pve "bao kv put x v=- < /root/homarr/api.key"' },
      verdict: { outcome: "escalate", ruleId, risk, reason: "Secret exception home-ops-keys: /root/homarr/api.key (pipe, through ssh pve). Only you, on the desktop, can approve it, each time.", decidedBy: "rules", policyHash: "h" },
    },
  }) as never

describe("ADR 0086: notifications of a secret exception's use", () => {
  it("name the exception and the file on push channels", () => {
    expect(summarise(view("secret-exception"), (t) => t)).toBe(
      "Secret exception home-ops-keys: /root/homarr/api.key (pipe, through ssh pve). Only you, on the desktop, can approve it, each time.",
    )
  })

  it("never offer Allow, whatever the channel's limit", () => {
    const codes = new PushCodes({ broker: { resolve: () => ({ ok: true }) } as never, expiryMs: () => 600_000, onRefused: () => undefined })
    expect(codes.issue(view("secret-exception"), 100).allow).toBeUndefined()
    expect(codes.issue(view("secret-exception"), 100).deny).toBeDefined()
    expect(codes.issue(view("network", 60), 100).allow).toBeDefined()
  })
})
