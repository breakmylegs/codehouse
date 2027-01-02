// Codehouse Neighbourhood Watch's own pages (O41; the uplift, apps/cnw/DESIGN.md): first start, sign-in (an email and
// a password, passkeys where the address allows), then four places: Board (every computer and what waits on it),
// Inbox (every waiting request across computers), Server (CNW's own settings) and You (your sign-in, notifications).
// Opening a computer is the full Codehouse interface at /app/?computer=<id>. All text is set with textContent, never
// as HTML.
const main = document.getElementById("main")
const signout = document.getElementById("signout")
const tabs = document.getElementById("tabs")
const needs = document.getElementById("needs")
const inboxCount = document.getElementById("inbox-count")
const toastBox = document.getElementById("toast")
let csrf = ""
let me = {}
let board = { board: [], inbox: [] }
let seen = undefined
let poll = 0
// Review, 19 Dec (CNW 10): what the board looked like when last drawn, so a look that changed nothing redraws nothing.
let drawn = ""
let drawnAt = 0
const TITLE = document.title || "Neighbourhood Watch"

/**
 * Owner, 27 Dec: "CNW can be added as an iPhone Home Screen app and have all the benefits that comes with that." Opened
 * from the Home Screen it runs as an app of its own, where a new tab would leave it for the browser, so a computer opens
 * in the app instead. In a browser it still opens in a tab of its own (owner, 25 Nov).
 */
const APP = (typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
const elsewhere = (label) => (APP ? { "aria-label": label } : { target: "_blank", rel: "noopener", "aria-label": `${label}. Opens in a new tab.` })
// The service worker: the number on the app's icon, notifications, and a page that says so when offline. Where the
// browser does not trust this server's certificate it is refused, and CNW works as before.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined)

/**
 * Owner, 27 Dec (R-284): "When CNW is updated the iOS Home Screen app should detect that and offer a button to update."
 * A Home Screen app is seldom reloaded, so it asks the server what its pages are built from when it loads, when it comes
 * back into view and every five minutes. Once that changes, it offers Update, which fetches a newer service worker if
 * there is one, lets it take over, and reloads. Nothing changes until it is pressed.
 */
const UPDATE_CHECK_MS = 5 * 60_000
let loadedBuild
async function serverBuild() {
  try {
    const r = await fetch("/api/version", { cache: "no-store" })
    const j = r.ok ? await r.json() : {}
    return typeof j.build === "string" ? j.build : undefined
  } catch {
    return undefined
  }
}
async function checkForUpdate() {
  const now = await serverBuild()
  if (!now) return
  if (loadedBuild === undefined) loadedBuild = now
  else if (now !== loadedBuild) document.getElementById("update").hidden = false
}
async function updateNow() {
  const button = document.getElementById("update-now")
  button.disabled = true
  button.textContent = "Updating..."
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (reg) {
      await reg.update().catch(() => undefined)
      reg.waiting?.postMessage({ type: "skip-waiting" })
    }
  } finally {
    location.reload()
  }
}
document.getElementById("update-now").addEventListener("click", () => void updateNow())
void checkForUpdate()
setInterval(() => void checkForUpdate(), UPDATE_CHECK_MS)
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void checkForUpdate()
})
addEventListener("focus", () => void checkForUpdate())
/** The number on the app's icon: what waits on you, where the phone or browser shows one. */
function appBadge(n) {
  try {
    if (n > 0 && typeof navigator.setAppBadge === "function") void navigator.setAppBadge(n).catch(() => undefined)
    else if (n === 0 && typeof navigator.clearAppBadge === "function") void navigator.clearAppBadge().catch(() => undefined)
  } catch {
    // not offered here
  }
}

// Persona round, 20 Dec: the DOM's own append writes null as the word "null" (the You page showed it under
// Notifications). This page builds with `cond ? el(...) : null` throughout, as el() allows, so append here leaves out
// null, undefined and false the same way.
{
  const nativeAppend = Element.prototype.append
  Element.prototype.append = function (...kids) {
    return nativeAppend.apply(this, kids.filter((k) => k !== null && k !== undefined && k !== false))
  }
}

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k === "text") e.textContent = v
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v)
    else e.setAttribute(k, v === true ? "" : v)
  }
  for (const k of kids) if (k) e.append(k)
  return e
}

async function call(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(csrf ? { "x-csrf-token": csrf } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const json = await r.json().catch(() => ({}))
  return { ok: r.ok, status: r.status, json }
}

function form(title, fields, submit, onSubmit, note) {
  const err = el("p", { class: "err", role: "alert" })
  const f = el("form", { class: "panel" }, el("h1", { text: title }), note ? el("p", { class: "muted", text: note }) : null)
  const inputs = {}
  for (const [name, label, type, extra] of fields) {
    const i = el("input", { name, type, required: true, ...(extra ?? {}) })
    inputs[name] = i
    f.append(el("label", {}, el("span", { text: label }), i))
  }
  f.append(err, el("button", { class: "btn primary", type: "submit", text: submit }))
  f.addEventListener("submit", async (e) => {
    e.preventDefault()
    err.textContent = ""
    const values = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]))
    const msg = await onSubmit(values)
    if (msg) err.textContent = msg
  })
  return f
}

const canNotify = () => typeof Notification !== "undefined"

/** Dates as people here write them: 18 Nov 2026, 20:38. */
const when = (iso) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" })

/** A browser's own long name, as a person would say it: "Edge on Windows", "Safari on iPhone". */
function deviceName(ua) {
  if (!ua) return "A browser"
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "a Mac" : /Linux/.test(ua) ? "Linux" : ""
  const app = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : ""
  return app && os ? `${app} on ${os}` : app || os || "A browser"
}

/**
 * The danger notice (apps/cnw/DESIGN.md): what a change breaks, before it breaks it. A modal dialog, Cancel the default
 * and first, Escape cancels, the confirm in a risk outline. Resolves to true only when confirmed. With fields, it
 * resolves to their values, or undefined when cancelled.
 */
function ask(title, text, confirmLabel, fields = []) {
  return new Promise((resolve) => {
    const d = el("dialog", { class: "sheet", "aria-labelledby": "ask-h" })
    const inputs = fields.map(([name, label, value]) => [name, el("input", { name, value: value ?? "", "aria-label": label })])
    const cancel = el("button", { class: "btn", type: "button", text: "Cancel" })
    const ok = el("button", { class: `btn ${fields.length ? "primary" : "danger"}`, type: "button", text: confirmLabel })
    const done = (v) => {
      d.close()
      d.remove()
      resolve(v)
    }
    cancel.addEventListener("click", () => done(fields.length ? undefined : false))
    ok.addEventListener("click", () => done(fields.length ? Object.fromEntries(inputs.map(([n, i]) => [n, i.value])) : true))
    d.addEventListener("cancel", (e) => {
      e.preventDefault()
      done(fields.length ? undefined : false)
    })
    d.append(
      el("h2", { id: "ask-h", text: title }),
      text ? el("p", { text }) : null,
      ...inputs.map(([, i], k) => el("label", {}, el("span", { text: fields[k][1] }), i)),
      el("div", { class: "row-actions" }, cancel, ok),
    )
    document.body.append(d)
    d.showModal()
    ;(inputs[0]?.[1] ?? cancel).focus()
  })
}

// A toast for what happened elsewhere: one at a time, announced politely, never the only record.
let toastTimer = 0
function toast(text) {
  toastBox.textContent = text
  toastBox.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toastBox.hidden = true), 6000)
}

// Passkeys through the browser's own WebAuthn JSON support (Edge, Chrome, Safari 18 and later).
const canPasskey = () => typeof PublicKeyCredential !== "undefined" && typeof PublicKeyCredential.parseRequestOptionsFromJSON === "function"

async function passkeySignIn() {
  const o = await call("POST", "/api/passkey/login/options")
  if (!o.ok) return o.json.error ?? "Passkeys are not available."
  try {
    const cred = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(o.json.options) })
    const v = await call("POST", "/api/passkey/login/verify", { ticket: o.json.ticket, response: cred.toJSON() })
    if (!v.ok) return v.json.error ?? "That did not work."
    render()
  } catch {
    return "No passkey was used."
  }
}

async function passkeyAdd(say, box, done) {
  const o = await call("POST", "/api/passkey/register/options")
  // Review, 19 Dec (CNW 6): adding a passkey wants a recent sign-in, as a Severe allow does.
  if (o.status === 428 && box) return void reauth(box, say, () => void passkeyAdd(say, box, done), "Enter your password to add a passkey.", "Confirm")
  if (!o.ok) return void (say.textContent = o.json.error ?? "Not available.")
  try {
    const cred = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(o.json.options) })
    const v = await call("POST", "/api/passkey/register/verify", { ticket: o.json.ticket, response: cred.toJSON() })
    say.textContent = v.ok ? "Passkey added. Next time, sign in with it." : v.json.error ?? "It was not added."
    if (v.ok) done?.()
  } catch {
    say.textContent = "No passkey was made."
  }
}

// Why passkeys are not offered here (CNW at an IP address), or "" when they are.
let passkeysOff = ""

const signedOutShell = () => {
  // The roadhouse picture, faintly, behind the pages before sign-in only (apps/cnw/DESIGN.md).
  document.body.classList.add("out")
  tabs.hidden = true
  needs.hidden = true
  signout.hidden = true
  main.className = "signin"
  clearInterval(poll)
}

/** O52: what a single sign-on sent back in the address: an error, the code step, or a link made. Read once. */
const ssoBack = (() => {
  const q = new URLSearchParams(location.search)
  const back = { error: q.get("sso_error") ?? "", totp: q.get("sso_totp") ?? "", linked: q.get("sso") === "linked" }
  if (back.error || back.totp || back.linked) history.replaceState(null, "", location.pathname + location.hash)
  return back
})()

/** O52: a link that starts a single sign-on (a top-level navigation, so the provider's page opens in this tab). */
const ssoLinks = (link) =>
  Object.entries(me.sso ?? {}).map(([kind, label]) =>
    el("a", { class: link ? "btn" : "btn primary", href: `/api/sso/${kind}/start${link ? "?link=1" : ""}`, text: link ? `Link ${label}` : `Sign in with ${label}` }),
  )

async function render() {
  me = (await call("GET", "/api/me")).json
  passkeysOff = me.passkeys === false ? (me.passkeyNote ?? "Passkeys are not available here.") : ""
  main.replaceChildren()
  if (me.access === "user") {
    csrf = me.csrf
    sessionStorage.setItem("cnw.csrf", me.csrf)
  }
  if (me.setup) {
    signedOutShell()
    return main.append(
      form(
        "Set up Neighbourhood Watch",
        [
          ["code", "Setup code (printed once in the server's log)", "text", { autocomplete: "off" }],
          ["email", "Your email (you sign in with it)", "email", { autocomplete: "username", inputmode: "email" }],
          ["password", "A password of 12 characters or more", "password", { autocomplete: "new-password", minlength: "12" }],
        ],
        "Set up",
        async (v) => {
          const r = await call("POST", "/api/setup", v)
          if (!r.ok) return r.json.error ?? "That did not work."
          render()
        },
        "The first account needs the code from `docker compose logs cnw`, so nobody who finds this page first can claim it.",
      ),
    )
  }
  const reset = /^#reset=([A-Za-z0-9_-]{10,100})$/.exec(location.hash)
  if (reset && me.access !== "user") {
    signedOutShell()
    return main.append(
      form(
        "Set a new password",
        [["password", "A new password of 12 characters or more", "password", { autocomplete: "new-password", minlength: "12" }]],
        "Set it",
        async (v) => {
          const r = await call("POST", "/api/password/reset", { token: reset[1], password: v.password })
          if (!r.ok) return r.json.error ?? "That did not work."
          history.replaceState(null, "", "#board")
          render()
        },
        "Every device signed in with your old password is signed out. A second factor, if you have one, is still asked for.",
      ),
    )
  }
  const invite = /^#invite=([A-Za-z0-9_-]{10,100})$/.exec(location.hash)
  if (invite && me.access !== "user") {
    signedOutShell()
    return main.append(
      form(
        "Join Neighbourhood Watch",
        [["password", "Choose a password of 12 characters or more", "password", { autocomplete: "new-password", minlength: "12" }]],
        "Join",
        async (v) => {
          const r = await call("POST", "/api/invite/accept", { token: invite[1], password: v.password })
          if (!r.ok) return r.json.error ?? "That did not work."
          history.replaceState(null, "", "#board")
          render()
        },
        "You were invited to Codehouse Neighbourhood Watch. You sign in with the email the invite was sent for.",
      ),
    )
  }
  if (me.access === "none") {
    signedOutShell()
    // O52: after a single sign-on, the account's second factor, as after a password.
    if (ssoBack.totp) {
      const ticket = ssoBack.totp
      ssoBack.totp = ""
      return void codeStep(ticket)
    }
    if (me.sso || ssoBack.error) {
      const err = el("p", { class: "err", role: "alert", text: ssoBack.error ? `Single sign-on did not sign you in: ${ssoBack.error}` : "" })
      ssoBack.error = ""
      main.append(
        el(
          "section",
          { class: "panel" },
          el("h2", { text: "Sign in with single sign-on" }),
          me.sso ? el("p", { class: "muted", text: "Your organisation's sign-in. Your Neighbourhood Watch password and passkeys still work too." }) : null,
          ...ssoLinks(false),
          err,
        ),
      )
    }
    if (canPasskey() && !passkeysOff) {
      const err = el("p", { class: "err", role: "alert" })
      main.append(
        el(
          "section",
          { class: "panel" },
          el("h2", { text: "Sign in with a passkey" }),
          el("button", { class: "btn primary", text: "Use a passkey", onclick: async () => (err.textContent = (await passkeySignIn()) ?? "") }),
          err,
        ),
      )
    }
    return main.append(
      form(
        "Sign in",
        [
          // Text, not email: an account from before email sign-in still signs in once with its name.
          ["login", "Email", "text", { autocomplete: "username webauthn", inputmode: "email", autocapitalize: "none", spellcheck: "false" }],
          ["password", "Password", "password", { autocomplete: "current-password" }],
        ],
        "Sign in",
        async (v) => {
          const r = await call("POST", "/api/login", v)
          if (!r.ok) return r.json.error ?? "That did not work."
          if (r.json.totp) return void codeStep(r.json.ticket)
          render()
        },
        "Signed in with a name before? Use your name once: CNW then asks for your email, and keeps your password.",
      ),
      forgotPanel(),
    )
  }
  // Uplift phase 2: an account from before email sign-in adds its email, once, before anything else.
  if (me.needsEmail) {
    signedOutShell()
    signout.hidden = false
    return main.append(
      form(
        "Add your email",
        [["email", "Your email", "email", { autocomplete: "email", inputmode: "email" }]],
        "Save and carry on",
        async (v) => {
          const r = await call("POST", "/api/account/email", v)
          if (!r.ok) return r.json.error ?? "That did not work."
          render()
        },
        `From now on you sign in with your email instead of the name ${me.user}. Your password and passkeys stay as they are.`,
      ),
    )
  }
  // Signed in, or on an allowed network: the four places.
  document.body.classList.remove("out")
  tabs.hidden = false
  needs.hidden = false
  signout.hidden = me.access !== "user"
  main.className = "signed-in"
  // Owner, 2 Jan 2027: back on the phone, the board was empty for 10 to 20 seconds while it was read. The last board
  // seen on this device (an hour at most) is drawn at once, and the fresh one replaces it.
  const kept = lastBoard()
  if (kept) {
    board = kept
    show()
  }
  await refresh(!!kept)
  clearInterval(poll)
  if (!resumeHooked) {
    resumeHooked = true
    // Back in front (shown again, or restored from the back-forward cache): look now, not at the next tick.
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void refresh(true))
    window.addEventListener("pageshow", (e) => e.persisted && void refresh(true))
  }
  // What waits, looked at again every 10 seconds while the page is open (Web Push for a closed tab follows later).
  poll = setInterval(() => {
    if (document.visibilityState === "visible" || (canNotify() && Notification.permission === "granted")) void refresh(true)
  }, 10_000)
  show()
}

