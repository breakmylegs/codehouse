import { Command } from "cmdk"
import { commandFor } from "../lib/shortcuts"
import { useShortcuts } from "../lib/useShortcuts"
import { useEffect, useRef, useState } from "react"
import { api } from "../lib/api"
import { type AppCommand, buildCommands, paletteScore, rankCommands } from "../lib/commands"
import { openConversation } from "../lib/redo"
import { keyLabel } from "../lib/platform-mac" // Mac fork
import { readHideEnded } from "../lib/rail"
import { searchSaid, sessionKeywords } from "../lib/sessionSearch"
import { askAudit, understand, type PlainIntent } from "../lib/plainRequest"
import { send, usePending, useSessionList, useStore } from "../store"
import { EmptyState } from "./EmptyState"

/**
 * Ctrl+K: jump to a page, a session or a waiting request, or do what the menus do, all from the one list in
 * `lib/commands.ts`. The page you are on comes first. It only moves you around and changes how Codehouse looks. It has no
 * allow, deny or kill action on purpose: a decision always happens on the card, with its own safeguards.
 */
/** The palette's main groups, the best match first while you type; as listed when the box is empty. */
function groupsInOrder(query: string, blocks: Array<{ key: string; values: string[]; node: React.ReactNode }>): React.ReactNode[] {
  if (!query.trim()) return blocks.map((b) => b.node)
  const best = (b: (typeof blocks)[number]) => Math.max(0, ...b.values.map((v) => paletteScore(v, query)))
  return blocks
    .map((b, i) => ({ b, i, score: best(b) }))
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .map((x) => x.b.node)
}

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const back = useRef<HTMLElement | null>(null)
  const route = useStore((s) => s.route)
  const setRoute = useStore((s) => s.setRoute)
  const selectSession = useStore((s) => s.selectSession)
  const selectRequest = useStore((s) => s.selectRequest)
  const theme = useStore((s) => s.theme)
  const themeFollows = useStore((s) => s.themeFollows)
  const setTheme = useStore((s) => s.setTheme)
  const followSystem = useStore((s) => s.followSystem)
  const barFolded = useStore((s) => s.barFolded)
  const setBarFolded = useStore((s) => s.setBarFolded)
  const helpOpen = useStore((s) => s.helpOpen)
  const setHelpOpen = useStore((s) => s.setHelpOpen)
  const sessions = useSessionList()
  const openImported = useStore((s) => s.openImported)
  const pending = usePending()
  const [query, setQuery] = useState("")
  const hits = useChatSearch(open ? query : "")
  // T-030: what was said in the sessions open here, and each session's title, branch and pull requests.
  const transcripts = useStore((s) => s.transcripts)

  const keys = useShortcuts().keys
  const keysRef = useRef(keys)
  keysRef.current = keys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // T-071: Ctrl+K unless you gave it another key; Ctrl+Shift+K is the kill switch's question, never the palette.
      if (commandFor(e, keysRef.current) === "palette") {
        e.preventDefault()
        back.current = document.activeElement as HTMLElement | null
        setOpen((o) => !o)
      }
    }
    // The sidebar's Search opens it too.
    const fromButton = () => {
      back.current = document.activeElement as HTMLElement | null
      setOpen(true)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("codeh:palette", fromButton)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("codeh:palette", fromButton)
    }
  }, [])

  const close = () => {
    setOpen(false)
    setQuery("")
    back.current?.focus?.()
  }
  const run = (fn: () => void) => () => {
    fn()
    setOpen(false)
    setQuery("")
  }

  if (!open) return null
  const all = rankCommands(
    buildCommands({
      theme,
      themeFollows,
      hideEnded: readHideEnded(),
      barFolded,
      setBarFolded,
      go: setRoute,
      setTheme,
      followSystem,
      toggleHelp: () => setHelpOpen(!helpOpen),
      fire: (event) => window.dispatchEvent(new Event(event)),
    }),
    route,
  )
  const said = searchSaid(transcripts, query)
  const titleOfId = (id: string) => {
    const s = sessions.find((x) => x.id === id)
    return s ? (s.title ?? s.project) : "A session"
  }
  const here = all.filter((c) => c.page === route)
  const rest = all.filter((c) => c.page !== route)
  // E-046: a plain request, said back as what it will do; done only when you choose it.
  const meant = understand(query, { sessions })
  const doIt = (i: PlainIntent) => {
    if (i.kind === "pause") for (const id of i.sessionIds) void send({ type: "interrupt", sessionId: id })
    else if (i.kind === "audit") {
      askAudit({ filter: i.filter, say: i.say.replace(/, in the audit log$/, "") })
      setRoute("audit")
    } else if (i.kind === "go") setRoute(i.route)
    else if (i.kind === "next") {
      const first = pending[0]
      if (first) selectRequest(first.request.id)
      setRoute("approvals")
    } else if (i.kind === "theme") setTheme(i.theme)
    else useStore.getState().openFolder(i.folder)
  }
  const commandItems = (list: AppCommand[]) =>
    list.map((c) => (
      <Item key={c.id} value={`${c.label} ${c.keywords ?? ""}`} onSelect={run(c.run)} keys={c.keys}>
        {c.label}
      </Item>
    ))
  return (
    <div
      className="fixed inset-0 z-40 grid place-items-start justify-center bg-black/30 pt-[15vh]"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <Command
        label="Command palette"
        aria-label="Command palette"
        filter={paletteScore}
        role="dialog"
        aria-modal="true"
        className="panel w-[560px] max-w-[92vw] overflow-hidden"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault()
            close()
          }
        }}
      >
        <Command.Input
          autoFocus
          value={query}
          onValueChange={setQuery}
          placeholder="Go to a page, session or waiting request, or run a command"
          className="field w-full !rounded-none !border-0 !border-b !border-line"
        />
        <Command.List className="max-h-80 overflow-auto p-1">
          <Command.Empty className="text-mut">
            <EmptyState picture="empty-search">
              <p className="m-0">Nothing matches.</p>
            </EmptyState>
          </Command.Empty>
          {meant ? (
            <Command.Group heading="Your request" className="text-[13px] text-mut" forceMount>
              {"error" in meant ? (
                <Command.Item value={query} disabled forceMount className="rounded px-2 py-1.5 text-[14px] text-mut">
                  {meant.error}
                </Command.Item>
              ) : (
                <Item value={query} onSelect={run(() => doIt(meant))} forceMount>
                  {meant.say}
                </Item>
              )}
            </Command.Group>
          ) : null}
          {
            // Persona round, 20 Dec: while you type, the group with the best match comes first. cmdk 1.1.1 sorts items
            // within a group but never reorders the groups (it looks a group up by its id, the element carries its
            // heading), so On this page stayed first and "Board" opened "Hide settings under the prompt box".
            groupsInOrder(query, [
              {
                key: "pending",
                values: pending.slice(0, 50).map((p) => `request ${p.request.project} ${p.request.toolName} ${p.request.id}`),
                node:
                  pending.length > 0 ? (
                    <Command.Group key="pending" heading="Waiting on you" className="text-[13px] text-mut">
                      {pending.slice(0, 50).map((p) => (
                        <Item
                          key={p.request.id}
                          value={`request ${p.request.project} ${p.request.toolName} ${p.request.id}`}
                          onSelect={run(() => {
                            selectRequest(p.request.id)
                            setRoute("approvals")
                          })}
                        >
                          {p.request.project}:{" "}
                          {p.request.kind === "permission" ? p.request.toolName : p.request.kind} (risk{" "}
                          {p.request.verdict.risk})
                        </Item>
                      ))}
                    </Command.Group>
                  ) : null,
              },
              {
                key: "here",
                values: here.map((c) => `${c.label} ${c.keywords ?? ""}`),
                node:
                  here.length > 0 ? (
                    <Command.Group key="here" heading="On this page" className="text-[13px] text-mut">
                      {commandItems(here)}
                    </Command.Group>
                  ) : null,
              },
              {
                key: "pages",
                values: rest.filter((c) => c.group === "Pages").map((c) => `${c.label} ${c.keywords ?? ""}`),
                node: (
                  <Command.Group key="pages" heading="Pages" className="text-[13px] text-mut">
                    {commandItems(rest.filter((c) => c.group === "Pages"))}
                  </Command.Group>
                ),
              },
              {
                key: "sessions",
                values: sessions.slice(0, 50).map((x) => sessionKeywords(x, transcripts[x.id]?.items)),
                node:
                  sessions.length > 0 ? (
                    <Command.Group key="sessions" heading="Sessions" className="text-[13px] text-mut">
                      {sessions.slice(0, 50).map((x) => (
                        <Item
                          key={x.id}
                          value={sessionKeywords(x, transcripts[x.id]?.items)}
                          onSelect={run(() => {
                            selectSession(x.id)
                            setRoute("workspace")
                          })}
                        >
                          {x.title ?? x.project} ({x.state}){x.worktree ? ` on ${x.worktree.branch}` : ""}
                        </Item>
                      ))}
                    </Command.Group>
                  ) : null,
              },
            ])
          }
          {said.length > 0 ? (
            // T-030: the words you typed are in each value, so the list's own filter keeps them.
            <Command.Group heading="Said in sessions" className="text-[13px] text-mut">
              {said.map((h) => (
                <Item
                  key={`${h.sessionId}:${h.itemId}`}
                  value={`said ${h.sessionId} ${h.itemId} ${query}`}
                  onSelect={run(() => {
                    selectSession(h.sessionId)
                    setRoute("workspace")
                  })}
                >
                  <span className="grid">
                    <span>
                      {titleOfId(h.sessionId)}: {h.who === "you" ? "you" : "Claude"}
                    </span>
                    <span className="text-[12px] font-normal text-mut">{h.snippet}</span>
                  </span>
                </Item>
              ))}
            </Command.Group>
          ) : null}
          {(
            [
              ["In your chats", hits.filter((h) => h.kind !== "imported")],
              ["From claude.ai", hits.filter((h) => h.kind === "imported")],
            ] as const
          ).map(([heading, list]) =>
            list.length > 0 ? (
              // CH-03 and CH-05: what was said in your chats and in those imported from claude.ai, listed apart. The
              // words you typed are in each value so the list's own filter keeps them.
              <Command.Group key={heading} heading={heading} className="text-[13px] text-mut">
                {list.map((h) => (
                  <Item
                    key={h.messageId}
                    value={`chat-hit ${h.messageId} ${query} ${h.title}`}
                    onSelect={run(() =>
                      h.kind === "imported"
                        ? openImported(h.conversationId)
                        : void openConversation(h.conversationId),
                    )}
                  >
                    <span className="grid">
                      <span>{h.title || "Untitled chat"}</span>
                      <span className="text-[12px] font-normal text-mut">{h.snippet}</span>
                    </span>
                  </Item>
                ))}
              </Command.Group>
            ) : null,
          )}
          <Command.Group heading="Commands" className="text-[13px] text-mut">
            {commandItems(rest.filter((c) => c.group === "Actions"))}
          </Command.Group>
        </Command.List>
        <p className="m-0 border-t border-line px-3 py-1.5 text-[13px] text-mut">
          <kbd>{keyLabel("Enter")}</kbd> opens, <kbd>Esc</kbd> closes,{" "}
          <kbd>{keyLabel("Ctrl /")}</kbd> lists the keys. Decisions are made on the card, not here.
        </p>
      </Command>
    </div>
  )
}

