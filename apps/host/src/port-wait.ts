/**
 * Owner, 7 Dec (Codehouse crashing): a Host that found its port taken still brought every open session back, for up
 * to two minutes, and then stopped and took them down with it; the window started it again, three times. The port is
 * now checked first. An older Host that is still closing gets time to let go of it; if it does not, this Host stops
 * before it starts anything.
 */
import net from "node:net"

/** True once nothing listens on 127.0.0.1:port, waiting up to `ms`; false if something still does. */
export async function waitForPort(port: number, ms: number, everyMs = 1000): Promise<boolean> {
  const until = Date.now() + ms
  for (;;) {
    const free = await isFree(port)
    if (free !== false) return true
    if (Date.now() >= until) return false
    await new Promise((r) => setTimeout(r, Math.min(everyMs, Math.max(0, until - Date.now()))))
  }
}

/** False only when the port is in use: any other error is for the server's own start to report. */
function isFree(port: number): Promise<boolean | undefined> {
  return new Promise((resolve) => {
    const probe = net.createServer()
    probe.once("error", (e: NodeJS.ErrnoException) => resolve(e.code === "EADDRINUSE" ? false : undefined))
    probe.listen({ port, host: "127.0.0.1", exclusive: true }, () => probe.close(() => resolve(true)))
  })
}