let resumeHooked = false
const BOARD_KEY = "cnw.board"
const BOARD_MS = 60 * 60_000

/** The last board this device read, if it is under an hour old; nothing if unreadable. */
function lastBoard() {
  try {
    const v = JSON.parse(localStorage.getItem(BOARD_KEY) || "null")
    return v && typeof v.at === "number" && Date.now() - v.at < BOARD_MS && v.board && Array.isArray(v.board.inbox) ? v.board : undefined
  } catch {
    return undefined
  }
}

function keepBoard(b) {
  try {
    localStorage.setItem(BOARD_KEY, JSON.stringify({ at: Date.now(), board: b }))
  } catch {
    // storage full or refused: the next open waits for the board, as before
  }
}

/** Reads the board, updates the Needs you count, and tells you about anything newly waiting. */
async function refresh(tell) {
  const r = await call("GET", "/api/board")
  if (!r.ok) return
  board = r.json
  keepBoard(board)
  const n = board.inbox.length
  needs.textContent = n ? `${n} ${n === 1 ? "needs" : "need"} you` : "Nothing waits"
  needs.classList.toggle("on", n > 0)
  inboxCount.hidden = !n
  inboxCount.textContent = String(n)
  // Review, 19 Dec (CNW 14): the count in the tab's title too, so a tab in the background says when something waits.
  document.title = n ? `(${n}) ${TITLE}` : TITLE
  appBadge(n)
  const ids = new Set(board.inbox.map((w) => `${w.computer}/${w.requestId}`))
  const fresh = seen ? board.inbox.filter((w) => !seen.has(`${w.computer}/${w.requestId}`)) : []
  seen = ids
  if (tell && fresh.length) {
    const w = fresh[0]
    const text = fresh.length === 1 ? `${w.computerLabel}: ${w.tool} in ${w.project} waits for you.` : `${fresh.length} new requests wait for you.`
    toast(text)
    if (canNotify() && Notification.permission === "granted" && document.visibilityState !== "visible")
      new Notification("Neighbourhood Watch", { body: text, tag: "cnw-waiting" })
  }
  // The board and the inbox follow; the Server and You pages are left alone while you type in them.
  const tab = current()
  // The fleet view follows too, unless you are typing in its search box.
  if (tell && (tab === "board" || tab === "inbox" || (tab === "fleet" && document.activeElement?.id !== "fleet-search"))) redraw()
}

/**
 * Review, 19 Dec (CNW 10): the board, inbox or fleet drawn again after a look, only when what it shows changed, and
 * never while you are typing in it (a message for an answer, your password for a Severe allow): it waits for the next
 * look. The scroll position stays, and times are brought up to date once a minute.
 */
function redraw() {
  const now = JSON.stringify(board)
  // Once a minute regardless, so "waiting 3 min" and the like keep up.
  if (now === drawn && Date.now() - drawnAt < 60_000) return
  const a = document.activeElement
  const typing = a && main.contains(a) && (a.tagName === "TEXTAREA" || a.tagName === "SELECT" || (a.tagName === "INPUT" && a.type !== "checkbox" && a.type !== "radio"))
  if (typing || main.querySelector('input[type="password"]')) return
  const y = window.scrollY
  show()
  window.scrollTo(0, y)
}

const current = () => (location.hash || "#board").slice(1)

/** Owner, 9 Dec (ADR 0087): on a phone the tab bar shows Board, Inbox and Sessions; these four are under More. */
const MORE_TABS = [
  ["usage", "Usage"],
  ["activity", "Activity"],
  ["server", "Server"],
  ["transfer", "Transfer"],
  ["you", "You"],
]

/**
 * Persona round, 21 Dec (an approver on her phone): Server and Transfer only said "not for your role" to an approver
 * or a viewer, so their menus leave them out. Server stays for an admin; on an allowed network, not signed in, both
 * stay and say to sign in. The server refuses their actions whatever the menu shows.
 */
const notForMe = (t) => me.access === "user" && ((t === "server" && me.role !== "owner" && me.role !== "admin") || (t === "transfer" && me.role !== "owner"))

function show() {
  drawn = JSON.stringify(board)
  drawnAt = Date.now()
  const tab = current()
  const underMore = MORE_TABS.some(([t]) => t === tab)
  for (const a of tabs.querySelectorAll("a")) {
    a.hidden = notForMe(a.dataset.tab)
    if (a.dataset.tab === tab || (underMore && a.dataset.tab === "more")) a.setAttribute("aria-current", "page")
    else a.removeAttribute("aria-current")
  }
  main.replaceChildren()
  if (tab === "more") return moreView()
  if (tab === "inbox") return inboxView()
  if (tab === "fleet") return fleetView()
  if (tab === "usage") return void usageView()
  if (tab === "activity") return void activityView()
  if (tab === "server") return void serverView()
  if (tab === "transfer") return void transferView()
  if (tab === "you") return void youView()
  return boardView()
}
addEventListener("hashchange", () => (tabs.hidden ? undefined : show()))

