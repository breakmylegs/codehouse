// Owner, 7 Dec: a Host whose port is taken stops before it brings sessions back; one held briefly by a closing Host is waited for.
import net from "node:net"
import { describe, expect, it } from "vitest"
import { waitForPort } from "../src/port-wait.js"

const hold = () =>
  new Promise<net.Server>((resolve) => {
    const s = net.createServer()
    s.listen({ port: 0, host: "127.0.0.1" }, () => resolve(s))
  })
const portOf = (s: net.Server) => (s.address() as net.AddressInfo).port

describe("waiting for the Host's port", () => {
  it("says no when the port stays taken, and yes once it is let go", async () => {
    const s = await hold()
    const port = portOf(s)
    expect(await waitForPort(port, 300, 50)).toBe(false)
    setTimeout(() => s.close(), 200)
    expect(await waitForPort(port, 3000, 50)).toBe(true)
  })

  it("says yes at once for a free port", async () => {
    const s = await hold()
    const port = portOf(s)
    await new Promise((r) => s.close(r))
    expect(await waitForPort(port, 0)).toBe(true)
  })
})
