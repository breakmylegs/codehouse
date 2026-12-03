import { startAuthentication, startRegistration } from "@simplewebauthn/browser"
import {
  b64u,
  exportPublicKey,
  fingerprint,
  generateKeyPair,
  openJson,
  type Sealed,
} from "@gatehouse/shared/e2e"
import {
  newEnvelope,
  openRequest,
  SESSIONS_AAD,
  signAndSeal,
  type OpenedRequest,
  type PhoneSessions,
} from "@gatehouse/shared/phone-protocol"
import { COMMAND_AAD, PHONE_PROMPT_MAX } from "@gatehouse/shared/relay-protocol"
import { storage, type DeviceInfo, type KeyMaterial } from "./storage"

/** Everything the phone does that is not drawing. Kept free of React so it can be tested and read on its own. */

export class RelayError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export async function call<T>(
  method: string,
  url: string,
  body?: unknown,
  bearer?: string,
): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new RelayError(0, "Could not reach Codehouse. Check your connection and try again.")
  }
  const text = await res.text()
  let json: unknown
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    throw new RelayError(res.status, `The server answered ${res.status} with something unexpected.`)
  }
  if (!res.ok) {
    const m = (json as { error?: string } | undefined)?.error
    throw new RelayError(
      res.status,
      res.status === 404
        ? "Not found. Check the code and try again."
        : res.status === 429
          ? "Too many tries. Wait a minute and try again."
          : (m ?? `The server answered ${res.status}.`),
    )
  }
  return json as T
}

export const isStandalone = (): boolean =>
  (navigator as unknown as { standalone?: boolean }).standalone === true ||
  matchMedia("(display-mode: standalone)").matches
export const isIos = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent)

// ---- pairing ----

export interface PairProgress {
  pairingId: string
  fingerprint: string
  code: string
}

/** Steps 2 to 4 of pairing, on the phone. Returns the six digits to compare with the desktop. */
export async function register(
  code: string,
  phoneName: string,
  askForPush: boolean,
): Promise<
  PairProgress & {
    keys: KeyMaterial
    info: { rpId: string; origin: string; hostPublicKey: string }
  }
> {
  const clean = code.trim().toUpperCase()
  const info = await call<{
    pairingId: string
    challenge: string
    hostPublicKey: string
    rpId: string
    origin: string
  }>("GET", `/api/phone/pairing-info?code=${encodeURIComponent(clean)}`)
  const kp = await generateKeyPair(false)
  const keys: KeyMaterial = {
    privateKey: kp.privateKey,
    publicKey: await exportPublicKey(kp.publicKey),
  }
  const registration = await startRegistration({
    optionsJSON: {
      rp: { id: info.rpId, name: "Codehouse" },
      user: {
        id: b64u(crypto.getRandomValues(new Uint8Array(16))),
        name: "gatehouse",
        displayName: "Codehouse",
      },
      challenge: info.challenge,
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      timeout: 120_000,
      attestation: "none",
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
      },
    },
  })
  const pushSubscription = askForPush ? await subscribePush().catch(() => undefined) : undefined
  await call("POST", `/api/phone/pairings/${info.pairingId}/register`, {
    code: clean,
    phoneName,
    ecdhPublicKey: keys.publicKey,
    registration,
    ...(pushSubscription ? { pushSubscription } : {}),
  })
  const fp = await fingerprint({
    hostPublicKey: info.hostPublicKey,
    phonePublicKey: keys.publicKey,
    credentialId: registration.id,
  })
  await storage.setKeys(keys)
  // The device record is written only when the desktop confirms, so an abandoned pairing leaves nothing usable behind.
  sessionStorage.setItem(
    "gatehouse.pairing",
    JSON.stringify({
      pairingId: info.pairingId,
      code: clean,
      credentialId: registration.id,
      name: phoneName,
      hostPublicKey: info.hostPublicKey,
      rpId: info.rpId,
      origin: info.origin,
    }),
  )
  return { pairingId: info.pairingId, fingerprint: fp, code: clean, keys, info }
}

