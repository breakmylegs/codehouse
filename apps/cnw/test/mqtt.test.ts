// O56, feature 7 (owner, 25 Nov; ADR 0033): the MQTT publisher for Home Assistant. Counts and states only (never a name),
// published retained and never subscribed; never into CNW's own network; the password sealed and never sent back; set
// by an owner or admin; published again only when something changed.
import crypto from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { checkMqtt, connectPacket, messagesFor, publish, publishPacket, type MqttConfig } from "../src/mqtt.js"
import { createCnw } from "../src/server.js"

let dir: string
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "cnw-mqtt-"))
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("the MQTT publisher (O56, 7)", () => {
  it("writes MQTT 3.1.1 CONNECT and retained QoS 0 PUBLISH packets", () => {
    const c = connectPacket("cnw-1", "ha", "pw")
    expect(c[0]).toBe(0x10)
    expect(c.subarray(2, 9).toString("latin1")).toBe("\x00\x04MQTT\x04")
    expect(c[9]).toBe(0x80 | 0x40 | 0x02)
    const p = publishPacket("codehouse/waiting", "3")
    expect([...p.subarray(0, 2)]).toEqual([0x31, 2 + 17 + 1])
    expect(p.subarray(4).toString("utf8")).toBe("codehouse/waiting3")
    // A payload over 127 bytes takes two length bytes.
    expect([...publishPacket("t", "x".repeat(200)).subarray(1, 3)]).toEqual([(3 + 200) % 128 | 0x80, Math.floor((3 + 200) / 128)])
  })

  it("checks the broker, refusing CNW's own network, and publishes counts and states only", () => {
    expect(checkMqtt({ host: "updater" })).toMatch(/own network/)
    expect(checkMqtt({ host: "127.0.0.1" })).toMatch(/own network/)
    expect(checkMqtt({ host: "ha.example.com", prefix: "home/#" })).toMatch(/topic prefix/)
    expect(checkMqtt({ host: "ha.example.com" })).toEqual({ host: "ha.example.com", port: 8883, tls: true, prefix: "codehouse" })
    expect(checkMqtt({ host: "ha.example.com", tls: false })).toMatchObject({ port: 1883, tls: false })
    expect(messagesFor("codehouse", { waiting: 2, working: 3, computers: [{ id: "c1", online: true }, { id: "c2", online: false }, { id: "bad/../id", online: true }] })).toEqual([
      ["codehouse/waiting", "2"],
      ["codehouse/working", "3"],
      ["codehouse/online", "2"],
      ["codehouse/computer/c1/online", "ON"],
      ["codehouse/computer/c2/online", "OFF"],
    ])
  })

  it("connects, waits for the broker to accept, publishes and disconnects; a refusal says so", async () => {
    const got: Buffer[] = []
    let refuse = false
    const broker = net.createServer((s) => {
      s.on("data", (d) => {
        got.push(d)
        if (d[0] === 0x10) s.write(Buffer.from([0x20, 0x02, 0x00, refuse ? 0x05 : 0x00]))
      })
    })
    await new Promise<void>((r) => broker.listen(0, "127.0.0.1", r))
    const port = (broker.address() as net.AddressInfo).port
    const c: MqttConfig = { host: "broker.example", port, tls: false, prefix: "codehouse", user: "ha" }
    const deps = { lookup: async () => [{ address: "203.0.113.5" }], connect: () => net.connect({ host: "127.0.0.1", port }) }
    try {
      await publish(c, "pw", [["codehouse/waiting", "1"]], deps)
      await new Promise((r) => setTimeout(r, 50))
      const all = Buffer.concat(got)
      expect(all.includes(Buffer.from("codehouse/waiting1"))).toBe(true)
      expect(all.at(-2)).toBe(0xe0)
      refuse = true
      await expect(publish(c, "wrong", [["codehouse/waiting", "1"]], deps)).rejects.toThrow(/refused the connection \(code 5\)/)
      // A name that points into CNW's own network is refused before connecting.
      await expect(publish(c, "pw", [], { ...deps, lookup: async () => [{ address: "172.30.0.5" }] })).rejects.toThrow(/own network/)
    } finally {
      broker.close()
    }
  })
})