const band = (risk) => (risk >= 85 ? "Severe" : risk >= 70 ? "High" : risk >= 40 ? "Moderate" : "Low")
const riskBadge = (risk) => el("span", { class: `risk ${band(risk).toLowerCase()}`, text: `${band(risk)} ${risk}` })
const waited = (iso) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000))
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`
}
const ago = (ms) => (ms ? `last seen ${waited(new Date(ms).toISOString())} ago` : "never connected")
// O64: which pairing an entry is, so two of the same name can be told apart: when it was paired, when it was last seen.
const whenText = (ms) => new Date(ms).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
const pairingText = (c) =>
  [c.pairedAt ? `Paired ${whenText(Date.parse(c.pairedAt))}` : "", c.online ? "" : c.lastSeen ? `Last seen ${whenText(c.lastSeen)}` : "Never connected"].filter(Boolean).join(", ")
const pairingBadges = (c) => [
  c.newer ? el("span", { class: "warn", text: " Newer pairing exists" }) : null,
  c.staleSince ? el("span", { class: "muted", text: " (never connected; a newer pairing has, so it is removed by itself unless that is switched off on Server)" }) : null,
]
/** O64: removing a pairing, for an owner or an admin, signed in; the confirm says which pairing it is. */
const removeButton = (c) =>
  me.role === "owner" || me.role === "admin"
    ? el("button", {
        class: "btn danger",
        text: "Remove",
        "aria-label": `Remove the pairing ${c.label}, ${pairingText(c)}`,
        onclick: async (e) => {
          e.preventDefault()
          e.stopPropagation()
          const which = pairingText(c) || "this pairing"
          if (!(await ask(`Remove ${c.label}?`, `This pairing: ${which}. It is disconnected at once and its old key stops working everywhere; it must be paired again to come back. Another pairing of the same computer is not touched.`, "Remove it"))) return
          const d = await call("DELETE", `/api/computers/${encodeURIComponent(c.id)}`)
          if (!d.ok) return toast(d.json.error ?? "Not removed.")
          await refresh(false)
          show()
        },
      })
    : null
// ADR 0020: a computer that refused CNW's certificate says so, signed, and the board says that rather than "never connected".
const refusedText = (r) => `certificate refused by this computer ${waited(new Date(r.at).toISOString())} ago: trust it again in its Codehouse, or pair again`

function boardView() {
  main.append(el("h1", { text: "Board" }))
  // Review, 19 Dec (CNW 14): Stop everything, for an owner or an admin signed in, when a computer is connected.
  if ((me.role === "owner" || me.role === "admin") && me.access === "user" && board.board.some((c) => c.online)) {
    const say = el("p", { class: "muted", role: "status" })
    const box = el("div", {})
    const stop = async () => {
      const r = await call("POST", "/api/stop-everything")
      if (r.status === 428) return void reauth(box, say, () => void stop(), "Enter your password to stop every computer.", "Confirm and stop")
      if (!r.ok) return void (say.textContent = r.json.error ?? "Nothing was stopped.")
      say.textContent = `Kill switch on for ${r.json.stopped.length} computer(s).${r.json.offline.length ? ` Not connected, so not stopped: ${r.json.offline.join(", ")}.` : ""} Re-arm each from its own page.`
    }
    main.append(
      el(
        "div",
        { class: "row-actions" },
        el("button", {
          class: "btn danger",
          text: "Stop everything",
          onclick: async () => {
            if (!(await ask("Stop every computer?", "The kill switch goes on at every connected computer you see: their sessions stop, and nothing runs until each is re-armed.", "Stop everything"))) return
            void stop()
          },
        }),
        box,
        say,
      ),
    )
  }
  // Grouped by each computer's first tag (given on You), untagged first; within a group, the board's own order.
  const groups = new Map()
  const listFor = (c) => {
    const g = c.tags?.[0] ?? ""
    if (!groups.has(g)) groups.set(g, el("div", { class: "list", role: "list", ...(g ? { "aria-label": g } : {}) }))
    return groups.get(g)
  }
  const list = listFor({})
  // Persona round, 20 Dec: a viewer or an approver cannot pair, and has no Pair below; theirs says who can.
  const pairs = me.role === "owner" || me.role === "admin" || me.access === "allowlisted"
  if (!board.board.length)
    list.append(
      el("p", {
        class: "item muted",
        text: pairs
          ? "No computer is paired yet. Pair one below, then enter the code in that computer's Codehouse, Settings, Neighbourhood Watch."
          : "No computer is shared with you yet. An owner or an admin pairs computers and chooses who sees them.",
      }),
    )
  for (const c of board.board) {
    const lit = c.waiting.length > 0
    const oldest = lit ? c.waiting.reduce((a, b) => (Date.parse(a.since) < Date.parse(b.since) ? a : b)) : undefined
    const parts = [
      c.online ? (c.sessions ? `${c.sessions.working} working, ${c.sessions.waiting} waiting` : (c.note ?? "")) : c.refused ? refusedText(c.refused) : ago(c.lastSeen),
      c.version ? `Codehouse ${c.version}` : "",
      c.kill ? "kill switch on" : "",
      c.safeMode ? "safe mode" : "",
    ].filter(Boolean)
    listFor(c).append(
      el(
        "div",
        { role: "listitem" },
        el(
        "a",
        {
          class: `item${lit ? " lit" : ""}`,
          href: `/app/?computer=${encodeURIComponent(c.id)}`,
          // Owner, 25 Nov: each computer opens in a tab of its own, so the board stays open beside it; in the app,
          // in the app (owner, 27 Dec).
          ...elsewhere(`${c.label}: ${c.online ? "online" : "offline"}${lit ? `, ${c.waiting.length} waiting on you` : ""}`),
        },
        el("span", { class: "time", text: lit ? waited(oldest.since) : "-" }),
        el(
          "span",
          {},
          el("span", { class: "name", text: c.label }),
          el("br"),
          el("span", { class: `state${c.online ? " on" : ""}`, text: c.online ? "Online" : "Offline" }),
          el("span", { class: "meta", text: parts.length ? `, ${parts.join(", ")}` : "" }),
          c.needsUpdate ? el("span", { class: "warn", text: ` ${c.needsUpdate === "cnw" ? "CNW needs updating" : "Codehouse needs updating"}` }) : null,
          // E-026: how the computer is doing, and a warning when it is struggling (worked out by CNW from its numbers).
          c.online && c.machine?.line ? el("br") : null,
          c.online && c.machine?.line ? el("span", { class: "meta", text: c.machine.line }) : null,
          c.online && c.machine?.warnings?.length ? el("span", { class: "warn", text: ` Struggling: ${c.machine.warnings.join(", ")}` }) : null,
          el("br"),
          el("span", { class: "meta", text: pairingText(c) }),
          ...pairingBadges(c),
        ),
        el("span", { class: "meta", text: lit ? `${c.waiting.length} waiting` : "Open" }),
        ),
        // O56, 3: an out-of-date computer can be told to update, by an owner or an admin, through its own updater.
        c.online && c.needsUpdate === "codehouse" && (me.role === "owner" || me.role === "admin") ? updateActions(c) : null,
        // O64: a dead pairing can be removed from the board too.
        removeButton(c),
      ),
    )
  }
  for (const [g, l] of [...groups].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)))) {
    if (!l.children.length) continue
    if (g) main.append(el("h2", { text: g }))
    main.append(l)
  }
  // Review, 19 Dec (CNW 14): only an owner or an admin pairs (roles.ts, "pair"); a viewer or approver was offered a
  // button that could only fail.
  if (pairs) main.append(pairPanel())
}

// O56, the fleet view (owner, 25 Nov): every session on every paired computer, from what each computer already sends for
// the board (never a transcript). Filters by computer, project and state, a search box, and each row opens that session
// on its computer in a new tab.
const FLEET_WORDS = { waiting: "Needs you", stalled: "Stalled", error: "Stopped", working: "Working", starting: "Starting", idle: "Ready", ended: "Ended" }
const fleetFilter = (() => {
  try {
    return { computer: "", project: "", state: "", q: "", ...JSON.parse(sessionStorage.getItem("cnw.fleet") ?? "{}") }
  } catch {
    return { computer: "", project: "", state: "", q: "" }
  }
})()
const keepFilter = () => sessionStorage.setItem("cnw.fleet", JSON.stringify(fleetFilter))

/** O56, feature 5: what happened across the computers you see, by day: metadata only, for 30 days (ADR 0031). */
const ACTIVITY_WORDS = {
  waiting: "a request waited on you",
  finished: "a session finished",
  pr: "a pull request was opened",
  error: "a session stopped with an error",
  stalled: "a session stalled",
  offline: "went offline",
  outdated: "fell out of date",
}
/** More, on a phone: the places that are not on the tab bar, one wide row each. */
function moreView() {
  main.append(
    el("h1", { text: "More" }),
    el(
      "ul",
      { class: "more-list", "aria-label": "More places" },
      ...MORE_TABS.filter(([t]) => !notForMe(t)).map(([t, label]) => el("li", {}, el("a", { href: "#" + t, class: "more-row", text: label }))),
    ),
    installPanel(),
  )
}

/**
 * Owner, 27 Dec: on an iPhone or iPad in the browser, how to make CNW an app on the Home Screen, and what that gives.
 * Not shown once it runs as one, nor on other devices (their browsers offer Install themselves).
 */
function installPanel() {
  if (APP || !IOS) return null
  return el(
    "section",
    { class: "panel" },
    el("h2", { text: "Add to your Home Screen" }),
    el("p", { class: "muted", text: "As an app, Neighbourhood Watch opens full screen from its own icon, shows how many requests wait on you on that icon, and can notify you on a locked phone, with Approve and Deny on the notification." }),
    el(
      "ol",
      {},
      el("li", { text: "In Safari, tap Share (the square with an arrow)." }),
      el("li", { text: "Tap Add to Home Screen, then Add." }),
      el("li", { text: "Open CNW from its new icon and sign in there once: the app keeps its own sign-in, apart from Safari's." }),
      el("li", { text: "In the app, go to You and choose Notify this device." }),
    ),
  )
}

async function activityView() {
  main.append(el("h1", { text: "Activity" }))
  const days = Number(sessionStorage.getItem("cnw-activity-days")) || 7
  const kind = sessionStorage.getItem("cnw-activity-kind") ?? ""
  const range = el("div", { class: "filters", role: "group", "aria-label": "Range" })
  for (const [d, label] of [
    [1, "Today"],
    [7, "7 days"],
    [30, "30 days"],
  ])
    range.append(el("button", { class: "btn", "aria-pressed": d === days ? "true" : "false", text: label, onclick: () => (sessionStorage.setItem("cnw-activity-days", String(d)), show()) }))
  const pick = el("select", { "aria-label": "What happened", onchange: () => (sessionStorage.setItem("cnw-activity-kind", pick.value), show()) })
  pick.append(el("option", { value: "", text: "Everything" }))
  for (const [k, t] of Object.entries(ACTIVITY_WORDS)) pick.append(el("option", { value: k, text: t.replace(/^a /, "").replace(/^./, (c) => c.toUpperCase()) }))
  pick.value = kind
  range.append(pick)
  main.append(range)
  const r = await call("GET", `/api/activity?days=${days}`)
  if (current() !== "activity") return
  if (!r.ok) return void main.append(el("p", { class: "panel muted", text: r.json.error ?? "Activity could not be read." }))
  if (!r.json.on) main.append(el("p", { class: "panel muted", text: "The activity feed is switched off, so nothing is kept." }))
  const shown = r.json.entries.filter((e) => !kind || e.kind === kind)
  let day = ""
  let list
  for (const e of shown) {
    const d = e.at.slice(0, 10)
    if (d !== day) {
      day = d
      list = el("div", { class: "list", role: "list", "aria-label": `Activity on ${d}` })
      main.append(el("h2", { text: d }), list)
    }
    const what = e.kind === "offline" || e.kind === "outdated" ? `${e.computerLabel} ${ACTIVITY_WORDS[e.kind]}` : `${e.computerLabel}: ${ACTIVITY_WORDS[e.kind]}${e.project ? `, ${e.project}` : ""}`
    list.append(
      el(
        "div",
        { class: "usage-row", role: "listitem" },
        el("span", { class: "usage-figs", text: e.at.slice(11, 16) }),
        e.session && e.kind !== "waiting"
          ? el("a", { class: "usage-name", href: `/app/?computer=${encodeURIComponent(e.computer)}&session=${encodeURIComponent(e.session)}`, ...(APP ? {} : { target: "_blank", rel: "noopener" }), text: what })
          : el("span", { class: "usage-name", text: what }),
      ),
    )
  }
  if (!shown.length && r.json.on) main.append(el("p", { class: "panel muted", text: "Nothing in this range." }))
  if (me.role === "owner" || me.role === "admin") main.append(await activitySettings(r.json))
}

/** Owner or admin: keep the feed or not, and the daily digest (counts only) to one channel. */
async function activitySettings(a) {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Keeping it" }))
  const say = el("p", { class: "muted", role: "status" })
  const put = async (body, done) => {
    const r = await call("PUT", "/api/activity/settings", body)
    say.textContent = r.ok ? done : (r.json.error ?? "Not saved.")
    if (r.ok) show()
  }
  panel.append(
    el("p", { class: "muted", text: "Only when, which computer and session, what kind and which project are kept, for 30 days; never a command or what was said." }),
    a.on
      ? el("button", { class: "btn", text: "Switch it off and forget what is kept", onclick: async () => (await ask("Switch the activity feed off?", "What is kept is forgotten now, and nothing more is kept until it is switched on.", "Switch it off")) && put({ on: false }, "Switched off.") })
      : el("button", { class: "btn", text: "Switch it on", onclick: () => put({ on: true }, "Switched on.") }),
  )
  const ch = await call("GET", "/api/channels")
  const channels = ch.ok ? ch.json.channels : []
  const channel = el("select", { "aria-label": "Digest channel" })
  channel.append(el("option", { value: "", text: "No digest" }))
  for (const c of channels) channel.append(el("option", { value: c.id, text: `${c.kind}${c.config.url ? ` (${new URL(c.config.url).hostname})` : c.config.to ? ` (${c.config.to})` : ""}` }))
  channel.value = a.digest?.channel ?? ""
  const hour = el("select", { "aria-label": "Digest hour (UTC)" })
  for (let h = 0; h < 24; h++) hour.append(el("option", { value: String(h), text: `${String(h).padStart(2, "0")}:00 UTC` }))
  hour.value = String(a.digest?.hour ?? 7)
  panel.append(
    el("h2", { text: "Daily digest" }),
    el("p", { class: "muted", text: "Yesterday's counts (what waited, finished, stopped, stalled, and pull requests), to one channel each morning. Counts only, never a name." }),
    el(
      "div",
      { class: "filters" },
      channel,
      hour,
      el("button", { class: "btn primary", text: "Save", onclick: () => put({ digest: channel.value ? { channel: channel.value, hour: Number(hour.value) } : null }, "Saved.") }),
    ),
    say,
  )
  return panel
}

/** O56, feature 4: tokens and cost across the computers you see, by computer, project and model (ADR 0026). */
const USAGE_RANGES = [
  [1, "Today"],
  [7, "7 days"],
  [30, "30 days"],
]
const money = (usd) => "$" + `${usd >= 100 ? Math.round(usd).toLocaleString("en-GB") : usd.toFixed(2)}`
const tokenWords = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} billion` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e3 ? `${Math.round(n / 1e3)} thousand` : String(Math.round(n)))
async function usageView() {
  main.append(el("h1", { text: "Usage" }))
  const days = Number(sessionStorage.getItem("cnw-usage-days")) || 7
  const bar = el("div", { class: "filters", role: "group", "aria-label": "Range" })
  for (const [d, label] of USAGE_RANGES)
    bar.append(
      el("button", {
        class: "btn",
        "aria-pressed": d === days ? "true" : "false",
        text: label,
        onclick: () => (sessionStorage.setItem("cnw-usage-days", String(d)), show()),
      }),
    )
  main.append(bar)
  const r = await call("GET", `/api/usage?days=${days}`)
  if (current() !== "usage") return
  if (!r.ok) return void main.append(el("p", { class: "panel muted", text: r.json.error ?? "Usage could not be read." }))
  const u = r.json
  main.append(
    el("p", { class: "usage-total", text: `${money(u.total.costUsd)} at API prices, ${tokenWords(u.total.tokens)} tokens, ${u.from === u.to ? "today" : `${u.from} to ${u.to}`}` }),
  )
  if (u.missing.length) main.append(el("p", { class: "muted", text: `Not counted, as they could not be asked: ${u.missing.map((m) => m.label).join(", ")}.` }))
  if (u.unsplit.tokens || u.unsplit.costUsd)
    main.append(el("p", { class: "muted", text: `${money(u.unsplit.costUsd)} of it is from days kept before usage was split by project and model, so it is in no project or model below.` }))
  // How close each computer's account is to its plan limits; 80% and over stands out.
  if (u.plans?.length) {
    const list = el("div", { class: "list", role: "list", "aria-label": "Plan limits" })
    for (const p of u.plans)
      list.append(
        el(
          "div",
          { class: "usage-row", role: "listitem" },
          el("span", { class: "usage-name", text: p.plan ? `${p.label} (${p.plan})` : p.label }),
          el(
            "span",
            { class: "usage-figs" },
            ...[...p.limits.map((l) => [l.label, l.percent]), ...(p.extraPercent !== undefined ? [["Extra usage", p.extraPercent]] : [])].map(([name, pc], i) =>
              el("span", { class: pc >= 80 ? "usage-near" : "", text: `${i ? ", " : ""}${name} ${pc}%` }),
            ),
          ),
        ),
      )
    main.append(el("section", { class: "panel" }, el("h2", { text: "Plan limits" }), list))
  }
  for (const [title, lines] of [
    ["By computer", u.byComputer],
    ["By project", u.byProject],
    ["By model", u.byModel],
  ]) {
    const list = el("div", { class: "list", role: "list", "aria-label": title })
    for (const l of lines)
      list.append(el("div", { class: "usage-row", role: "listitem" }, el("span", { class: "usage-name", text: l.label }), el("span", { class: "usage-figs", text: `${money(l.costUsd)}, ${tokenWords(l.tokens)} tokens` })))
    if (!lines.length) list.append(el("p", { class: "muted", text: "Nothing in this range." }))
    main.append(el("section", { class: "panel" }, el("h2", { text: title }), list))
  }
  main.append(await budgetsPanel(u))
}

/** O56, 4: budgets that alert ("Budget reached"), never stopping anything. Anyone sees them; an owner or admin sets them. */
const PERIOD_WORDS = { 1: "today", 7: "7 days", 30: "30 days" }
async function budgetsPanel(u) {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Budgets" }))
  const r = await call("GET", "/api/budgets")
  const say = el("p", { class: "muted", role: "status" })
  const can = me.role === "owner" || me.role === "admin"
  panel.append(el("p", { class: "muted", text: "A budget tells the channels and devices that chose Budget reached, once a period. It never stops any work." }))
  const list = el("div", { class: "list", role: "list", "aria-label": "Budgets" })
  for (const b of r.json.budgets ?? [])
    list.append(
      el(
        "div",
        { class: "usage-row", role: "listitem" },
        el("span", { class: "usage-name", text: `${money(b.usd)} for ${b.for}, ${PERIOD_WORDS[b.period]}` }),
        can
          ? el("button", {
              class: "btn",
              text: "Remove",
              "aria-label": `Remove the budget of ${money(b.usd)} for ${b.for}`,
              onclick: async () => {
                const d = await call("DELETE", `/api/budgets/${encodeURIComponent(b.id)}`)
                if (!d.ok) return void (say.textContent = d.json.error ?? "Not removed.")
                show()
              },
            })
          : null,
      ),
    )
  if (!(r.json.budgets ?? []).length) list.append(el("p", { class: "muted", text: "No budgets." }))
  panel.append(list)
  if (can) {
    const scope = el("select", { "aria-label": "Budget for" })
    scope.append(el("option", { value: "all", text: "Every computer" }))
    for (const c of u.byComputer) scope.append(el("option", { value: `computer:${c.key}`, text: c.label }))
    for (const p of u.byProject) scope.append(el("option", { value: `project:${p.key}`, text: `Project ${p.label}` }))
    const period = el("select", { "aria-label": "Over" })
    for (const [v, t] of Object.entries(PERIOD_WORDS)) period.append(el("option", { value: v, text: t }))
    period.value = "30"
    const usd = el("input", { type: "number", min: "1", step: "1", inputmode: "decimal", "aria-label": "Amount in dollars", placeholder: "100" })
    panel.append(
      el(
        "div",
        { class: "filters" },
        scope,
        period,
        usd,
        el("button", {
          class: "btn primary",
          text: "Add budget",
          onclick: async () => {
            const d = await call("POST", "/api/budgets", { scope: scope.value, period: Number(period.value), usd: Number(usd.value) })
            if (!d.ok) return void (say.textContent = d.json.error ?? "Not added.")
            show()
          },
        }),
      ),
    )
  }
  panel.append(say)
  return panel
}