/** Waits for the desktop to confirm the six digits. Resolves with the device record once it has. */
export async function awaitConfirmation(
  pairingId: string,
  code: string,
  signal: AbortSignal,
): Promise<DeviceInfo> {
  const saved = JSON.parse(sessionStorage.getItem("gatehouse.pairing") ?? "{}") as {
    credentialId: string
    name: string
    hostPublicKey: string
    rpId: string
    origin: string
  }
  while (!signal.aborted) {
    const s = await call<{ status: string; phoneId?: string }>(
      "GET",
      `/api/phone/pairings/${pairingId}/status?code=${encodeURIComponent(code)}`,
    )
    if (s.status === "confirmed" && s.phoneId) {
      const device: DeviceInfo = {
        phoneId: s.phoneId,
        hostPublicKey: saved.hostPublicKey,
        rpId: saved.rpId,
        origin: saved.origin,
        credentialId: saved.credentialId,
        name: saved.name,
      }
      await storage.setDevice(device)
      sessionStorage.removeItem("gatehouse.pairing")
      return device
    }
    if (s.status === "expired")
      throw new RelayError(410, "The code expired. Ask the desktop for a new one.")
    await new Promise((r) => setTimeout(r, 2000))
  }
  throw new Error("Cancelled")
}

// ---- push ----

export async function subscribePush(): Promise<{
  endpoint: string
  keys: { p256dh: string; auth: string }
}> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window))
    throw new Error("Notifications are not available here")
  if ((await Notification.requestPermission()) !== "granted")
    throw new Error("Notifications were not allowed")
  const reg = await navigator.serviceWorker.ready
  const cfg = await call<{ vapidPublicKey: string }>("GET", "/api/public/config")
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: b64ToBytes(cfg.vapidPublicKey),
  })
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  return { endpoint: j.endpoint, keys: j.keys }
}

const b64ToBytes = (s: string): Uint8Array<ArrayBuffer> => {
  const t = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4)
  const bin = atob(t)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// ---- the session ----

export interface Session {
  token: string
  expiresAt: number
}

/** Face ID, through the passkey. The Relay checks the assertion before it gives out a session. */
export async function unlock(device: DeviceInfo): Promise<Session> {
  const options = await call<{
    challenge: string
    rpId: string
    allowCredentials?: Array<{ id: string }>
  }>("POST", "/api/phone/session/challenge", { phoneId: device.phoneId })
  const assertion = await startAuthentication({ optionsJSON: options as never })
  const s = await call<{ token: string; expiresAt: string }>("POST", "/api/phone/session", {
    phoneId: device.phoneId,
    assertion,
  })
  return { token: s.token, expiresAt: Date.parse(s.expiresAt) }
}

export interface PendingItem {
  relayId: string
  opened?: OpenedRequest
  error?: string
  expiresAt: string
  resolved?: { at: string; summary: string }
}

type RawPending = Array<{ id: string; sealed: Sealed; expiresAt: string; resolvedAt?: string; summary?: string }>
type RawSessions = { sealed: Sealed; at: string }

/** E-047: what was last kept for offline, exactly as the Relay sent it (sealed to this phone). */
export interface LastViewRaw {
  pendingAt?: string
  pending?: RawPending
  sessionsAt?: string
  sessions?: RawSessions
}

/** E-047: keeps a sealed answer for when there is no signal; storage that fails loses only the offline view. */
async function keep(part: "pending" | "sessions", raw: RawPending | RawSessions, now = new Date()): Promise<void> {
  try {
    const was = ((await storage.lastView()) ?? {}) as LastViewRaw
    await storage.setLastView({ ...was, [part]: raw, [`${part}At`]: now.toISOString() })
  } catch {
    // no storage: nothing to show offline
  }
}

export async function loadPending(session: Session, keys: KeyMaterial): Promise<PendingItem[]> {
  const list = await call<RawPending>("GET", "/api/phone/pending", undefined, session.token)
  void keep("pending", list)
  return openPending(list, keys)
}

async function openPending(list: RawPending, keys: KeyMaterial): Promise<PendingItem[]> {
  const out: PendingItem[] = []
  for (const r of list) {
    const base: PendingItem = {
      relayId: r.id,
      expiresAt: r.expiresAt,
      ...(r.resolvedAt ? { resolved: { at: r.resolvedAt, summary: r.summary ?? "Decided" } } : {}),
    }
    try {
      out.push({ ...base, opened: await openRequest(r.sealed, keys.privateKey, r.id) })
    } catch {
      out.push({
        ...base,
        error:
          "This request could not be opened or did not match its checksum, so it cannot be answered here.",
      })
    }
  }
  return out
}

/**
 * G32: the sessions Codehouse shared with this phone, opened with the phone's own key. None yet (the computer has not
 * sent them, or the Relay restarted a moment ago) is an empty list, not an error.
 */
