// Codehouse Neighbourhood Watch's service worker: shows a push as a notification (Web Push, for a closed tab or a
// locked phone), and opens what it is about when it is tapped. It caches nothing and runs no other code.
//
// O56, 2b: a request newly waiting may carry Approve (under High) and Deny. Each button sends its single-use code to
// this server, which knows what the code answers; nothing else from the notification is trusted.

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
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "Something waits for you.",
      tag: typeof data.tag === "string" ? data.tag : "cnw",
      // The Codehouse mark, served with the interface at /app/.
      icon: "/app/favicon-32.png",
      ...(actions.length ? { actions, requireInteraction: true } : {}),
      data: { url: safeUrl(data.url), codes: { allow: codes.allow, deny: codes.deny } },
    }),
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
  await self.registration.showNotification("Neighbourhood Watch", { body: text, tag: `${tag}/done`, icon: "/app/favicon-32.png", silent: true })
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