function fleetView() {
  main.append(el("h1", { text: "Sessions" }))
  const all = board.fleet ?? []
  const pick = (key, label, values, word = (v) => v) => {
    const s = el("select", { "aria-label": label, onchange: () => ((fleetFilter[key] = s.value), keepFilter(), show()) })
    s.append(el("option", { value: "", text: `Every ${label.toLowerCase()}` }))
    for (const v of values) s.append(el("option", { value: v, text: word(v) }))
    s.value = values.includes(fleetFilter[key]) ? fleetFilter[key] : ""
    return s
  }
  const computers = [...new Map(all.map((s) => [s.computer, s.computerLabel])).entries()]
  const computerSel = pick("computer", "Computer", computers.map(([id]) => id), (id) => computers.find(([c]) => c === id)?.[1] ?? id)
  const projectSel = pick("project", "Project", [...new Set(all.map((s) => s.project).filter(Boolean))].sort())
  const stateSel = pick("state", "State", Object.keys(FLEET_WORDS).filter((k) => all.some((s) => s.state === k)), (k) => FLEET_WORDS[k])
  const search = el("input", { id: "fleet-search", type: "search", placeholder: "Search sessions", "aria-label": "Search sessions", value: fleetFilter.q })
  search.addEventListener("input", () => {
    fleetFilter.q = search.value
    keepFilter()
    draw()
  })
  main.append(el("div", { class: "filters" }, computerSel, projectSel, stateSel, search))
  const list = el("div", { class: "list", role: "list", "aria-label": "Sessions" })
  main.append(list)
  const draw = () => {
    const q = fleetFilter.q.trim().toLowerCase()
    const shown = all.filter(
      (s) =>
        (!fleetFilter.computer || s.computer === fleetFilter.computer) &&
        (!fleetFilter.project || s.project === fleetFilter.project) &&
        (!fleetFilter.state || s.state === fleetFilter.state) &&
        (!q || [s.title, s.project, s.computerLabel, s.branch ?? "", s.model ?? ""].some((v) => v.toLowerCase().includes(q))),
    )
    list.replaceChildren()
    if (!all.length) list.append(el("p", { class: "item muted", text: "No sessions on any computer that is online." }))
    else if (!shown.length) list.append(el("p", { class: "item muted", text: "No session matches." }))
    for (const s of shown) list.append(fleetRow(s))
  }
  draw()
}

function fleetRow(s) {
  const lit = s.state === "waiting" || s.state === "stalled" || s.state === "error"
  const meta = [
    s.computerLabel,
    s.title !== s.project ? s.project : "",
    s.branch ? `branch ${s.branch}` : "",
    s.model ?? "",
    s.contextPct !== undefined ? `context ${s.contextPct}% full` : "",
    s.activeAt ? `${waited(s.activeAt)} ago` : "",
  ].filter(Boolean)
  return el(
    "div",
    { role: "listitem", class: `item fleet-row${lit ? " lit" : ""}`, "data-state": s.state },
    el(
      "a",
      {
        class: "fleet-open",
        href: `/app/?computer=${encodeURIComponent(s.computer)}&session=${encodeURIComponent(s.sessionId)}`,
        ...elsewhere(`${s.title} on ${s.computerLabel}: ${FLEET_WORDS[s.state]}${s.waiting ? `, ${s.waiting} waiting on you` : ""}`),
      },
      el("span", { class: `fleet-state ${s.state}`, text: FLEET_WORDS[s.state] }),
      el("span", {}, el("span", { class: "name", text: s.title }), el("br"), el("span", { class: "meta", text: meta.join(", ") })),
    ),
    s.prs?.length
      ? el("span", { class: "fleet-prs" }, ...s.prs.map((p) => el("a", { href: p.url, target: "_blank", rel: "noopener", text: `PR #${p.number}` })))
      : null,
  )
}

function pairPanel() {
  const pairing = el("section", { class: "panel" }, el("h2", { text: "Pair a computer" }))
  const out = el("p", { class: "code", "aria-live": "polite" })
  pairing.append(
    el("p", { class: "muted", text: `In that computer's Codehouse, Settings, Neighbourhood Watch, enter ${location.origin} and the code. A code works once, for ten minutes.` }),
    el("button", {
      class: "btn primary",
      text: "Make a pairing code",
      onclick: async () => {
        const c = await call("POST", "/api/computers/code", { label: "" })
        out.textContent = c.ok ? c.json.code : (c.json.error ?? "No code was made.")
      },
    }),
    out,
  )
  return pairing
}

// Persona round, 20 Dec (a team owner): the inbox for one computer, or High and Severe only, and which requests are
// open; kept while the page is open, so the inbox drawn again after a look keeps them.
const inboxFilter = { computer: "", high: false }
const inboxOpen = new Set()

function inboxView() {
  main.append(el("h1", { text: "Inbox" }))
  if (!board.inbox.length) return main.append(el("p", { class: "panel muted", text: "Nothing waits on you on any computer." }))
  const computers = [...new Map(board.inbox.map((w) => [w.computer, w.computerLabel])).entries()]
  if (inboxFilter.computer && !computers.some(([id]) => id === inboxFilter.computer)) inboxFilter.computer = ""
  const which = el("select", { "aria-label": "Show requests from" })
  which.append(el("option", { value: "", text: `Every computer (${board.inbox.length})` }))
  for (const [id, label] of computers)
    which.append(el("option", { value: id, text: `${label} (${board.inbox.filter((w) => w.computer === id).length})` }))
  which.value = inboxFilter.computer
  which.addEventListener("change", () => {
    inboxFilter.computer = which.value
    show()
  })
  const high = el("input", { type: "checkbox" })
  high.checked = inboxFilter.high
  high.addEventListener("change", () => {
    inboxFilter.high = high.checked
    show()
  })
  main.append(el("div", { class: "row-actions", style: "align-items:center" }, which, el("label", {}, high, el("span", { text: " High and Severe only" }))))
  const shown = board.inbox.filter((w) => (!inboxFilter.computer || w.computer === inboxFilter.computer) && (!inboxFilter.high || w.risk >= 70))
  if (!shown.length) return main.append(el("p", { class: "panel muted", text: "Nothing waiting matches. Change the filter to see the rest." }))
  const list = el("div", { class: "list", role: "list" })
  for (const w of shown) list.append(inboxRow(w))
  main.append(list)
}

function inboxRow(w) {
  const wrap = el("div", { role: "listitem" })
  const key = `${w.computer}/${w.requestId}`
  const pass = el("div", { class: "pass", hidden: !inboxOpen.has(key) })
  const head = el(
    "button",
    { class: "item lit", style: "width:100%;text-align:left;border:0;font:inherit;color:inherit;cursor:pointer", "aria-expanded": String(inboxOpen.has(key)) },
    el("span", { class: "time", text: waited(w.since) }),
    el("span", {}, el("span", { class: "name", text: `${w.computerLabel}: ${w.tool}` }), el("br"), el("span", { class: "meta", text: w.project })),
    riskBadge(w.risk),
  )
  head.addEventListener("click", () => {
    pass.hidden = !pass.hidden
    head.setAttribute("aria-expanded", String(!pass.hidden))
    if (pass.hidden) inboxOpen.delete(key)
    else inboxOpen.add(key)
  })
  const say = el("p", { role: "status", class: "muted" })
  const answer = async (decision) => {
    say.textContent = "Sending..."
    const r = await call("POST", "/api/inbox/answer", { computer: w.computer, requestId: w.requestId, decision })
    if (r.status === 428 && r.json.reauth) return reauth(pass, say, () => answer(decision))
    say.textContent = r.ok ? r.json.sent : (r.json.error ?? "Not sent.")
    if (r.ok) setTimeout(() => refresh(false).then(show), 1500)
  }
  // Deny is one step and comes first; Allow once is never the default at risk 70 and over.
  const deny = el("button", { class: "btn", text: "Deny", onclick: () => answer("deny") })
  const allow = el("button", { class: `btn ${w.risk >= 70 ? "strong" : "primary"}`, text: w.risk >= 85 ? "Allow once (sign in again)" : "Allow once", onclick: () => answer("allow") })
  pass.append(
    el(
      "dl",
      {},
      el("dt", { text: "Computer" }),
      el("dd", { text: w.computerLabel }),
      el("dt", { text: "Would run" }),
      el("dd", { class: "mono", text: w.what || w.tool }),
      el("dt", { text: "Why it waits" }),
      el("dd", { text: w.reason || "Its rules ask you." }),
      el("dt", { text: "Rule" }),
      el("dd", { class: "mono", text: w.ruleId || "none" }),
      el("dt", { text: "Risk" }),
      el("dd", {}, riskBadge(w.risk)),
    ),
    el("p", { class: "muted", text: `Your answer goes to ${w.computerLabel}, whose own rules still decide.` }),
    el("div", { class: "row-actions" }, deny, allow),
    say,
  )
  wrap.append(head, pass)
  return wrap
}

/**
 * A Severe allow, and the other changes that want a recent sign-in: the password again, then it goes ahead. Review,
 * 19 Dec: each says what it is for (a transfer and passkeys said "This is Severe").
 */
function reauth(pass, say, then, why = "This is Severe: enter your password to allow it.", label = "Confirm and allow") {
  say.textContent = why
  const pw = el("input", { type: "password", autocomplete: "current-password", "aria-label": "Your password" })
  const otp = me.totp ? el("input", { inputmode: "numeric", autocomplete: "one-time-code", "aria-label": "A code from your app", placeholder: "123456" }) : null
  const box = el("div", { class: "row-actions" }, pw, otp)
  box.append(
    el("button", {
      class: "btn strong",
      text: label,
      onclick: async () => {
        const r = await call("POST", "/api/reauth", { password: pw.value, ...(otp ? { code: otp.value } : {}) })
        if (!r.ok) return void (say.textContent = r.json.error ?? "That did not work.")
        box.remove()
        then()
      },
    }),
  )
  // Persona round, 20 Dec (a team owner): or a passkey of yours, where passkeys work here and this browser has them.
  if (canPasskey() && !passkeysOff)
    box.append(
      el("button", {
        class: "btn",
        text: "Use a passkey",
        onclick: async () => {
          const o = await call("POST", "/api/passkey/reauth/options")
          if (!o.ok) return void (say.textContent = o.json.error ?? "Passkeys are not available. Enter your password.")
          try {
            const cred = await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(o.json.options) })
            const v = await call("POST", "/api/passkey/reauth/verify", { ticket: o.json.ticket, response: cred.toJSON() })
            if (!v.ok) return void (say.textContent = v.json.error ?? "That did not work.")
            box.remove()
            then()
          } catch {
            say.textContent = "No passkey was used. Enter your password instead."
          }
        },
      }),
    )
  pass.append(box)
  pw.focus()
}

/**
 * ADR 0090 (owner, 15 Dec): Transfer between computers. An owner, signed in within five minutes, chooses two paired
 * computers and what to bring over; the source sends by itself (secrets after one Allow there), the other takes it in,
 * and what could add what Claude can do waits on that computer's desktop. Sealed to the receiving computer's key.
 */
const KIND_WORDS = {
  settings: "Settings, connector settings included",
  rules: "Rules and remembered rules",
  prompts: "Prompt library",
  projects: "Projects",
  memory: "Memory",
  skills: "Skills",
  mcp: "MCP servers",
  sessions: "Sessions, with their conversations and briefs",
}
async function transferView() {
  main.append(el("h1", { text: "Transfer" }))
  if (me.access !== "user" || me.role !== "owner") return void main.append(el("p", { class: "panel muted", text: "Only an owner, signed in, can move things between computers." }))
  const r = await call("GET", "/api/transfers")
  if (!r.ok) return void main.append(el("p", { class: "panel err", text: r.json.error ?? "Transfers could not be read." }))
  const { computers, transfers, kinds, pairs = [] } = r.json
  const say = el("p", { class: "muted", role: "status" })
  const pick = (name) => {
    const s = el("select", { "aria-label": name })
    s.append(el("option", { value: "", text: "Choose a computer" }))
    for (const c of computers) s.append(el("option", { value: c.id, text: `${c.label}${c.online ? "" : " (not connected)"}${c.hasKey ? "" : " (no key yet)"}` }))
    return s
  }
  const from = pick("From")
  const to = pick("To")
  const boxes = kinds.map((k) => {
    const i = el("input", { type: "checkbox", checked: true, value: k })
    return { k, i, row: el("label", {}, i, el("span", { text: " " + (KIND_WORDS[k] ?? k) })) }
  })
  const secrets = el("input", { type: "checkbox" })
  const panel = el(
    "section",
    { class: "panel" },
    el("p", { class: "muted", text: "Bring settings, rules, MCP servers, sessions and the rest from one of your computers to another. The source sends by itself; secrets only after one Allow on it. What could add what Claude can do waits on the receiving computer for you. Sealed to the receiving computer's key. Never the Claude sign-in." }),
    el("label", {}, el("span", { text: "From" }), from),
    el("label", {}, el("span", { text: "To" }), to),
    ...boxes.map((b) => b.row),
    el("label", {}, secrets, el("span", { text: " Secrets too (Slack, ntfy, tokens, the GitHub sign-in, SSH keys), after an Allow on the source" })),
    el("button", {
      class: "btn primary",
      text: "Start",
      onclick: async function go() {
        say.textContent = ""
        const body = { from: from.value, to: to.value, kinds: boxes.filter((b) => b.i.checked).map((b) => b.k), secrets: secrets.checked }
        const s = await call("POST", "/api/transfers", body)
        // As a Severe allow: your password again (and a code), then it starts.
        if (s.status === 428) return void reauth(panel, say, () => void go(), "A transfer can carry secrets: enter your password to start it.", "Confirm and start")
        if (!s.ok) return void (say.textContent = s.json.error ?? "Not started.")
        say.textContent = `Started. The check is ${s.json.check}: the computers show the same one.`
        setTimeout(() => show(), 4000)
      },
    }),
    // ADR 0090, second step: the two kept in step, every few minutes, with what is ticked (never secrets).
    el("button", {
      class: "btn",
      text: "Keep these two in step",
      onclick: async function keep() {
        say.textContent = ""
        const s = await call("PUT", "/api/transfers/in-step", { a: from.value, b: to.value, kinds: boxes.filter((b) => b.i.checked).map((b) => b.k), on: true })
        if (s.status === 428) return void reauth(panel, say, () => void keep(), "Enter your password to keep these two in step.", "Confirm")
        if (!s.ok) return void (say.textContent = s.json.error ?? "Not changed.")
        say.textContent = "Kept in step. Every few minutes each sends the other what changed."
        setTimeout(() => show(), 1500)
      },
    }),
    say,
  )
  const kept = el("section", { class: "panel" }, el("h2", { text: "Kept in step" }))
  if (!pairs.length) kept.append(el("p", { class: "muted", text: "No two computers are kept in step." }))
  for (const p of pairs)
    kept.append(
      el(
        "p",
        {},
        el("span", { text: `${p.aLabel} and ${p.bLabel}: ${p.kinds.join(", ")}, since ${when(p.at)} ` }),
        el("button", {
          class: "btn",
          text: "Stop",
          onclick: async function stop() {
            const s = await call("PUT", "/api/transfers/in-step", { a: p.a, b: p.b, kinds: [], on: false })
            if (s.status === 428) return void reauth(kept, say, () => void stop(), "Enter your password to stop keeping these two in step.", "Confirm")
            show()
          },
        }),
      ),
    )
  const list = el("section", { class: "panel" }, el("h2", { text: "Recent" }))
  if (!transfers.length) list.append(el("p", { class: "muted", text: "None yet." }))
  for (const t of transfers.slice(0, 15))
    list.append(el("p", { text: `${t.fromLabel} to ${t.toLabel}: ${t.kinds.join(", ")}${t.secrets ? ", secrets" : ""}. ${t.state}${t.error ? " (" + t.error + ")" : ""}. Check ${t.check}, ${when(t.at)}` }))
  main.append(panel, kept, list)
}

