import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import { useEffect, useMemo, useRef, useState } from "react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { chatName } from "../lib/chatName"
import { LINK_PARTS } from "../lib/links"
import { emptyTranscript } from "../lib/transcript"
import { titleOf } from "../lib/sessionActions"
import { accountForNew, send, useSessionList, useStore } from "../store"
import { START_WAIT_MS } from "../surfaces/Sessions"
import { getSendKey, sends } from "../lib/sendKey"

/**
 * Owner, 11 Dec: "Instead of ask about the code being a completely separate section it should be an option along the
 * top for every code session. The chat will pop out on the right hand pane." The Ask button on a code session's bar
 * opens this: the questions asked about this session, a box for a new one, and the chosen question's conversation with
 * a box to carry it on. Each question is still an Ask about code chat (owner, 6 Nov): its own session in Plan mode that
 * reads this session's files and what was said in it, never changes anything, and leaves this session undisturbed.
 */
export function AskPane({ session }: { session: SessionInfo }) {
  const all = useSessionList()
  const questions = useMemo(
    () =>
      all
        .filter((s) => s.kind === "chat" && s.about?.id === session.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [all, session.id],
  )
  const [chosen, setChosen] = useState<string>()
  const open = chosen ? questions.find((q) => q.id === chosen) : undefined
  const canAsk = session.state !== "ended" && session.state !== "error" && !session.local
  return (
    <section aria-label={`Ask about ${titleOf(session)}`} className="grid min-w-0 gap-3 [&>*]:min-w-0">
      {open ? (
        <AskThread chat={open} onBack={() => setChosen(undefined)} />
      ) : (
        <>
          <p className="m-0 text-[13px] text-mut">
            Ask about this session and its code without interrupting it. Claude reads its files and what was said in
            it, and never changes anything.
          </p>
          {canAsk ? (
            <NewQuestion session={session} onStarted={setChosen} />
          ) : (
            <p className="m-0 text-[13px] text-mut">This session is not open, so a new question cannot read it.</p>
          )}
          <h3 className="m-0 text-[13px] font-semibold">Questions about this session</h3>
          {questions.length === 0 ? (
            <p className="m-0 text-[13px] text-mut">None yet.</p>
          ) : (
            <ul className="m-0 grid min-w-0 list-none gap-1 p-0">
              {questions.map((q) => (
                <li key={q.id} className="min-w-0">
                  <button type="button" className="btn w-full min-w-0 overflow-hidden !justify-start !text-left !text-[13px]" onClick={() => setChosen(q.id)}>
                    <span className="min-w-0 flex-1 truncate">{titleOf(q)}</span>
                    <span className="shrink-0 text-[12px] text-mut">{q.state === "running" ? "Answering" : q.state === "ended" ? "Ended" : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

function NewQuestion({ session, onStarted }: { session: SessionInfo; onStarted: (id: string) => void }) {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  async function ask(e: React.FormEvent) {
    e.preventDefault()
    const said = text.trim()
    if (!said || busy) return
    setBusy(true)
    setError(undefined)
    const r = await send(
      {
        type: "create_session",
        // The Host gives a chat a folder of its own and keeps it in Plan mode whatever is sent.
        cwd: "chat",
        kind: "chat",
        title: chatName(said),
        mode: "plan",
        ...accountForNew(),
        about: session.id,
      },
      START_WAIT_MS,
    )
    setBusy(false)
    if (!r.ok) {
      setError(r.error?.code === "timeout" ? "This is taking longer than usual. If it starts it appears in this list." : (r.error?.message ?? "The question did not start"))
      return
    }
    const id = (r.data as { sessionId: string }).sessionId
    useStore.getState().addUserText(id, said)
    void send({ type: "prompt", sessionId: id, text: said })
    setText("")
    onStarted(id)
  }
  return (
    <form className="grid min-w-0 gap-1.5" onSubmit={(e) => void ask(e)}>
      <label className="grid gap-0.5 text-[12.5px]">
        New question
        <textarea
          className="field min-h-20"
          value={text}
          placeholder="How far has it got? What did it change? How does this work?"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // In Neighbourhood Watch, Return adds a line and only the button sends (owner, 28 Dec).
            if (sends({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, isComposing: e.nativeEvent.isComposing }, getSendKey())) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
        />
      </label>
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <button type="submit" className="btn btn-primary !min-h-7" disabled={!text.trim() || busy}>
          {busy ? "Starting..." : "Ask"}
        </button>
        {error ? (
          <span role="alert" className="min-w-0 text-[12.5px] text-sev [overflow-wrap:anywhere]">
            {error}
          </span>
        ) : null}
      </span>
    </form>
  )
}

/** One question's conversation: what you asked and Claude's answers, and a box to carry it on. */
function AskThread({ chat, onBack }: { chat: SessionInfo; onBack: () => void }) {
  const transcript = useStore((s) => s.transcripts[chat.id]) ?? emptyTranscript()
  const said = transcript.items.filter((i) => i.kind === "user" || i.kind === "text")
  const [text, setText] = useState("")
  const end = useRef<HTMLDivElement>(null)
  // A body in braces, so nothing is returned: the window's browser returns a Promise from scrollIntoView, and React
  // took that for the effect's clean-up and called it ("l is not a function" on 2.0.835, owner 16 Dec).
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" })
  }, [said.length])
  const open = chat.state !== "ended" && chat.state !== "error"
  function reply(e: React.FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    useStore.getState().addUserText(chat.id, t)
    void send({ type: "prompt", sessionId: chat.id, text: t })
    setText("")
  }
  return (
    <div className="grid min-w-0 gap-2 [&>*]:min-w-0">
      <span className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn !min-h-7 !text-[12.5px]" onClick={onBack}>
          All questions
        </button>
        <button
          type="button"
          className="btn !min-h-7 !text-[12.5px]"
          onClick={() => {
            const s = useStore.getState()
            s.selectSession(chat.id)
            s.setRoute("workspace")
          }}
        >
          Open in full
        </button>
      </span>
      <h3 className="m-0 text-[14px] [overflow-wrap:anywhere]">{titleOf(chat)}</h3>
      <ol aria-label="The conversation" className="m-0 grid list-none gap-2 p-0">
        {said.map((i) =>
          i.kind === "user" ? (
            <li key={i.id} className="ask-you justify-self-end rounded-md bg-s2 px-3 py-2 text-[13.5px] whitespace-pre-wrap [overflow-wrap:anywhere]">
              {i.text}
            </li>
          ) : (
            <li key={i.id} className="reply min-w-0 text-[13.5px] [overflow-wrap:anywhere] [&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:bg-s2 [&_pre]:p-2">
              <Markdown remarkPlugins={[remarkGfm]} components={LINK_PARTS}>{i.kind === "text" ? i.text : ""}</Markdown>
            </li>
          ),
        )}
      </ol>
      {chat.state === "running" ? <p className="m-0 text-[12.5px] text-mut">Claude is answering...</p> : null}
      <div ref={end} />
      {open ? (
        <form className="grid gap-1.5" onSubmit={reply}>
          <label className="sr-only" htmlFor={`ask-reply-${chat.id}`}>
            Reply
          </label>
          <textarea
            id={`ask-reply-${chat.id}`}
            className="field min-h-16"
            value={text}
            placeholder="Ask a follow-up"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (sends({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, isComposing: e.nativeEvent.isComposing }, getSendKey())) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          <button type="submit" className="btn btn-primary !min-h-7 justify-self-start" disabled={!text.trim()}>
            Send
          </button>
        </form>
      ) : (
        <p className="m-0 text-[12.5px] text-mut">This question has ended.</p>
      )}
    </div>
  )
}
