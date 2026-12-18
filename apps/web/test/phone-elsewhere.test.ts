// @vitest-environment jsdom
// UX audit, 18 Dec: a page made for a computer, opened on a phone, gave "this address" even when it was 127.0.0.1,
// which on a phone is the phone itself. The first fix's pattern lost its backslashes on its way into the file
// ("127.d+.d+.d+"), so 127.0.0.1 still slipped through; this pins it down.
import { describe, expect, it } from "vitest"
import { isLoopbackHost } from "../src/components/Phone"

describe("this computer's own address", () => {
  it("is 127.x.x.x, localhost or [::1], and nothing else", () => {
    for (const h of ["127.0.0.1", "127.1.2.3", "localhost", "LOCALHOST", "[::1]"]) expect(isLoopbackHost(h), h).toBe(true)
    for (const h of ["cnw.example.com", "192.168.1.20", "127x0d0d1", "10.0.0.127", "codehouse.local"])
      expect(isLoopbackHost(h), h).toBe(false)
  })
})