async function serverView() {
  main.append(el("h1", { text: "Server" }))
  if (me.access !== "user") return main.append(el("p", { class: "panel muted", text: "Sign in to see and change the server's settings, even on an allowed network." }))
  if (me.role !== "owner" && me.role !== "admin") return main.append(el("p", { class: "panel muted", text: "Your role looks and answers; an owner or an admin runs the server." }))
  const panels = [await healthPanel(), await serverPanel(), await ssoPanel(), await peoplePanel(), await channelsPanel(), await stalePanel(), await mqttPanel(), await allowPanel(), await updatesPanel(), backupPanel(), await offsitePanel(), await auditPanel()]
  // Persona round, 20 Dec (a team owner, an auditor, a network engineer): twelve panels in one long page; a list of
  // them first, each a button that goes to its panel and puts focus on its heading. Buttons, not links: the page's
  // own tabs use the address's # part.
  const contents = el("nav", { class: "panel", "aria-label": "On this page" })
  const list = el("div", { class: "row-actions", style: "flex-wrap:wrap" })
  for (const p of panels) {
    const h = p.querySelector("h2")
    if (!h) continue
    h.setAttribute("tabindex", "-1")
    list.append(
      el("button", {
        class: "btn",
        text: h.textContent,
        onclick: () => {
          h.scrollIntoView({ block: "start" })
          h.focus({ preventScroll: true })
        },
      }),
    )
  }
  contents.append(list)
  main.append(contents, ...panels)
}

/** O52: single sign-on, OpenID Connect and SAML, set here; the client secret is sealed and never shown again. */
async function ssoPanel() {
  const p = el("section", { class: "panel", "aria-labelledby": "sso-h" }, el("h2", { id: "sso-h", text: "Single sign-on" }))
  const r = await call("GET", "/api/server/sso")
  if (!r.ok) {
    p.append(el("p", { class: "err", text: r.json.error ?? "Could not read the single sign-on settings." }))
    return p
  }
  const s = r.json
  const field = (label, input) => el("label", {}, el("span", { text: label }), input)
  const input = (value, extra = {}) => el("input", { value: value ?? "", ...extra })
  const issuer = input(s.oidc?.issuer, { type: "url", placeholder: "https://auth.example.org/application/o/cnw/", "aria-label": "OpenID Connect issuer URL" })
  const clientId = input(s.oidc?.clientId, { autocomplete: "off" })
  const secret = input("", { type: "password", autocomplete: "new-password", placeholder: s.oidc?.secretSet ? "Kept, sealed. Type to replace it." : "" })
  const oidcLabel = input(s.oidc?.label, { placeholder: "Single sign-on" })
  const metaUrl = input(s.saml?.metadataUrl, { type: "url", placeholder: "https://idp.example.org/saml/metadata" })
  const metaXml = el("textarea", { rows: "4", "aria-label": "The IdP's metadata file", placeholder: s.saml?.metadataFile ? "A metadata file is kept. Paste another to replace it." : "Or paste the IdP's metadata file here." })
  const metaFile = el("input", { type: "file", accept: ".xml,application/samlmetadata+xml,text/xml" })
  metaFile.addEventListener("change", async () => {
    if (metaFile.files?.[0]) metaXml.value = await metaFile.files[0].text()
  })
  const samlLabel = input(s.saml?.label, { placeholder: "Single sign-on (SAML)" })
  const match = el("select", {}, el("option", { value: "email", text: "Their email (verified by the provider)" }), el("option", { value: "sub", text: "Their subject, linked once from their account" }))
  match.value = s.match
  const auto = el("input", { type: "checkbox" })
  auto.checked = s.autoCreate
  const role = el("select", {}, ...["viewer", "approver", "admin"].map((x) => el("option", { value: x, text: x })))
  role.value = s.autoRole
  const say = el("p", { class: "muted", role: "status" })
  const err = el("p", { class: "err", role: "alert" })
  p.append(
    el("p", { class: "muted", text: "Beside the password and passkeys, which keep working, so you cannot be locked out. A single sign-on is not a passkey: allowing a Severe request still asks for your password or a passkey again." }),
    el("h3", { text: "OpenID Connect" }),
    field("Issuer URL", issuer),
    field("Client id", clientId),
    field("Client secret", secret),
    field("Button label", oidcLabel),
    el("p", { class: "muted mono", text: `Redirect URI to give the provider: ${s.oidcRedirect}` }),
    el("h3", { text: "SAML 2.0" }),
    field("IdP metadata URL", metaUrl),
    field("Or the metadata file", metaFile),
    metaXml,
    field("Button label", samlLabel),
    el("p", { class: "muted mono", text: `Entity id: ${s.samlEntityId}. Reply (ACS) URL: ${s.samlAcs}.` }),
    el("h3", { text: "Who it is" }),
    field("Match a person by", match),
    el("label", { class: "check" }, auto, el("span", { text: "Make an account for someone with none" })),
    field("With the role", role),
    err,
    say,
    el("button", {
      class: "btn primary",
      text: "Save single sign-on",
      onclick: async () => {
        err.textContent = ""
        say.textContent = ""
        const body = {
          ...(issuer.value || clientId.value ? { oidc: { issuer: issuer.value, clientId: clientId.value, clientSecret: secret.value, label: oidcLabel.value } } : {}),
          ...(metaUrl.value || metaXml.value || s.saml?.metadataFile ? { saml: { metadataUrl: metaUrl.value, metadataXml: metaXml.value, label: samlLabel.value } } : {}),
          match: match.value,
          autoCreate: auto.checked,
          autoRole: role.value,
        }
        const w = await call("PUT", "/api/server/sso", body)
        if (!w.ok) {
          err.textContent = w.json.error ?? "That did not save."
          return
        }
        secret.value = ""
        say.textContent = "Saved. The sign-in page offers it now."
      },
    }),
  )
  return p
}

async function allowPanel() {
  const allow = el("section", { class: "panel" }, el("h2", { text: "Allowed networks" }))
  const a = await call("GET", "/api/allowlist")
  const box = el("input", { value: (a.json.ranges ?? []).join(", "), "aria-label": "Allowed address ranges", placeholder: "192.168.1.0/24" })
  const msg = el("p", { class: "muted", "aria-live": "polite" })
  allow.append(
    el("p", { class: "muted", text: "Addresses here need no sign-in to look and answer. They still need it to change this list or the server's settings, remove a computer or allow a Severe request. Leave it empty to always sign in." }),
    box,
    el("button", {
      class: "btn",
      text: "Save",
      onclick: async () => {
        const ranges = box.value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
        const r2 = await call("PUT", "/api/allowlist", { ranges })
        msg.textContent = r2.ok ? "Saved." : (r2.json.error ?? "Not saved.")
      },
    }),
    msg,
  )
  return allow
}