interface ChatHit {
  conversationId: string
  messageId: string
  title: string
  snippet: string
  /** native, fork or imported (CH-05). */
  kind?: string
}

/** Searches your chats as you type, from two letters, a moment after you stop. */
function useChatSearch(query: string): ChatHit[] {
  const [hits, setHits] = useState<ChatHit[]>([])
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setHits([])
      return
    }
    let live = true
    const timer = setTimeout(() => {
      void api<{ hits: ChatHit[] }>("GET", `/api/chat/search?q=${encodeURIComponent(q)}`).then(
        (r) => {
          if (live) setHits(r.ok && r.data ? r.data.hits.slice(0, 20) : [])
        },
      )
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query])
  return hits
}

function Item({
  value,
  onSelect,
  keys,
  children,
  forceMount,
}: {
  value: string
  onSelect: () => void
  keys?: string | undefined
  children: React.ReactNode
  /** E-046: shown whatever the list's own filter thinks of it. */
  forceMount?: boolean
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      {...(forceMount ? { forceMount: true } : {})}
      className="flex cursor-pointer items-center justify-between gap-3 rounded px-3 py-1.5 text-tx data-[selected=true]:bg-s2 data-[selected=true]:font-semibold"
    >
      <span>{children}</span>
      {keys ? <kbd className="text-[12px]">{keyLabel(keys)}</kbd> : null}
    </Command.Item>
  )
}
