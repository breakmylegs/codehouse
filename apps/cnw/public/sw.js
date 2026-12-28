// Codehouse Neighbourhood Watch's service worker: shows a push as a notification (Web Push, for a closed tab or a
// locked phone), and opens what it is about when it is tapped. It caches nothing and runs no other code.
//
// O56, 2b: a request newly waiting may carry Approve (under High) and Deny. Each button sends its single-use code to
// this server, which knows what the code answers; nothing else from the notification is trusted.
//
// Owner, 27 Dec (CNW as a Home Screen app): a push also sets the number on the app's icon, and opening the app with no
// connection shows a page that says so, written here, rather than the phone's blank error. Still nothing is kept.

const OFFLINE = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Neighbourhood Watch</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#14161c;color:#e8eaf0;font:16px/1.5 system-ui,sans-serif;padding:24px;box-sizing:border-box;text-align:center}button{font:inherit;padding:10px 18px;border-radius:8px;border:1px solid #3a4152;background:#232836;color:inherit;min-height:44px}</style></head><body><main><h1 style="font-size:20px">You are offline</h1><p>Neighbourhood Watch needs a connection to show your computers. Nothing waiting is lost: it is still there when you are back.</p><button onclick="location.reload()">Try again</button></main></body></html>`

self.addEventListener("install", () => self.skipWaiting())
// R-284: the page's Update button, for a newer worker still waiting (it normally takes over at once, above).
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "skip-waiting") self.skipWaiting()
})
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()))

// Only the app's own pages, and only when the network fails: every request still goes to the server as before.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate" || new URL(event.request.url).origin !== self.location.origin) return
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE, { headers: { "content-type": "text/html; charset=utf-8" } })))
})

/** The number on the app's icon, where the phone or browser shows one. */
function badge(n) {
  const nav = self.navigator
  if (!nav || typeof nav.setAppBadge !== "function") return Promise.resolve()
  return (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => undefined)
}

/** Where a notification may open: a path on this server, or a pull request's https address (ADR 0024's check). */
function safeUrl(u) {
  if (typeof u !== "string") return "/#inbox"
  if (/^\/(?![/\\])/.test(u)) return u
  if (/^https:\/\/[^\s"<>]+\/pull\/\d+$/.test(u)) return u
  return "/#inbox"
}

self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const title = typeof data.title === "string" ? data.title : "Neighbourhood Watch"
  const codes = data.codes && typeof data.codes === "object" ? data.codes : {}
  const actions = Array.isArray(data.actions)
    ? data.actions.filter((a) => a && (a.action === "allow" || a.action === "deny") && typeof codes[a.action] === "string").map((a) => ({ action: a.action, title: a.action === "allow" ? "Approve" : "Deny" }))
    : []
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body: typeof data.body === "string" ? data.body : "Something waits for you.",
        tag: typeof data.tag === "string" ? data.tag : "cnw",
        // The Codehouse mark.
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        ...(actions.length ? { actions, requireInteraction: true } : {}),
        data: { url: safeUrl(data.url), codes: { allow: codes.allow, deny: codes.deny } },
      }),
      Number.isInteger(data.badge) && data.badge >= 0 ? badge(data.badge) : Promise.resolve(),
    ]),
  )
})

/** Sends one button's code; says what happened in a quiet notification of its own. */
async function act(action, code, tag) {
  let text
  try {
    const r = await fetch("/api/push/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) })
    const j = await r.json().catch(() => ({}))
    text = r.ok ? j.sent || (action === "allow" ? "Approved." : "Denied.") : j.error || "It did not go through. Open Neighbourhood Watch to answer."
  } catch {
    text = "This device is offline, so nothing was sent. Open Neighbourhood Watch to answer."
  }
  await self.registration.showNotification("Neighbourhood Watch", { body: text, tag: `${tag}/done`, icon: "/icons/icon-192.png", silent: true })
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const d = event.notification.data || {}
  if ((event.action === "allow" || event.action === "deny") && d.codes && typeof d.codes[event.action] === "string") {
    event.waitUntil(act(event.action, d.codes[event.action], event.notification.tag))
    return
  }
  const url = safeUrl(d.url)
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((tabs) => {
      if (url.startsWith("/")) for (const t of tabs) if (new URL(t.url).origin === self.location.origin) return t.navigate(url).then((c) => c && c.focus())
      return self.clients.openWindow(url)
    }),
  )
})
