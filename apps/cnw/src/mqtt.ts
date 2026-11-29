import net from "node:net"
import tls from "node:tls"
import { assertOutside, internalHost } from "./channels.js"

/**
 * O56, feature 7 (owner, 25 Nov; ADR 0033): an MQTT publisher for Home Assistant. Counts and states only: how many
 * requests wait, how many sessions work, and each computer online or not by its random id, never a name, a project or
 * a command. It only publishes (MQTT 3.1.1, QoS 0, retained, so Home Assistant sees the last state when it starts); it
 * subscribes to nothing, so nothing can be approved, started or changed over MQTT. Written here rather than with a
 * client library: CONNECT, PUBLISH and DISCONNECT are all it needs. Like a channel, it never points into CNW's own
 * network, and its password is kept sealed and never sent back.
 */
export interface MqttConfig {
  host: string
  port: number
  tls: boolean
  /** Topics start with this, "codehouse" unless set. */
  prefix: string
  user?: string
}

const TOPIC_PREFIX = /^[A-Za-z0-9_-][A-Za-z0-9_/-]{0,59}$/

/** The settings as typed, checked; a message when they cannot be used. */
export function checkMqtt(raw: unknown): MqttConfig | string {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const host = typeof o.host === "string" ? o.host.trim().toLowerCase() : ""
  if (!/^[a-z0-9.-]{1,253}$/.test(host) && !net.isIP(host)) return "The broker is a host name or an address."
  if (internalHost(host)) return "That broker is inside Neighbourhood Watch's own network, which nothing may reach."
  const useTls = o.tls !== false
  const port = o.port === undefined || o.port === "" ? (useTls ? 8883 : 1883) : Number(o.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "The port is 1 to 65535."
  const prefix = typeof o.prefix === "string" && o.prefix.trim() ? o.prefix.trim() : "codehouse"
  if (!TOPIC_PREFIX.test(prefix) || prefix.includes("+") || prefix.includes("#") || prefix.endsWith("/")) return "The topic prefix is letters, digits, dashes, underscores and slashes, such as codehouse."
  const user = typeof o.user === "string" && o.user.trim() ? o.user.trim().slice(0, 100) : undefined
  return { host, port, tls: useTls, prefix, ...(user ? { user } : {}) }
}

export interface Fleet {
  waiting: number
  working: number
  computers: Array<{ id: string; online: boolean }>
}

/** What is published: topic and payload pairs, counts and states only. */
export function messagesFor(prefix: string, f: Fleet): Array<[string, string]> {
  const out: Array<[string, string]> = [
    [`${prefix}/waiting`, String(f.waiting)],
    [`${prefix}/working`, String(f.working)],
    [`${prefix}/online`, String(f.computers.filter((c) => c.online).length)],
  ]
  for (const c of f.computers) if (/^[A-Za-z0-9_-]{1,64}$/.test(c.id)) out.push([`${prefix}/computer/${c.id}/online`, c.online ? "ON" : "OFF"])
  return out
}

// ---- MQTT 3.1.1, publishing only ----

const str = (s: string) => {
  const b = Buffer.from(s, "utf8")
  const len = Buffer.alloc(2)
  len.writeUInt16BE(b.length)
  return Buffer.concat([len, b])
}

function remaining(n: number): Buffer {
  const out: number[] = []
  do {
    let byte = n % 128
    n = Math.floor(n / 128)
    if (n > 0) byte |= 0x80
    out.push(byte)
  } while (n > 0)
  return Buffer.from(out)
}

export function connectPacket(clientId: string, user?: string, pass?: string): Buffer {
  const flags = (user ? 0x80 : 0) | (user && pass ? 0x40 : 0) | 0x02
  const keepAlive = Buffer.from([0, 30])
  const head = Buffer.concat([str("MQTT"), Buffer.from([4, flags]), keepAlive])
  const body = Buffer.concat([head, str(clientId), ...(user ? [str(user)] : []), ...(user && pass ? [str(pass)] : [])])
  return Buffer.concat([Buffer.from([0x10]), remaining(body.length), body])
}

/** PUBLISH, QoS 0, retained. */
export function publishPacket(topic: string, payload: string): Buffer {
  const body = Buffer.concat([str(topic), Buffer.from(payload, "utf8")])
  return Buffer.concat([Buffer.from([0x31]), remaining(body.length), body])
}

export const DISCONNECT = Buffer.from([0xe0, 0x00])

/** Connects, publishes each message, and disconnects; resolves once the broker accepted the connection and all was sent. */
export async function publish(c: MqttConfig, pass: string | undefined, messages: Array<[string, string]>, o: { lookup?: (h: string) => Promise<Array<{ address: string }>>; connect?: () => net.Socket } = {}): Promise<void> {
  await assertOutside(c.host, o.lookup)
  const socket = o.connect ? o.connect() : c.tls ? tls.connect({ host: c.host, port: c.port, servername: net.isIP(c.host) ? undefined : c.host }) : net.connect({ host: c.host, port: c.port })
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => (socket.destroy(), reject(new Error("The broker did not answer in 10 seconds."))), 10_000)
    const fail = (e: Error) => (clearTimeout(timer), socket.destroy(), reject(e))
    socket.once("error", fail)
    socket.once(c.tls && !o.connect ? "secureConnect" : "connect", () => socket.write(connectPacket(`cnw-${process.pid}`, c.user, pass)))
    socket.once("data", (d: Buffer) => {
      // CONNACK: 0x20 0x02, flags, return code (0 accepted).
      if (d[0] !== 0x20 || d[3] !== 0) return fail(new Error(d[0] === 0x20 ? `The broker refused the connection (code ${d[3]}): check the user and password.` : "That is not an MQTT broker."))
      for (const [t, p] of messages) socket.write(publishPacket(t, p))
      socket.end(DISCONNECT, () => (clearTimeout(timer), resolve()))
    })
  })
}
