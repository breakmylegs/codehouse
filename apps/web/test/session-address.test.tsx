// @vitest-environment jsdom
// O56: an address that names a session (Neighbourhood Watch's fleet view opens /app/?computer=<id>&session=<id>) opens
// the window on that session, alone; a name that is not a session id is ignored.
import { describe, expect, it, vi } from "vitest"

describe("a session named in the address (O56)", () => {
  it("opens on it", async () => {
    history.replaceState(null, "", "/app/?computer=c1&session=01a2-s9")
    vi.resetModules()
    const { useStore } = await import("../src/store")
    expect(useStore.getState()).toMatchObject({ route: "workspace", selectedSession: "01a2-s9", panes: [] })
  })

  it("ignores a name that is not a session id", async () => {
    history.replaceState(null, "", "/app/?session=%3Cscript%3E")
    vi.resetModules()
    const { useStore } = await import("../src/store")
    expect(useStore.getState().selectedSession).not.toBe("<script>")
  })
})