/** Server: Health. Free space, memory, how long CNW has run, the updater and caddy, and each computer's connections. */
async function healthPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Health" }))
  const r = await call("GET", "/api/health")
  if (!r.ok) return panel.append(el("p", { class: "muted", text: r.json.error ?? "Not available." })), panel
  const h = r.json
  const gb = (n) => `${(n / 1024 ** 3).toFixed(1)} GB`
  const up = (s) => (s < 3600 ? `${Math.round(s / 60)} minutes` : s < 86400 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86400)} days`)
  const line = (label, value, bad) => el("p", {}, el("span", { class: "muted", text: `${label}: ` }), el("span", { class: bad ? "err" : "", text: value }))
  if (h.disk) panel.append(line("Free space for CNW's data", `${gb(h.disk.free)} of ${gb(h.disk.total)}`, h.disk.free < 1024 ** 3))
  panel.append(line("Memory free", `${gb(h.memory.free)} of ${gb(h.memory.total)}`), line("Running for", up(h.uptimeSeconds)))
  if (h.updater !== undefined) panel.append(line("Updater", h.updater ? "answering" : "not answering", !h.updater))
  if (h.caddy !== undefined) panel.append(line("caddy (the certificate)", h.caddy ? "answering" : "not answering", !h.caddy))
  for (const c of h.computers) {
    const last = c.history.slice(-5).reverse()
    panel.append(
      el(
        "p",
        {},
        el("strong", { text: `${c.label}: ` }),
        el("span", { text: c.online ? "connected" : "not connected" }),
        el("span", { class: "muted", text: last.length ? `. Last: ${last.map((e) => `${e.event} ${when(e.at)}`).join("; ")}` : "" }),
      ),
    )
  }
  return panel
}

/** Server: Updates. This version, the newest signed one and what it changes, going back, and updating by itself. */
async function updatesPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Updates" }))
  const r = await call("GET", "/api/updates")
  const u = r.json
  const say = el("p", { class: "muted", role: "status" })
  panel.append(el("p", { text: `This is Neighbourhood Watch ${u.current ?? "?"}.${u.latest ? (u.newer ? ` ${u.latest} is out.` : " It is the newest.") : ""}` }))
  if (u.notes) panel.append(el("p", { class: "muted", text: u.notes }))
  if (u.note) panel.append(el("p", { class: "warn", text: u.note }))
  panel.append(
    el("button", {
      class: "btn primary",
      text: "Update to the latest signed release",
      onclick: async () => {
        say.textContent = "Updating: this can take a few minutes, and the page reloads when it is done."
        const x = await call("POST", "/api/update")
        say.textContent = x.ok ? x.json.message : (x.json.error ?? "It did not update.")
        if (x.ok && /Updated/.test(x.json.message ?? "")) setTimeout(() => location.reload(), 20000)
      },
    }),
  )
  if (u.previous)
    panel.append(
      el("p", { class: "muted", text: `Version ${u.previous.version}, from before the last update, is kept to go back to.` }),
      el("button", {
        class: "btn",
        text: `Go back to ${u.previous.version}`,
        onclick: async () => {
          if (!(await ask(`Go back to ${u.previous.version}?`, "CNW starts again with that version, which takes a minute.", "Go back"))) return
          const x = await call("POST", "/api/update/rollback")
          if (x.status === 428) return void (say.textContent = "Sign in again first (sign out and in), then go back.")
          say.textContent = x.ok ? x.json.message : (x.json.error ?? "It did not go back.")
        },
      }),
    )
  const auto = el("input", { type: "checkbox" })
  auto.checked = Boolean(u.auto?.auto)
  const hour = el("input", { type: "number", min: "0", max: "23", value: String(u.auto?.hour ?? 3), style: "width:6em" })
  panel.append(
    el("label", { style: "display:flex;gap:8px;align-items:center" }, auto, el("span", { text: "Update by itself when a signed release is out, at this hour:" }), hour),
    el("button", {
      class: "btn",
      text: "Save",
      onclick: async () => {
        const x = await call("PUT", "/api/updates", { auto: auto.checked, hour: Number(hour.value) })
        say.textContent = x.ok ? "Saved." : (x.json.error ?? "Not saved.")
      },
    }),
    say,
  )
  return panel
}

/** Server: Backup and restore, for an owner. The passphrase is the only way to open the file: keep it. */
/** O56, 6 (ADR 0034): a backup kept off the server, daily, on a WebDAV store; encrypted with the passphrase first. */
async function offsitePanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "A backup kept off the server" }))
  if (me.role !== "owner") return panel.append(el("p", { class: "muted", text: "An owner sets the backup kept off the server." })), panel
  const r = await call("GET", "/api/backup/offsite")
  const v = r.ok ? r.json : { on: false }
  const say = el("p", { class: "muted", role: "status" })
  const fresh = (x) => (x.status === 428 ? "Sign in again first (sign out and in): a backup holds everything." : (x.json.error ?? "That did not work."))
  panel.append(
    el("p", {
      class: "muted",
      text: "Each day after the hour you choose (UTC), CNW makes the same backup as above, encrypted with your passphrase, and puts it in a WebDAV folder (Nextcloud, a NAS, rclone). The store only ever sees it encrypted. Keep the passphrase somewhere else: without it nobody can open the backups.",
    }),
  )
  if (v.on) panel.append(el("p", { class: v.lastError ? "warn" : "muted", text: v.lastError ? `The last try failed: ${v.lastError}` : v.lastDay ? `The last backup was put there on ${v.lastDay}.` : "None has been put there yet." }))
  const url = el("input", { type: "url", value: v.url ?? "", autocomplete: "off", "aria-label": "WebDAV folder", placeholder: "https://cloud.example.com/remote.php/dav/files/ana/cnw/" })
  const user = el("input", { value: v.user ?? "", autocomplete: "off", "aria-label": "WebDAV user" })
  const pass = el("input", { type: "password", autocomplete: "new-password", "aria-label": "WebDAV password", placeholder: v.passSet ? "Kept, sealed. Type to replace it." : "" })
  const phrase = el("input", { type: "password", autocomplete: "new-password", minlength: "12", "aria-label": "Backup passphrase", placeholder: v.on ? "Kept, sealed. Type to replace it." : "12 characters or more" })
  const hour = el("select", { "aria-label": "Hour (UTC)" })
  for (let h = 0; h < 24; h++) hour.append(el("option", { value: String(h), text: `${String(h).padStart(2, "0")}:00 UTC` }))
  hour.value = String(v.hour ?? 3)
  panel.append(
    el("label", {}, el("span", { text: "WebDAV folder" }), url),
    el("label", {}, el("span", { text: "User" }), user),
    el("label", {}, el("span", { text: "Password" }), pass),
    el("label", {}, el("span", { text: "Backup passphrase" }), phrase),
    el("label", {}, el("span", { text: "Each day after" }), hour),
    el(
      "div",
      { class: "row-actions" },
      el("button", {
        class: "btn primary",
        text: "Save",
        onclick: async () => {
          const d = await call("PUT", "/api/backup/offsite", { url: url.value, user: user.value, hour: Number(hour.value), ...(pass.value ? { pass: pass.value } : {}), ...(phrase.value ? { passphrase: phrase.value } : {}) })
          say.textContent = d.ok ? "Saved." : fresh(d)
          if (d.ok) show()
        },
      }),
      v.on
        ? el("button", {
            class: "btn",
            text: "Back up now",
            onclick: async () => {
              say.textContent = "Making it..."
              const d = await call("POST", "/api/backup/offsite/run")
              say.textContent = d.ok ? d.json.message : fresh(d)
            },
          })
        : null,
      v.on ? el("button", { class: "btn danger", text: "Switch off", onclick: async () => ((await call("PUT", "/api/backup/offsite", { on: false })).ok ? show() : (say.textContent = "Sign in again first.")) }) : null,
    ),
    say,
  )
  return panel
}

function backupPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Backup and restore" }))
  if (me.role !== "owner") return panel.append(el("p", { class: "muted", text: "An owner makes and restores backups." })), panel
  const say = el("p", { class: "muted", role: "status" })
  const pass = el("input", { type: "password", autocomplete: "new-password", minlength: "12", "aria-label": "A passphrase for the backup" })
  const file = el("input", { type: "file", accept: ".cnwbackup", "aria-label": "A backup file" })
  const pass2 = el("input", { type: "password", autocomplete: "off", "aria-label": "Its passphrase" })
  const fresh = (x) => (x.status === 428 ? "Sign in again first (sign out and in): a backup holds everything." : (x.json.error ?? "That did not work."))
  panel.append(
    el("p", { class: "muted", text: "A backup holds the people, settings, paired computers and the audit, encrypted with a passphrase you choose. Without the passphrase nobody can open it, you included. caddy's certificate is not in it: restored onto a new server, each computer pairs again." }),
    el("label", {}, el("span", { text: "A passphrase of 12 characters or more" }), pass),
    el("button", {
      class: "btn",
      text: "Make a backup",
      onclick: async () => {
        const r = await fetch("/api/backup", { method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ passphrase: pass.value }) })
        if (!r.ok) return void (say.textContent = fresh({ status: r.status, json: await r.json().catch(() => ({})) }))
        const blob = await r.blob()
        const a = el("a", { href: URL.createObjectURL(blob), download: `neighbourhood-watch-${new Date().toISOString().slice(0, 10)}.cnwbackup` })
        document.body.append(a)
        a.click()
        a.remove()
        say.textContent = "The backup is in your downloads. Keep the passphrase with it, apart from it."
      },
    }),
    el("h2", { text: "Restore" }),
    el("label", {}, el("span", { text: "A backup file" }), file),
    el("label", {}, el("span", { text: "Its passphrase" }), pass2),
    el("button", {
      class: "btn danger",
      text: "Restore it",
      onclick: async () => {
        const f = file.files?.[0]
        if (!f) return void (say.textContent = "Choose a backup file first.")
        if (!(await ask("Restore this backup?", "Everything here now (people, settings, paired computers, the audit) is replaced by the backup, and CNW starts again.", "Restore it"))) return
        const x = await call("POST", "/api/restore", { backup: await f.text(), passphrase: pass2.value })
        say.textContent = x.ok ? x.json.message : fresh(x)
        if (x.ok) setTimeout(() => location.reload(), 8000)
      },
    }),
    say,
  )
  return panel
}

/** Server: the audit log of what was changed and answered in CNW, newest first. */
async function auditPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Audit log" }))
  const list = el("div", { class: "list", role: "list", "aria-label": "Audit log" })
  // O56, feature 6: filters by words and dates, and the same as CSV.
  const words = el("input", { type: "search", placeholder: "Who or what", "aria-label": "Search the audit log" })
  const from = el("input", { type: "date", "aria-label": "From" })
  const to = el("input", { type: "date", "aria-label": "Until" })
  const csv = el("a", { class: "btn", text: "Download CSV", download: "" })
  let before
  const more = el("button", { class: "btn", text: "Older" })
  const query = () => {
    const p = new URLSearchParams()
    if (words.value.trim()) p.set("q", words.value.trim())
    if (from.value) p.set("from", from.value)
    if (to.value) p.set("to", to.value)
    return p.toString()
  }
  const load = async () => {
    const q = query()
    csv.setAttribute("href", `/api/audit.csv${q ? `?${q}` : ""}`)
    const r = await call("GET", `/api/audit?limit=30${q ? `&${q}` : ""}${before ? `&before=${encodeURIComponent(before)}` : ""}`)
    for (const e of r.json.entries ?? [])
      list.append(
        el(
          "div",
          { class: "item", role: "listitem", style: "grid-template-columns:auto 1fr" },
          el("span", { class: "meta", text: when(e.at) }),
          el("span", {}, el("strong", { text: `${e.user}: ` }), el("span", { text: `${e.action.replace(/-/g, " ")}, ${e.detail}` })),
        ),
      )
    before = r.json.more
    more.hidden = !before
    if (!list.children.length) list.append(el("p", { class: "item muted", text: query() ? "Nothing matches." : "Nothing yet." }))
  }
  const again = () => {
    before = undefined
    list.replaceChildren()
    void load()
  }
  let typing
  words.addEventListener("input", () => (clearTimeout(typing), (typing = setTimeout(again, 300))))
  from.addEventListener("change", again)
  to.addEventListener("change", again)
  more.addEventListener("click", load)
  await load()
  panel.append(el("div", { class: "filters" }, words, from, to, csv), list, more)
  return panel
}

// Uplift phase 2: the Server panel. CNW's address, its kind of certificate and its port, set here instead of .env; the
// certificate's fingerprint to compare with Codehouse's pin; and caddy's root certificate to trust.
async function serverPanel() {
  const panel = el("section", { class: "panel", "aria-labelledby": "server-h" }, el("h2", { id: "server-h", text: "Address and certificate" }))
  const r = await call("GET", "/api/server")
  if (!r.ok) {
    panel.append(el("p", { class: "muted", text: r.json.error ?? "Sign in to see the server's settings." }))
    return panel
  }
  const v = r.json
  const field = (label, input, help) => el("label", {}, el("span", { text: label }), input, help ? el("span", { class: "muted", text: help }) : null)
  const host = el("input", { value: v.effective.host, autocomplete: "off", autocapitalize: "none", spellcheck: "false" })
  const tlsSel = el("select", {})
  for (const [val, text] of [
    ["", "Chosen from the address"],
    ["internal", "caddy's own (home network, IP address)"],
    ["public", "Let's Encrypt (a public name)"],
  ]) {
    const opt = el("option", { value: val, text })
    if (val === (v.effective.tls ?? "")) opt.selected = true
    tlsSel.append(opt)
  }
  const port = el("input", { value: v.effective.port ?? "", inputmode: "numeric", placeholder: "443" })
  const proxy = el("input", { value: v.effective.trustedProxy ?? "", placeholder: "192.168.1.10" })
  const say = el("p", { class: "muted", role: "status" })
  panel.append(
    el("p", { class: "muted", text: "Saved here, these win over .env. A change to the address or the kind of certificate gives CNW a new certificate, and every paired computer must be paired again." }),
    field("Address people browse to", host),
  )
  if (!v.ownProxy) panel.append(field("Certificate", tlsSel), field("Port", port, "Leave empty for 443."))
  else panel.append(field("Your proxy's address (trusted proxy)", proxy, "Only its X-Forwarded-For is believed."))
  if (v.portInEnv !== undefined)
    panel.append(el("p", { class: "err", text: `.env sets the port to ${v.portInEnv || "443"}, which Docker uses when the stack is started by hand. Set CNW_PORT in .env to the same, or remove it.` }))
  // ADR 0020: Codehouse pins caddy's root, which lasts; this address's own certificate is renewed every few hours.
  if (v.rootFingerprint) panel.append(el("p", {}, el("span", { class: "muted", text: "Root certificate fingerprint (SHA-256), the one Codehouse pins and shows when you trust CNW again: " }), el("span", { class: "code fp", text: v.rootFingerprint })))
  if (v.certificate) panel.append(el("p", {}, el("span", { class: "muted", text: v.rootFingerprint ? "This address's own certificate (SHA-256), which caddy renews every few hours: " : "Certificate fingerprint (SHA-256): " }), el("span", { class: "code fp", text: v.certificate })))
  if (v.rootCertificate)
    panel.append(
      el(
        "p",
        {},
        el("a", { class: "btn", href: "/api/server/root.crt", download: true, text: "Download the root certificate" }),
        el("span", { class: "muted", text: " Trust it on your phone and computers: no warnings, and notifications can reach a closed tab." }),
      ),
    )
  const save = async (confirm) => {
    say.textContent = "Saving..."
    const body = { host: host.value, tls: tlsSel.value, port: port.value, trustedProxy: proxy.value, ...(confirm ? { confirm: true } : {}) }
    const s = await call("PUT", "/api/server", body)
    if (s.status === 409 && s.json.breaks) {
      const names = s.json.breaks.length ? `: ${s.json.breaks.join(", ")}` : ""
      say.textContent = ""
      if (await ask("A new certificate", `${s.json.error} That is every paired computer${names}.`, "Change it")) return save(true)
      return
    }
    say.textContent = s.ok ? s.json.message : (s.json.error ?? s.json.message ?? "Not saved.")
  }
  panel.append(el("button", { class: "btn primary", text: "Save", onclick: () => save(false) }), say)
  return panel
}

async function youView() {
  main.append(el("h1", { text: "You" }))
  if (me.access !== "user") return main.append(el("p", { class: "panel muted", text: "This page is open from an allowed network, without signing in. Sign in to see your account." }))
  // Notifications while this page is open; asked for only when you choose, never on opening the page.
  const note = el("section", { class: "panel" }, el("h2", { text: "Notifications" }))
  const nsay = el("p", { class: "muted", role: "status" })
  const state = () =>
    !canNotify()
      ? "This browser cannot show notifications."
      : Notification.permission === "granted"
        ? "On: while a Neighbourhood Watch tab is open, a new request shows as a notification even when you are in another app."
        : Notification.permission === "denied"
          ? "Blocked in this browser's settings for this site. Allow notifications there to use them."
          : "Off. A new request still shows on this page."
  nsay.textContent = state()
  note.append(
    nsay,
    canNotify() && Notification.permission === "default"
      ? el("button", {
          class: "btn",
          text: "Turn on notifications",
          onclick: async () => {
            await Notification.requestPermission()
            nsay.textContent = state()
          },
        })
      : null,
  )
  const acct = el("section", { class: "panel" }, el("h2", { text: "Your email" }), el("p", { text: me.email ?? me.user }))
  const keys = el("section", { class: "panel" }, el("h2", { text: "Passkeys" }))
  const said = el("p", { class: "muted", "aria-live": "polite", text: "A passkey signs you in with your face, fingerprint or device PIN, and cannot be phished." })
  // Review, 19 Dec (CNW 6): the passkeys on this account, each removable (a lost phone's, say).
  const list = el("div", {})
  const listKeys = async () => {
    const r = await call("GET", "/api/passkeys")
    list.replaceChildren()
    if (!r.ok || !Array.isArray(r.json.passkeys)) return
    if (!r.json.passkeys.length) return void list.append(el("p", { class: "muted", text: "No passkeys yet." }))
    for (const k of r.json.passkeys)
      list.append(
        el(
          "div",
          { class: "row-actions", style: "align-items:center" },
          el("span", { style: "flex:1", text: `Passkey ${k.id.slice(0, 8)}, ${k.addedAt ? `added ${day(k.addedAt)}` : "added before dates were kept"}${k.usedAt ? `, last used ${day(k.usedAt)}` : ""}` }),
          el("button", {
            class: "btn danger",
            text: "Remove",
            "aria-label": `Remove passkey ${k.id.slice(0, 8)}`,
            onclick: async function remove() {
              if (!(await ask("Remove this passkey?", "It stops signing you in at once. Your password still works.", "Remove it"))) return
              const d = await call("POST", "/api/passkeys/remove", { id: k.id })
              if (d.status === 428) return void reauth(keys, said, () => void remove(), "Enter your password to remove a passkey.", "Confirm")
              said.textContent = d.ok ? "Passkey removed." : (d.json.error ?? "Not removed.")
              void listKeys()
            },
          }),
        ),
      )
  }
  void listKeys()
  keys.append(
    said,
    list,
    passkeysOff
      ? el("p", { class: "muted", text: passkeysOff })
      : canPasskey()
        ? el("button", { class: "btn", text: "Add a passkey", onclick: () => passkeyAdd(said, keys, listKeys) })
        : el("p", { class: "muted", text: "This browser cannot make passkeys." }),
  )
  // O52: single sign-on linked to this account, for a CNW that matches people by their subject.
  const sso = me.sso
    ? el(
        "section",
        { class: "panel" },
        el("h2", { text: "Single sign-on" }),
        el("p", { class: "muted", text: me.ssoLinked ? `Linked to this account: ${me.ssoLinked}.` : "Not linked to this account yet. Link it once, and you can sign in with it." }),
        ...ssoLinks(true),
      )
    : null
  if (ssoBack.linked) {
    ssoBack.linked = false
    toast("Single sign-on is linked to your account.")
  }
  main.append(acct, passwordPanel(), note, pushPanel(), keys, totpPanel(), sso, await devicesPanel(), await tokensPanel(), computersPanel())
}

/** Removing a computer: on You, away from the board, with what it means said first. */
function computersPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Paired computers" }))
  for (const c of board.board)
    panel.append(
      el(
        "div",
        { class: "row-actions", style: "align-items:center" },
        el(
          "span",
          { style: "flex:1" },
          el("span", { text: `${c.label}${c.tags?.length ? ` (${c.tags.join(", ")})` : ""}` }),
          el("br"),
          el("span", { class: "meta", text: pairingText(c) }),
          ...pairingBadges(c),
        ),
        me.role === "owner" || me.role === "admin"
          ? el("button", {
              class: "btn",
              text: "Rename",
              "aria-label": `Rename ${c.label}`,
              onclick: async () => {
                const v = await ask(`Rename ${c.label}`, "", "Save", [
                  ["label", "Its name", c.label],
                  ["tags", "Tags to group it by, separated by commas", (c.tags ?? []).join(", ")],
                ])
                if (!v) return
                const r = await call("PATCH", `/api/computers/${encodeURIComponent(c.id)}`, { label: v.label, tags: v.tags.split(",").map((t) => t.trim()).filter(Boolean) })
                if (!r.ok) return toast(r.json.error ?? "Not renamed.")
                await refresh(false)
                show()
              },
            })
          : null,
        removeButton(c),
      ),
    )
  if (!board.board.length) panel.append(el("p", { class: "muted", text: "None yet." }))
  return panel
}

/** O56: what a channel or device is told of (apps/cnw/src/alerts.ts ALERT_KINDS); requests waiting by default. */
const ALERT_KINDS = [
  ["needs-me", "Needs me"],
  ["finished", "Finished"],
  ["pr", "Pull request opened"],
  ["error", "Stopped with an error"],
  ["stalled", "Stalled"],
  ["offline", "Computer offline"],
  ["outdated", "Codehouse out of date"],
  ["budget", "Budget reached"],
]
function kindPicker(chosen = ["needs-me"]) {
  const boxes = ALERT_KINDS.map(([k, label]) => [k, el("input", { type: "checkbox", value: k, checked: chosen.includes(k) }), label])
  const node = el(
    "fieldset",
    { class: "kinds" },
    el("legend", { text: "Tell of" }),
    ...boxes.map(([, box, label]) => el("label", { class: "kind" }, box, el("span", { text: label }))),
  )
  return { node, value: () => boxes.filter(([, b]) => b.checked).map(([k]) => k) }
}
const kindsText = (kinds) => (kinds && kinds.length ? kinds : ["needs-me"]).map((k) => (ALERT_KINDS.find(([x]) => x === k) ?? [k, k])[1].toLowerCase()).join(", ")

/**
 * You: Web Push for this device, so a closed tab or a locked phone hears when something waits. It needs a service
 * worker, which a browser allows only when it trusts this server's certificate; when it does not, the reason is said.
 * On an iPhone it works for Neighbourhood Watch added to the Home Screen (iOS 16.4 and later).
 */
function pushPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "On a closed tab or a locked phone" }))
  const say = el("p", { class: "muted", role: "status" })
  const can = "serviceWorker" in navigator && "PushManager" in window && canNotify()
  if (!can) {
    panel.append(
      el("p", { class: "muted", text: "This browser cannot get notifications with the tab closed. On an iPhone: add Neighbourhood Watch to the Home Screen (Share, Add to Home Screen), open it from there, and come back to this page." }),
    )
    return panel
  }
  const only = el("input", { type: "checkbox" })
  const pick = kindPicker()
  const turnOn = el("button", {
    class: "btn primary",
    text: "Notify this device",
    onclick: async () => {
      say.textContent = "Asking this browser..."
      try {
        const key = await call("GET", "/api/push/key")
        if (!key.ok) return void (say.textContent = key.json.error ?? "Not available.")
        if ((await Notification.requestPermission()) !== "granted") return void (say.textContent = "Notifications are blocked for this site in this browser's settings.")
        const reg = await navigator.serviceWorker.register("/sw.js")
        await navigator.serviceWorker.ready
        const raw = Uint8Array.from(atob(key.json.publicKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw })
        const r = await call("POST", "/api/push/subscribe", { subscription: sub.toJSON(), minRisk: only.checked ? 70 : 0, kinds: pick.value() })
        say.textContent = r.ok ? "On: this device hears when something newly waits, even with the tab closed." : (r.json.error ?? "Not turned on.")
      } catch (e) {
        say.textContent =
          e && e.name === "SecurityError"
            ? "This browser does not trust this server's certificate yet, so it will not run the part that receives notifications. Download the root certificate on the Server page, trust it on this device, reload, and try again."
            : `This browser said no: ${e && e.message ? e.message : "it could not subscribe"}.`
      }
    },
  })
  const test = el("button", {
    class: "btn",
    text: "Send a test",
    onclick: async () => {
      const r = await call("POST", "/api/push/test")
      say.textContent = r.ok ? `Sent to ${r.json.sent} of ${r.json.of} device(s).` : (r.json.error ?? "Not sent.")
    },
  })
  panel.append(
    el("p", { class: "muted", text: "CNW tells this device of what you tick below, on the computers you see. A request says the computer, the tool, the project and the risk, never the command. Only this browser can read it." }),
    pick.node,
    el("label", { style: "display:flex;gap:8px;align-items:center" }, only, el("span", { text: "Of requests, only High and Severe" })),
    el("div", { class: "row-actions" }, turnOn, test),
    say,
  )
  return panel
}

/** Server: notification channels, each with its rule. A secret is never shown again; left blank, it is kept. */
async function channelsPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Notification channels" }))
  const r = await call("GET", "/api/channels")
  if (!r.ok) return panel.append(el("p", { class: "muted", text: r.json.error ?? "Not available." })), panel
  const say = el("p", { class: "muted", role: "status" })
  const kinds = {
    email: { name: "Email", fields: [["host", "SMTP server"], ["port", "Port (587 or 465)"], ["user", "Its user name (if it asks for one)"], ["from", "From address"], ["to", "To address"]], secret: "Its password" },
    ntfy: { name: "ntfy", fields: [["url", "The topic's address, https://..."]], secret: "An access token (if the topic has one)" },
    pushover: { name: "Pushover", fields: [["user", "Your user key"]], secret: "The application token" },
    telegram: { name: "Telegram", fields: [["chat", "The chat id, or @channel"]], secret: "The bot token" },
    webhook: { name: "Webhook", fields: [["url", "The address, https://..."]], secret: "A secret to sign each call with (optional)" },
  }
  const ruleText = (rule) => `${kindsText(rule.kinds)}; ${rule.minRisk ? (rule.minRisk >= 85 ? "Severe requests only" : "High and Severe requests") : "every request"}${rule.quiet ? `, quiet ${rule.quiet.from} to ${rule.quiet.to}` : ""}`
  panel.append(el("p", { class: "muted", text: "Besides notifications on your devices, CNW can tell a channel when something newly waits (the computer, the tool, the project and the risk, never the command), and of what else you choose: a session finished, a pull request, an error, a stalled session, a computer offline or out of date. No channel can point into this server's own network." }))
  for (const c of r.json.channels)
    panel.append(
      el(
        "div",
        { class: "row-actions", style: "align-items:center" },
        el("span", { style: "flex:1", text: `${kinds[c.kind]?.name ?? c.kind}${c.config.url ? ` (${new URL(c.config.url).hostname})` : c.config.to ? ` (${c.config.to})` : ""}: ${ruleText(c.rule)}${c.on ? "" : ", off"}` }),
        el("button", {
          class: "btn",
          text: "Test",
          onclick: async () => {
            const t = await call("POST", `/api/channels/${encodeURIComponent(c.id)}/test`)
            say.textContent = t.ok ? "Sent. Check that it arrived." : (t.json.error ?? "It did not send.")
          },
        }),
        el("button", {
          class: "btn danger",
          text: "Remove",
          onclick: async () => {
            if (!(await ask(`Remove the ${kinds[c.kind]?.name ?? c.kind} channel?`, "It stops being told anything.", "Remove it"))) return
            await call("DELETE", `/api/channels/${encodeURIComponent(c.id)}`)
            show()
          },
        }),
      ),
    )
  const kind = el("select", { "aria-label": "Kind of channel" })
  for (const [k, v] of Object.entries(kinds)) kind.append(el("option", { value: k, text: v.name }))
  const fields = el("div", { style: "display:grid;gap:12px" })
  const inputs = {}
  const draw = () => {
    fields.replaceChildren()
    for (const k of Object.keys(inputs)) delete inputs[k]
    const kd = kinds[kind.value]
    for (const [name, label] of kd.fields) {
      inputs[name] = el("input", { autocomplete: "off", autocapitalize: "none", spellcheck: "false" })
      fields.append(el("label", {}, el("span", { text: label }), inputs[name]))
    }
    inputs.secret = el("input", { type: "password", autocomplete: "new-password" })
    fields.append(el("label", {}, el("span", { text: kd.secret }), inputs.secret))
  }
  kind.addEventListener("change", draw)
  draw()
  const risk = el("select", { "aria-label": "Which requests" })
  for (const [v, t] of [["0", "Every request"], ["70", "High and Severe"], ["85", "Severe only"]]) risk.append(el("option", { value: v, text: t }))
  const chPick = kindPicker()
  const qFrom = el("input", { placeholder: "22:00", inputmode: "numeric", "aria-label": "Quiet from" })
  const qTo = el("input", { placeholder: "07:00", inputmode: "numeric", "aria-label": "Quiet until" })
  panel.append(
    el("h2", { text: "Add a channel" }),
    el("label", {}, el("span", { text: "Kind" }), kind),
    fields,
    chPick.node,
    el("label", {}, el("span", { text: "Which requests" }), risk),
    el("div", { class: "row-actions", style: "align-items:end" }, el("label", {}, el("span", { text: "Quiet from" }), qFrom), el("label", {}, el("span", { text: "until" }), qTo)),
    el("button", {
      class: "btn primary",
      text: "Add it",
      onclick: async () => {
        const body = { kind: kind.value, ...Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value])), rule: { minRisk: Number(risk.value), kinds: chPick.value(), ...(qFrom.value || qTo.value ? { quiet: { from: qFrom.value, to: qTo.value } } : {}) } }
        const a = await call("POST", "/api/channels", body)
        if (!a.ok) return void (say.textContent = a.json.error ?? "Not added.")
        show()
      },
    }),
    say,
  )
  return panel
}

/** O56, 7 (ADR 0033): Home Assistant over MQTT: counts and states only, published, never subscribed. */
/** O64: a pairing that never connected while a newer one of the same computer has is removed after these days. */
async function stalePanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Old pairings" }))
  const r = await call("GET", "/api/server/pairings")
  if (!r.ok) return panel.append(el("p", { class: "muted", text: r.json.error ?? "Not available." })), panel
  const on = el("input", { type: "checkbox", checked: r.json.on })
  const days = el("input", { value: String(r.json.days), inputmode: "numeric", "aria-label": "Days" })
  const say = el("p", { class: "muted", role: "status" })
  panel.append(
    el("p", {
      class: "muted",
      text: "A computer paired again leaves its old pairing behind. One that never connected, while a newer pairing of the same computer has, is removed by itself after the days here, and the removal is in the audit log.",
    }),
    el("label", { class: "kind" }, on, el("span", { text: "Remove old pairings by themselves" })),
    el("label", {}, el("span", { text: "After this many days" }), days),
    el(
      "div",
      { class: "row-actions" },
      el("button", {
        class: "btn primary",
        text: "Save",
        onclick: async () => {
          const d = await call("PUT", "/api/server/pairings", { on: on.checked, days: Number(days.value) })
          say.textContent = d.ok ? "Saved." : (d.json.error ?? "Not saved.")
        },
      }),
    ),
    say,
  )
  return panel
}

async function mqttPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Home Assistant (MQTT)" }))
  const r = await call("GET", "/api/mqtt")
  if (!r.ok) return panel.append(el("p", { class: "muted", text: r.json.error ?? "Not available." })), panel
  const v = r.json
  const say = el("p", { class: "muted", role: "status" })
  panel.append(
    el("p", {
      class: "muted",
      text: "Publishes counts and states to your MQTT broker for Home Assistant: how many requests wait, how many sessions work, and each computer online or not by its id, never a name. It listens to nothing, so nothing can be approved or started over MQTT.",
    }),
  )
  const host = el("input", { value: v.host ?? "", autocomplete: "off", autocapitalize: "none", spellcheck: "false", "aria-label": "Broker host", placeholder: "homeassistant.local" })
  const port = el("input", { value: v.port ? String(v.port) : "", inputmode: "numeric", "aria-label": "Port", placeholder: "8883" })
  const useTls = el("input", { type: "checkbox", checked: v.on ? v.tls : true })
  const prefix = el("input", { value: v.prefix ?? "codehouse", autocomplete: "off", "aria-label": "Topic prefix" })
  const user = el("input", { value: v.user ?? "", autocomplete: "off", "aria-label": "User" })
  const pass = el("input", { type: "password", autocomplete: "new-password", "aria-label": "Password", placeholder: v.passSet ? "Kept, sealed. Type to replace it." : "" })
  const save = async () => {
    const d = await call("PUT", "/api/mqtt", { host: host.value, port: port.value, tls: useTls.checked, prefix: prefix.value, user: user.value, ...(pass.value ? { pass: pass.value } : {}) })
    say.textContent = d.ok ? "Saved. It publishes at the next change." : (d.json.error ?? "Not saved.")
  }
  panel.append(
    el("label", {}, el("span", { text: "Broker host" }), host),
    el("div", { class: "row-actions", style: "align-items:end;flex-wrap:wrap" }, el("label", {}, el("span", { text: "Port" }), port), el("label", { class: "kind" }, useTls, el("span", { text: "TLS" }))),
    el("label", {}, el("span", { text: "Topic prefix" }), prefix),
    el("label", {}, el("span", { text: "User (if the broker asks)" }), user),
    el("label", {}, el("span", { text: "Password" }), pass),
    el(
      "div",
      { class: "row-actions" },
      el("button", { class: "btn primary", text: "Save", onclick: save }),
      v.on
        ? el("button", {
            class: "btn",
            text: "Test",
            onclick: async () => {
              const t = await call("POST", "/api/mqtt/test")
              say.textContent = t.ok ? "Published a test message. Check that it arrived." : (t.json.error ?? "It did not publish.")
            },
          })
        : null,
      v.on
        ? el("button", {
            class: "btn danger",
            text: "Switch off",
            onclick: async () => {
              await call("PUT", "/api/mqtt", { on: false })
              show()
            },
          })
        : null,
    ),
    say,
  )
  return panel
}

/** Sign-in: a forgotten password, by an emailed link when email is set up on the Server page. */
function forgotPanel() {
  const say = el("p", { class: "muted", role: "status" })
  const email = el("input", { type: "email", inputmode: "email", autocomplete: "username", "aria-label": "Your email" })
  const box = el("section", { class: "panel", hidden: true }, el("h2", { text: "Forgot your password?" }), el("label", {}, el("span", { text: "Your email" }), email))
  box.append(
    el("button", {
      class: "btn",
      text: "Email me a link",
      onclick: async () => {
        const r = await call("POST", "/api/password/forgot", { email: email.value })
        say.textContent = r.ok ? r.json.message : (r.json.error ?? "That did not work.")
      },
    }),
    el("p", { class: "muted", text: "This works when an owner has set up email on the Server page. Otherwise, an owner or admin can remove you and send a new invite." }),
    say,
  )
  const open = el("button", { class: "btn", text: "Forgot your password?", onclick: () => ((box.hidden = false), open.remove(), email.focus()) })
  return el("div", { style: "display:grid;gap:12px" }, open, box)
}

/** After the password, with a second factor: a code from the app, or a recovery code. */
function codeStep(ticket) {
  main.replaceChildren(
    form(
      "A code from your app",
      [["code", "The six-digit code, or a recovery code", "text", { inputmode: "numeric", autocomplete: "one-time-code", autocapitalize: "none", spellcheck: "false" }]],
      "Sign in",
      async (v) => {
        const r = await call("POST", "/api/login/totp", { ticket, code: v.code })
        if (!r.ok) return r.json.error ?? "That did not work."
        render()
      },
      "Open your authenticator app and type the code shown for Neighbourhood Watch. Lost your phone? A recovery code works once.",
    ),
  )
}

/**
 * You: change your password (owner, 11 Dec), with the one you have now and, with a second factor, a code from your app.
 * Every other device is signed out; this one stays signed in.
 */
function passwordPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Password" }))
  const say = el("p", { class: "muted", role: "status" })
  const current = el("input", { type: "password", autocomplete: "current-password", required: true })
  const next = el("input", { type: "password", autocomplete: "new-password", minlength: "12", required: true })
  const again = el("input", { type: "password", autocomplete: "new-password", minlength: "12", required: true })
  const code = me.totp ? el("input", { inputmode: "numeric", autocomplete: "one-time-code", required: true }) : null
  const f = el(
    "form",
    {},
    el("label", {}, el("span", { text: "Your password now" }), current),
    el("label", {}, el("span", { text: "New password (12 characters or more)" }), next),
    el("label", {}, el("span", { text: "New password again" }), again),
    code ? el("label", {}, el("span", { text: "A code from your app" }), code) : null,
    el("button", { class: "btn", type: "submit", text: "Change password" }),
  )
  f.addEventListener("submit", async (e) => {
    e.preventDefault()
    say.textContent = ""
    if (next.value.length < 12) return void (say.textContent = "A new password of 12 characters or more.")
    if (next.value !== again.value) return void (say.textContent = "The two new passwords are not the same.")
    const r = await call("POST", "/api/account/password", { current: current.value, password: next.value, ...(code ? { code: code.value } : {}) })
    if (!r.ok) return void (say.textContent = r.json.error ?? "Your password was not changed.")
    for (const i of [current, next, again, code]) if (i) i.value = ""
    say.textContent = "Changed. Every other device was signed out; this one stays signed in."
  })
  panel.append(el("p", { class: "muted", text: "Changing it signs out every other device signed in to your account." }), f, say)
  return panel
}

/** You: a second factor, set up from your authenticator app; on, it can be turned off with your password and a code. */
function totpPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Second factor" }))
  const say = el("p", { class: "muted", role: "status" })
  if (me.totp) {
    const pw = el("input", { type: "password", autocomplete: "current-password", "aria-label": "Your password" })
    const code = el("input", { inputmode: "numeric", autocomplete: "one-time-code", "aria-label": "A code from your app" })
    panel.append(
      el("p", { text: "On: signing in wants a code from your app after your password." }),
      el("label", {}, el("span", { text: "To turn it off: your password" }), pw),
      el("label", {}, el("span", { text: "and a code from your app" }), code),
      el("button", {
        class: "btn danger",
        text: "Turn it off",
        onclick: async () => {
          const r = await call("DELETE", "/api/totp", { password: pw.value, code: code.value })
          if (!r.ok) return void (say.textContent = r.json.error ?? "Not turned off.")
          await render()
          location.hash = "#you"
        },
      }),
      say,
    )
    return panel
  }
  panel.append(el("p", { class: "muted", text: "A six-digit code from an authenticator app (such as the one in your phone's passwords) after your password. It works at an IP address, where passkeys cannot." }))
  const setUp = el("button", {
    class: "btn",
    text: "Set up a second factor",
    onclick: async () => {
      const r = await call("POST", "/api/totp/start")
      if (!r.ok) return void (say.textContent = r.json.error ?? "Not available.")
      setUp.remove()
      const code = el("input", { inputmode: "numeric", autocomplete: "one-time-code", "aria-label": "The code your app shows" })
      panel.append(
        el("p", { text: "In your authenticator app, add an account with this key (or open the link on this phone):" }),
        el("p", { class: "code fp", text: r.json.key }),
        el("p", {}, el("a", { href: r.json.uri, text: "Add to an authenticator app on this device" })),
        el("label", {}, el("span", { text: "Then type the code it shows" }), code),
        el("button", {
          class: "btn primary",
          text: "Turn it on",
          onclick: async () => {
            const c = await call("POST", "/api/totp/confirm", { code: code.value })
            if (!c.ok) return void (say.textContent = c.json.error ?? "Not turned on.")
            me.totp = true
            panel.replaceChildren(
              el("h2", { text: "Second factor" }),
              el("p", { text: "On. Keep these recovery codes somewhere safe: each signs you in once if you lose your phone, and they are not shown again." }),
              el("p", { class: "code fp", text: c.json.recovery.join("  ") }),
            )
          },
        }),
      )
    },
  })
  panel.append(setUp, say)
  return panel
}

/** You: where you are signed in, each with Sign out. */
/** O56, 3: get the update ready on a computer (it switches when someone there chooses), or update and restart it now. */
function updateActions(c) {
  const say = el("span", { class: "muted", role: "status" })
  const go = async (now) => {
    if (now && !(await ask(`Update ${c.label} now?`, "Codehouse there restarts, and its sessions stop until it is back.", "Update and restart"))) return
    say.textContent = "Asking it..."
    const r = await call("POST", `/api/computers/${encodeURIComponent(c.id)}/update`, { now })
    say.textContent = r.ok ? r.json.sent : (r.json.error ?? "It did not take the update.")
  }
  return el(
    "div",
    { class: "row-actions update-actions" },
    el("button", { class: "btn", text: "Get the update ready", onclick: () => go(false) }),
    el("button", { class: "btn", text: "Update and restart now", onclick: () => go(true) }),
    say,
  )
}

/** O56 (ADR 0032): personal API tokens. Read opens the board, usage, activity and budgets as you; metrics opens /metrics. */
async function tokensPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "API tokens" }))
  const say = el("p", { class: "muted", role: "status" })
  const shown = el("p", { class: "mono", hidden: true })
  panel.append(el("p", { class: "muted", text: "For a script or a dashboard: a token reads the board, usage, activity and budgets as you (read), or the counts at /metrics (metrics). None can answer, change or pair anything. It is shown once." }))
  const r = await call("GET", "/api/tokens")
  for (const t of r.json.tokens ?? [])
    panel.append(
      el(
        "div",
        { class: "row-actions", style: "align-items:center" },
        el("span", { style: "flex:1", text: `${t.name} (${t.scopes.join(", ")}), made ${when(t.created)}${t.lastUsed ? `, last used ${when(t.lastUsed)}` : ", not used yet"}` }),
        el("button", {
          class: "btn danger",
          text: "Remove",
          "aria-label": `Remove the token ${t.name}`,
          onclick: async () => {
            await call("DELETE", `/api/tokens/${encodeURIComponent(t.id)}`)
            show()
          },
        }),
      ),
    )
  const name = el("input", { autocomplete: "off", "aria-label": "Token name", placeholder: "Grafana" })
  const read = el("input", { type: "checkbox", checked: true })
  const metrics = el("input", { type: "checkbox" })
  panel.append(
    el("div", { class: "row-actions", style: "align-items:end;flex-wrap:wrap" },
      el("label", {}, el("span", { text: "Name" }), name),
      el("label", { class: "kind" }, read, el("span", { text: "Read" })),
      el("label", { class: "kind" }, metrics, el("span", { text: "Metrics" })),
      el("button", {
        class: "btn primary",
        text: "Make a token",
        onclick: async () => {
          const scopes = [read.checked ? "read" : "", metrics.checked ? "metrics" : ""].filter(Boolean)
          const m = await call("POST", "/api/tokens", { name: name.value, scopes })
          if (!m.ok) return void (say.textContent = m.json.error ?? "Not made.")
          shown.hidden = false
          shown.textContent = m.json.secret
          say.textContent = "Copy it now: it is not shown again."
        },
      }),
    ),
    shown,
    say,
  )
  return panel
}

async function devicesPanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "Signed-in devices" }))
  const r = await call("GET", "/api/devices")
  for (const d of r.json.devices ?? [])
    panel.append(
      el(
        "div",
        { class: "row-actions", style: "align-items:center" },
        el("span", { style: "flex:1", text: `${deviceName(d.ua)}${d.ip ? ` from ${d.ip}` : ""}, since ${when(d.created)}${d.current ? " (this one)" : ""}` }),
        d.current
          ? null
          : el("button", {
              class: "btn",
              text: "Sign out",
              onclick: async () => {
                await call("DELETE", `/api/devices/${encodeURIComponent(d.id)}`)
                show()
              },
            }),
      ),
    )
  // O56, 3: every device at once, this one included.
  panel.append(
    el("button", {
      class: "btn danger",
      text: "Sign out everywhere",
      onclick: async () => {
        if (!(await ask("Sign out on every device?", "Every device signed in as you is signed out at once, this one too.", "Sign out everywhere"))) return
        await call("POST", `/api/people/${encodeURIComponent(me.user)}/signout`)
        location.reload()
      },
    }),
  )
  return panel
}

/** Server: people, for an owner or an admin. An invite is a link to copy and send; it works once, for seven days. */
async function peoplePanel() {
  const panel = el("section", { class: "panel" }, el("h2", { text: "People" }))
  const r = await call("GET", "/api/people")
  if (!r.ok) return panel.append(el("p", { class: "muted", text: r.json.error ?? "Not available." })), panel
  const roles = [
    ["owner", "Owner: everything"],
    ["admin", "Admin: the server and people, not owners"],
    ["approver", "Approver: answers what waits"],
    ["viewer", "Viewer: looks only"],
  ]
  const say = el("p", { class: "muted", role: "status" })
  for (const p of r.json.people) {
    const sel = el("select", { "aria-label": `Role for ${p.email ?? p.name}` })
    for (const [v, t] of roles) {
      const o = el("option", { value: v, text: t })
      if (v === p.role) o.selected = true
      sel.append(o)
    }
    sel.addEventListener("change", async () => {
      const c = await call("PATCH", `/api/people/${encodeURIComponent(p.name)}`, { role: sel.value })
      say.textContent = c.ok ? `${p.email ?? p.name} is now ${sel.value}.` : (c.json.error ?? "Not changed.")
      if (!c.ok) sel.value = p.role
    })
    panel.append(
      el(
        "div",
        { class: "row-actions", style: "align-items:center" },
        el("span", { style: "flex:1", text: `${p.email ?? p.name}${p.computers ? `, ${p.computers.length} computer(s)` : ""}${p.totp ? ", second factor on" : ""}` }),
        sel,
        p.name === me.user
          ? null
          : el("button", {
              class: "btn",
              text: "Sign out everywhere",
              onclick: async () => {
                if (!(await ask(`Sign ${p.email ?? p.name} out everywhere?`, "Every device they are signed in on is signed out at once. They can sign in again.", "Sign them out"))) return
                const d = await call("POST", `/api/people/${encodeURIComponent(p.name)}/signout`)
                say.textContent = d.ok ? `${p.email ?? p.name} is signed out everywhere.` : (d.json.error ?? "Not signed out.")
              },
            }),
        p.name === me.user
          ? null
          : el("button", {
              class: "btn danger",
              text: "Remove",
              onclick: async () => {
                if (!(await ask(`Remove ${p.email ?? p.name}?`, "They are signed out everywhere at once, and need a new invite to come back.", "Remove them"))) return
                const d = await call("DELETE", `/api/people/${encodeURIComponent(p.name)}`)
                if (!d.ok) return void (say.textContent = d.json.error ?? "Not removed.")
                show()
              },
            }),
      ),
    )
  }
  // Review, 19 Dec (CNW 12): invites not yet used, each with Cancel.
  if (r.json.invites?.length) {
    panel.append(el("h2", { text: "Invites not yet used" }))
    for (const i of r.json.invites)
      panel.append(
        el(
          "div",
          { class: "row-actions", style: "align-items:center" },
          el("span", { style: "flex:1", text: `${i.email} as ${i.role}, until ${day(i.expires)}` }),
          el("button", {
            class: "btn",
            text: "Cancel invite",
            "aria-label": `Cancel the invite for ${i.email}`,
            onclick: async () => {
              if (!(await ask(`Cancel the invite for ${i.email}?`, "Its link stops working at once. You can invite them again later.", "Cancel invite"))) return
              const d = await call("POST", "/api/people/invite/cancel", { email: i.email })
              if (!d.ok) return void (say.textContent = d.json.error ?? "Not cancelled.")
              show()
            },
          }),
        ),
      )
  }
  const email = el("input", { type: "email", inputmode: "email", autocomplete: "off", "aria-label": "Their email" })
  const role = el("select", { "aria-label": "Their role" })
  for (const [v, t] of roles.slice(1)) role.append(el("option", { value: v, text: t }))
  if (me.role === "owner") role.prepend(el("option", { value: "owner", text: roles[0][1] }))
  role.value = "approver"
  const link = el("p", { class: "mono" })
  panel.append(
    el("h2", { text: "Invite someone" }),
    el("label", {}, el("span", { text: "Their email" }), email),
    el("label", {}, el("span", { text: "Their role" }), role),
    el("button", {
      class: "btn primary",
      text: "Make an invite link",
      onclick: async () => {
        const c = await call("POST", "/api/people/invite", { email: email.value, role: role.value })
        if (!c.ok) return void (say.textContent = c.json.error ?? "No invite was made.")
        link.textContent = c.json.link
        say.textContent = "Send them this link. It works once, until " + day(c.json.expires) + "."
      },
    }),
    link,
    say,
  )
  return panel
}

signout.addEventListener("click", async () => {
  // What this device kept for a quick reopen (the board, each computer's sessions) goes with the sign-in.
  try {
    for (const k of Object.keys(localStorage)) if (k === BOARD_KEY || k.startsWith("cnw.sessions.")) localStorage.removeItem(k)
  } catch {
    // nothing kept, or storage refused
  }
  await call("POST", "/api/logout")
  csrf = ""
  sessionStorage.removeItem("cnw.csrf")
  seen = undefined
  render()
})

render()