export async function loadSessions(session: Session, keys: KeyMaterial): Promise<PhoneSessions> {
  let got: { sealed: Sealed; at: string }
  try {
    got = await call<{ sealed: Sealed; at: string }>(
      "GET",
      "/api/phone/sessions",
      undefined,
      session.token,
    )
  } catch (e) {
    if (e instanceof RelayError && e.status === 404) return { at: "", sessions: [] }
    throw e
  }
  void keep("sessions", got)
  return openSessions(got, keys)
}

async function openSessions(got: RawSessions, keys: KeyMaterial): Promise<PhoneSessions> {
  const opened = await openJson<PhoneSessions>(got.sealed, keys.privateKey, SESSIONS_AAD)
  if (!opened || !Array.isArray(opened.sessions)) throw new Error("The sessions could not be read.")
  return opened
}

/**
 * E-047: the last view, opened with this phone's key, for when there is no signal: when each part was kept, and the
 * requests and sessions as they were. Read only: an answer still needs a live connection, where the Host checks its
 * nonce and expiry (invariant 8). Undefined when nothing was kept.
 */
export async function readLastView(
  keys: KeyMaterial,
): Promise<{ at: string; items: PendingItem[]; sessions?: PhoneSessions } | undefined> {
  let raw: LastViewRaw | undefined
  try {
    raw = (await storage.lastView()) as LastViewRaw | undefined
  } catch {
    return undefined
  }
  if (!raw?.pending && !raw?.sessions) return undefined
  const items = raw.pending ? await openPending(raw.pending, keys) : []
  const sessions = raw.sessions ? await openSessions(raw.sessions, keys).catch(() => undefined) : undefined
  const at = [raw.pendingAt, raw.sessionsAt].filter((x): x is string => !!x).sort()[0] ?? ""
  return { at, items, ...(sessions ? { sessions } : {}) }
}

/** E-047: Face ID on this phone before the offline view shows, as unlocking does (nothing is sent). */
export async function checkHere(device: DeviceInfo): Promise<void> {
  const challenge = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
  await signWith(device)(challenge)
}

// ---- answering ----

const ttl = { decision: 5 * 60_000, kill: 60_000 }

function signWith(device: DeviceInfo) {
  return (challenge: string) =>
    startAuthentication({
      optionsJSON: {
        challenge,
        rpId: device.rpId,
        allowCredentials: [{ id: device.credentialId, type: "public-key" }],
        userVerification: "required",
        timeout: 60_000,
      },
    }) as unknown as Promise<Record<string, unknown>>
}

export async function answer(
  session: Session,
  device: DeviceInfo,
  item: PendingItem,
  what: { decision: "allow" | "deny"; message?: string } | { answers: Record<string, string> },
): Promise<void> {
  const o = item.opened
  if (!o) throw new Error("This request cannot be answered")
  if ("decision" in what && what.decision === "allow" && o.oversize)
    throw new Error("This request is too long to show here, so it can only be denied.")
  const envelope =
    "decision" in what
      ? newEnvelope({
          type: "decision",
          deviceId: device.phoneId,
          now: Date.now(),
          ttlMs: ttl.decision,
          requestId: o.payload.id,
          nonce: o.payload.nonce,
          payloadHash: o.payloadHash,
          decision: what.decision,
          ...(what.message ? { message: what.message } : {}),
        })
      : newEnvelope({
          type: "answer",
          deviceId: device.phoneId,
          now: Date.now(),
          ttlMs: ttl.decision,
          requestId: o.payload.id,
          nonce: o.payload.nonce,
          payloadHash: o.payloadHash,
          answers: what.answers,
        })
  const sealed = await signAndSeal(envelope, signWith(device), device.hostPublicKey, item.relayId)
  await call("POST", "/api/phone/envelopes", { requestId: item.relayId, sealed }, session.token)
}

/** D-025: "I'm still here", for a session's dead-man timer, signed with this phone's passkey. */
/**
 * E-036: "Decide at my desk": signed with the passkey and bound to the request like a decision, it stops the pings for
 * it and puts it at the top of the desktop's list. It decides nothing, and the request still times out to a deny.
 */
export async function deferToDesk(session: Session, device: DeviceInfo, item: PendingItem): Promise<void> {
  const o = item.opened
  if (!o) throw new Error("This request cannot be moved")
  const envelope = newEnvelope({
    type: "defer",
    deviceId: device.phoneId,
    now: Date.now(),
    ttlMs: ttl.decision,
    requestId: o.payload.id,
    nonce: o.payload.nonce,
    payloadHash: o.payloadHash,
  })
  const sealed = await signAndSeal(envelope, signWith(device), device.hostPublicKey, item.relayId)
  await call("POST", "/api/phone/envelopes", { requestId: item.relayId, sealed }, session.token)
}

