import { cnwCsrf } from "./api"

/**
 * Owner, 25 Dec: "I tried to approve a notice on CNW there for the Kestrel session and it said I needed to log in
 * again even though I could see live updates." Through Neighbourhood Watch, allowing a Severe request needs a sign-in
 * in the last five minutes (CNW refuses it with the code "reauth"); being signed in is not enough. CNW's own inbox asks
 * for the password, or a passkey, where the Allow is; this page only showed the refusal. Now the window asks here, and
 * the Allow is sent again once you have said it is you (lib/decide.ts). CNW's own routes do the checking.
 */
export interface ReauthAsk {
  totp: boolean
  passkey: boolean
  resolve: (ok: boolean) => void
}

let listener: ((ask: ReauthAsk) => void) | undefined

/** The dialog that answers the question; there is one, in the app's frame. */
export function onReauth(l: (ask: ReauthAsk) => void): () => void {
  listener = l
  return () => {
    if (listener === l) listener = undefined
  }
}

const passkeysHere = () =>
  typeof PublicKeyCredential !== "undefined" &&
  typeof (PublicKeyCredential as unknown as { parseRequestOptionsFromJSON?: unknown }).parseRequestOptionsFromJSON === "function"

/** Asks you to say it is you again; true once CNW has accepted it, false if you cancel. */
export async function confirmIdentity(): Promise<boolean> {
  const show = listener
  if (!show) return false
  let me: { totp?: unknown; passkeys?: unknown } = {}
  try {
    me = (await (await fetch("/api/me", { headers: { accept: "application/json" } })).json()) as typeof me
  } catch {
    // CNW not reachable: the password box still shows, and its answer says so
  }
  return new Promise((resolve) => show({ totp: me.totp === true, passkey: passkeysHere() && me.passkeys !== false, resolve }))
}

async function post(url: string, body?: unknown): Promise<{ ok: boolean; json: Record<string, unknown> }> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-csrf-token": await cnwCsrf() },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
    const json = (await r.json().catch(() => ({}))) as Record<string, unknown>
    return { ok: r.ok, json }
  } catch {
    return { ok: false, json: { error: "Neighbourhood Watch could not be reached." } }
  }
}

/** Your password (and a code from your app, with a second factor): undefined when accepted, else why not. */
export async function reauthWithPassword(password: string, code?: string): Promise<string | undefined> {
  const r = await post("/api/reauth", { password, ...(code ? { code } : {}) })
  return r.ok ? undefined : String(r.json.error ?? "That did not work.")
}

/** A passkey of yours, where this browser has one: undefined when accepted, else why not. */
export async function reauthWithPasskey(): Promise<string | undefined> {
  const o = await post("/api/passkey/reauth/options")
  if (!o.ok) return String(o.json.error ?? "Passkeys are not available. Enter your password.")
  try {
    const parse = (PublicKeyCredential as unknown as { parseRequestOptionsFromJSON: (o: unknown) => PublicKeyCredentialRequestOptions }).parseRequestOptionsFromJSON
    const cred = (await navigator.credentials.get({ publicKey: parse(o.json.options) })) as (Credential & { toJSON: () => unknown }) | null
    if (!cred) return "No passkey was used. Enter your password instead."
    const v = await post("/api/passkey/reauth/verify", { ticket: o.json.ticket, response: cred.toJSON() })
    return v.ok ? undefined : String(v.json.error ?? "That did not work.")
  } catch {
    return "No passkey was used. Enter your password instead."
  }
}
