import { useEffect, useState } from "react"
import { toast } from "sonner"
import { send } from "../store"

interface Agent {
  name: string
  description: string
  source: "project" | "user"
  file: string
  model?: string
  tools?: string[]
  problem?: string
}

/**
 * /agents: the subagents Claude can hand work to in this session, the project's (in .claude/agents) and yours, and a new
 * one for the project. An agent asking for a permission mode Codehouse never allows is named here and stops sessions
 * from starting; whatever an agent does is still decided for each call by your rules.
 */
export function AgentsPanel({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const [agents, setAgents] = useState<Agent[]>()
  const [making, setMaking] = useState(false)
  useEffect(() => {
    void send({ type: "agents_list", sessionId }).then((r) => setAgents(r.ok ? ((r.data as { agents: Agent[] }).agents ?? []) : []))
  }, [sessionId])
  return (
    <section aria-label="Agents" className="panel grid gap-3 p-3 text-[14px]">
      <h3 className="m-0 text-[15px]">Agents</h3>
      {agents === undefined ? (
        <p className="m-0 text-mut">Reading the agents...</p>
      ) : agents.length ? (
        <ul className="m-0 grid gap-2 p-0" aria-label="Subagents">
          {agents.map((a) => (
            <li key={`${a.source}:${a.file}`} className="grid gap-0.5" style={{ listStyle: "none" }}>
              <span>
                <strong>{a.name}</strong> <span className="text-mut">{a.source === "project" ? `this project, ${a.file}` : `yours, ${a.file}`}{a.model ? `, ${a.model}` : ""}</span>
              </span>
              {a.description ? <span className="text-[13px]">{a.description}</span> : null}
              {a.tools?.length ? <span className="text-[13px] text-mut">Tools: {a.tools.join(", ")}</span> : null}
              {a.problem ? (
                <span role="note" className="text-[13px] font-semibold text-sev">
                  Not used: {a.problem}.
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-mut">No subagents here yet. Claude still has its own general-purpose one.</p>
      )}
      {making ? (
        <NewAgentForm
          sessionId={sessionId}
          onMade={(list) => {
            setAgents(list)
            setMaking(false)
          }}
          onCancel={() => setMaking(false)}
        />
      ) : (
        <div className="flex gap-2">
          <button type="button" className="btn" onClick={() => setMaking(true)}>
            New agent for this project...
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      )}
    </section>
  )
}

function NewAgentForm({ sessionId, onMade, onCancel }: { sessionId: string; onMade: (agents: Agent[]) => void; onCancel: () => void }) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [prompt, setPrompt] = useState("")
  const [tools, setTools] = useState("")
  const [model, setModel] = useState("")
  const [busy, setBusy] = useState(false)
  const make = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const list = tools.split(",").map((t) => t.trim()).filter(Boolean)
    const r = await send({
      type: "agent_create",
      sessionId,
      name: name.trim(),
      description: description.trim(),
      prompt,
      ...(list.length ? { tools: list } : {}),
      ...(model.trim() ? { model: model.trim() } : {}),
    })
    setBusy(false)
    if (!r.ok) {
      toast.error(r.error?.message ?? "The agent was not made", { id: "agent" })
      return
    }
    const d = r.data as { file: string; agents: Agent[] }
    toast(`Made ${d.file}. Sessions started from now on can use it.`, { id: "agent" })
    onMade(d.agents)
  }
  return (
    <form className="grid gap-2" onSubmit={(e) => void make(e)} aria-label="New agent">
      <label className="grid gap-1">
        <span>Name</span>
        <input className="field mono" value={name} onChange={(e) => setName(e.target.value)} placeholder="test-writer" maxLength={41} required />
      </label>
      <label className="grid gap-1">
        <span>When Claude should use it</span>
        <input className="field" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Writes tests for code that has none" maxLength={500} required />
      </label>
      <label className="grid gap-1">
        <span>Its instructions</span>
        <textarea className="field min-h-[8em]" value={prompt} onChange={(e) => setPrompt(e.target.value)} required />
      </label>
      <label className="grid gap-1">
        <span>Tools it may use, by name (leave empty for all of Claude&apos;s)</span>
        <input className="field mono" value={tools} onChange={(e) => setTools(e.target.value)} placeholder="Read, Grep, Glob, Edit" />
      </label>
      <label className="grid gap-1">
        <span>Model (leave empty for the session&apos;s)</span>
        <input className="field mono" value={model} onChange={(e) => setModel(e.target.value)} placeholder="sonnet" />
      </label>
      <p className="m-0 text-[13px] text-mut">It is saved in this project&apos;s .claude/agents folder. Whatever it does is still checked by your rules, call by call.</p>
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          Make the agent
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