export async function stillHere(session: Session, device: DeviceInfo): Promise<void> {
  const envelope = newEnvelope({ type: "heartbeat", deviceId: device.phoneId, now: Date.now(), ttlMs: ttl.kill })
  const sealed = await signAndSeal(envelope, signWith(device), device.hostPublicKey, "kill")
  await call("POST", "/api/phone/envelopes", { sealed }, session.token)
}

export async function kill(session: Session, device: DeviceInfo): Promise<void> {
  const envelope = newEnvelope({
    type: "kill",
    deviceId: device.phoneId,
    now: Date.now(),
    ttlMs: ttl.kill,
  })
  const sealed = await signAndSeal(envelope, signWith(device), device.hostPublicKey, "kill")
  await call("POST", "/api/phone/envelopes", { sealed }, session.token)
}

/**
 * G32 (invariant 11 as amended 30 Oct): a message to an open session, or Interrupt, signed with this phone's passkey
 * (Face ID) over the whole envelope and sealed to the computer's key, so the Relay sees neither the session nor the
 * words. Codehouse checks the signature, records it, and only then sends it on.
 */
export async function sendToSession(
  session: Session,
  device: DeviceInfo,
  what: { sessionId: string; text: string } | { sessionId: string; interrupt: true },
): Promise<void> {
  const text = "text" in what ? what.text.trim().slice(0, PHONE_PROMPT_MAX) : undefined
  if (text !== undefined && !text) throw new Error("Write a message first.")
  const envelope = newEnvelope({
    type: text !== undefined ? "prompt" : "interrupt",
    deviceId: device.phoneId,
    now: Date.now(),
    ttlMs: ttl.kill,
    sessionId: what.sessionId,
    ...(text !== undefined ? { text } : {}),
  })
  const sealed = await signAndSeal(envelope, signWith(device), device.hostPublicKey, COMMAND_AAD)
  await call("POST", "/api/phone/envelopes", { sealed }, session.token)
}

/**
 * E-095: pauses every session in one project on the computer, signed with Face ID. A stopping power only: they start
 * again from the computer, never from here.
 */
export async function pauseProject(session: Session, device: DeviceInfo, project: string): Promise<void> {
  const envelope = newEnvelope({
    type: "pause_project",
    deviceId: device.phoneId,
    now: Date.now(),
    ttlMs: ttl.kill,
    project,
  })
  const sealed = await signAndSeal(envelope, signWith(device), device.hostPublicKey, COMMAND_AAD)
  await call("POST", "/api/phone/envelopes", { sealed }, session.token)
}

/**
 * G32 (B35's safe variant): starts one of the routines you allowed for the phone on the computer, by its id only,
 * signed with Face ID. The folder and the instructions stay on the computer.
 */
export async function startTemplate(
  session: Session,
  device: DeviceInfo,
  templateId: string,
): Promise<void> {
  const envelope = newEnvelope({
    type: "start",
    deviceId: device.phoneId,
    now: Date.now(),
    ttlMs: ttl.kill,
    templateId,
  })
  const sealed = await signAndSeal(envelope, signWith(device), device.hostPublicKey, COMMAND_AAD)
  await call("POST", "/api/phone/envelopes", { sealed }, session.token)
}

/**
 * D-029b: anchors the audit log on the computer at the record named, signed with Face ID. The computer checks the
 * passkey and that the record has that hash before it keeps the anchor.
 */
export async function signAnchor(session: Session, device: DeviceInfo, head: { seq: number; hash: string }): Promise<void> {
  const envelope = newEnvelope({
    type: "anchor",
    deviceId: device.phoneId,
    now: Date.now(),
    ttlMs: ttl.kill,
    anchor: { seq: head.seq, hash: head.hash },
  })
  const sealed = await signAndSeal(envelope, signWith(device), device.hostPublicKey, COMMAND_AAD)
  await call("POST", "/api/phone/envelopes", { sealed }, session.token)
}

export async function enableNotifications(session: Session): Promise<void> {
  const sub = await subscribePush()
  await call("PUT", "/api/phone/push-subscription", { subscription: sub }, session.token)
}

/**
 * Sends the phone's push registration again on each unlock, without asking (16 Nov). Turning notifications off and on
 * in iOS Settings can leave the Relay pushing to an old registration, which Apple accepts and never shows.
 */
export async function renewNotifications(session: Session): Promise<void> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return
  if (Notification.permission !== "granted") return
  await enableNotifications(session)
}