describe("the MQTT publisher in CNW (O56, 7)", () => {
  it("is set by an owner, keeps the password sealed, and publishes when the counts change", async () => {
    const lines: string[] = []
    const published: Array<Array<[string, string]>> = []
    const { app, hub, pushLook } = await createCnw({ dataDir: dir, publicUrl: "https://cnw.home.arpa", log: (l) => void lines.push(l), webDir: path.join(dir, "none"), mqtt: async (_c, _p, m) => void published.push(m) })
    const code = /shown once\): (\S+)/.exec(lines.join("\n"))?.[1]
    const s = await app.inject({ method: "POST", url: "/api/setup", payload: { code, email: "ana@example.com", password: "a long password here" } })
    const owner = { cookie: String(s.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": s.json().csrf as string }
    const set = await app.inject({ method: "PUT", url: "/api/mqtt", headers: owner, payload: { host: "ha.example.com", user: "ha", pass: "mqtt-secret-pw" } })
    expect(set.json()).toEqual({ on: true, host: "ha.example.com", port: 8883, tls: true, prefix: "codehouse", user: "ha", passSet: true })
    expect(JSON.stringify((await app.inject({ method: "GET", url: "/api/mqtt", headers: { cookie: owner.cookie } })).json())).not.toContain("mqtt-secret-pw")
    expect(fs.readFileSync(path.join(dir, "mqtt.json"), "utf8")).not.toContain("mqtt-secret-pw")
    // A viewer cannot.
    const inv = await app.inject({ method: "POST", url: "/api/people/invite", headers: owner, payload: { email: "vi@example.com", role: "viewer" } })
    const acc = await app.inject({ method: "POST", url: "/api/invite/accept", payload: { token: new URL(inv.json().link).hash.slice(8), password: "a long password here" } })
    const vi = { cookie: String(acc.headers["set-cookie"]).split(";")[0]!, "x-csrf-token": acc.json().csrf as string }
    expect((await app.inject({ method: "PUT", url: "/api/mqtt", headers: vi, payload: { host: "evil.example.com" } })).statusCode).toBe(403)

    const made = await app.inject({ method: "POST", url: "/api/computers/code", headers: owner, payload: { label: "Laptop" } })
    const keys = crypto.generateKeyPairSync("ed25519")
    const id = (await app.inject({ method: "POST", url: "/agent/pair", payload: { code: made.json().code, publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64url"), label: "Laptop" } })).json().computer as string
    let pending: unknown[] = []
    const sock = {
      send: (d: string) => {
        const m = JSON.parse(d) as Record<string, unknown>
        if (m.type === "challenge") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "hello", computer: id, protocol: 2, signature: crypto.sign(null, Buffer.from(m.challenge as string), keys.privateKey).toString("base64url") })))
        if (m.type === "http") queueMicrotask(() => hub.agentMessage(sock, JSON.stringify({ type: "http_reply", id: m.id, status: 200, body: Buffer.from(JSON.stringify({ sessions: [], pending, health: {} })).toString("base64") })))
      },
      close: () => undefined,
    }
    hub.agentOpened(sock)
    await new Promise((r) => setTimeout(r, 10))
    await pushLook()
    expect(published).toHaveLength(1)
    expect(published[0]).toContainEqual(["codehouse/waiting", "0"])
    expect(published[0]).toContainEqual([`codehouse/computer/${id}/online`, "ON"])
    expect(JSON.stringify(published)).not.toContain("Laptop")
    // Nothing changed: nothing published.
    await pushLook()
    expect(published).toHaveLength(1)
    pending = [{ request: { id: "r1", toolName: "Bash", input: {}, project: "billing", verdict: { risk: 10 }, createdAt: new Date().toISOString() } }]
    await pushLook()
    expect(published).toHaveLength(2)
    expect(published[1]).toContainEqual(["codehouse/waiting", "1"])
    await app.close()
  })
})
