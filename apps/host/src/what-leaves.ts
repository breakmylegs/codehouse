/**
 * From the UX audit's persona review (18 Dec; personas 18, 3): one place that says what leaves this computer, where to,
 * and whether it is on, in words. Worked out from the settings as they are, so it cannot drift from them; it changes
 * nothing, and each line says where it is changed.
 */
import type { FastifyInstance } from "fastify"
import type { GatehouseConfig } from "@gatehouse/shared/node"

export interface Outbound {
  id: string
  name: string
  on: boolean
  /** What goes, in words. */
  sends: string
  /** Where to: a host name, or a kind of place. */
  to: string
  /** Where it is changed in Settings, or why it cannot be switched off. */
  change: string
}

const host = (url: string | undefined) => {
  try {
    return url ? new URL(url).host : undefined
  } catch {
    return undefined
  }
}

export function whatLeaves(o: {
  config: GatehouseConfig
  cnw?: { paired: boolean; on: boolean }
  phoneDevices?: number
}): Outbound[] {
  const c = o.config as GatehouseConfig & {
    push?: { ntfy?: { enabled?: boolean; server?: string; anyRisk?: boolean }; slack?: { enabled?: boolean } }
    localRelay?: { enabled?: boolean; publicUrl?: string }
    updates?: { checkEveryMinutes?: number; downloadInBackground?: boolean }
    telemetry?: { file?: boolean; endpoint?: string }
    providers?: { multi?: { enabled?: boolean }; local?: { url?: string } }
  }
  const out: Outbound[] = [
    {
      id: "claude",
      name: "Claude",
      on: true,
      sends: "What you write, the files Claude reads and what its commands print, to answer you. Codehouse sends no key or token of its own.",
      to: "Anthropic, through Claude Code, on your organisation's plan",
      change: "Always on while a session runs: it is how Claude works.",
    },
    {
      id: "ntfy",
      name: "Phone notifications (ntfy)",
      on: c.push?.ntfy?.enabled === true,
      sends: "For each request waiting on you: the project, the tool, its risk and a short summary, with secrets taken out first.",
      to: host(c.push?.ntfy?.server) ?? "an ntfy server",
      change: "Settings, Phone and notifications.",
    },
    {
      id: "slack",
      name: "Slack",
      on: c.push?.slack?.enabled === true,
      sends: "The same as ntfy: the project, the tool, its risk and a short summary, with secrets taken out first.",
      to: "slack.com, to the channel you chose",
      change: "Settings, Phone and notifications.",
    },
    {
      id: "phone",
      name: "Phone app",
      on: c.localRelay?.enabled === true || (o.phoneDevices ?? 0) > 0,
      sends: "Requests and, if you look, sessions: sealed end to end, so the relay in between only ever holds what it cannot read.",
      to: host(c.localRelay?.publicUrl) ?? "the relay your phone is paired through",
      change: "Phone and notifications (pairing), Settings, Phone and notifications.",
    },
    {
      id: "cnw",
      name: "Neighbourhood Watch",
      on: o.cnw?.paired === true && o.cnw.on === true,
      sends: "This computer's sessions, their state and what waits on you, for your board; and what you send it to do.",
      to: "your Neighbourhood Watch server",
      change: "Settings, Phone and notifications.",
    },
    {
      id: "updates",
      name: "Updates",
      on: true,
      sends: `A look for a new version every ${c.updates?.checkEveryMinutes ?? 30} minutes${c.updates?.downloadInBackground === false ? "" : ", and its download when there is one"}. Nothing about you or your work.`,
      to: "github.com",
      change: "Settings, Updates (how often).",
    },
    {
      id: "local-models",
      name: "Local models",
      on: c.providers?.multi?.enabled === true && !!c.providers.local,
      sends: "Nothing while they run: the model is on this computer. A model you choose to download comes from Ollama's library.",
      to: "this computer; registry.ollama.ai for downloads",
      change: "Settings, Models.",
    },
    {
      id: "github",
      name: "GitHub connector",
      on: (c as { forges?: { github?: boolean } }).forges?.github === true,
      sends: "Requests to read the pull requests and checks of the repository a session works in, through the gh command line with its own sign-in. It only reads.",
      to: "github.com",
      change: "Settings, Connectors, GitHub.",
    },
    {
      id: "1password",
      name: "1Password connector",
      on: (c as { onePassword?: boolean }).onePassword === true,
      sends: "Requests for the secrets your settings name by reference (op://...), through 1Password's op command; the value is never stored.",
      to: "your 1Password account",
      change: "Settings, Connectors, 1Password.",
    },
    {
      id: "telemetry",
      name: "Telemetry",
      on: c.telemetry?.file === true || !!c.telemetry?.endpoint,
      sends: "Decisions as traces, never prompts, commands, paths or names.",
      to: "this computer only (a file, or a collector on 127.0.0.1)",
      change: "Settings, Developer.",
    },
  ]
  return out
}

export function registerWhatLeavesRoutes(
  app: FastifyInstance,
  ctx: { config: () => GatehouseConfig; cnw?: () => { paired: boolean; on: boolean }; phoneDevices?: () => number },
): void {
  app.get("/api/what-leaves", async () => ({
    items: whatLeaves({
      config: ctx.config(),
      ...(ctx.cnw ? { cnw: ctx.cnw() } : {}),
      ...(ctx.phoneDevices ? { phoneDevices: ctx.phoneDevices() } : {}),
    }),
  }))
}
