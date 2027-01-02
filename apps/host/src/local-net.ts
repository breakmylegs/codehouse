/**
 * Small helpers for the Host's own local listeners and children. Moved here from approver-process.ts (R-506 S2a), which
 * goes with the Approver: the Host's launch token and the local model providers' ports still use them.
 */
import { randomBytes } from "node:crypto"
import net from "node:net"

/** A fresh random bearer token for one Host launch. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url")
}

/** A port the operating system has just said is free, on 127.0.0.1 only (invariant 7). */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once("error", reject)
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address() as net.AddressInfo
      srv.close(() => resolve(port))
    })
  })
}
