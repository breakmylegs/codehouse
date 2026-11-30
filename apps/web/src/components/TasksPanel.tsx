import type { SessionInfo } from "@gatehouse/shared/ws-protocol"
import { useState } from "react"
import { toast } from "sonner"
import { useNow } from "../lib/useNow"
import { send, useStore } from "../store"

type Running = NonNullable<SessionInfo["backgroundTasks"]>[number]
type Finished = NonNullable<SessionInfo["finishedTasks"]>[number]

const STATUS: Record<Finished["status"], string> = { completed: "Finished", failed: "Failed", stopped: "Stopped" }

function ranFor(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`
}

/**
 * /tasks: what every session has working in the background (shell commands, Monitor watches, subagents, workflows),
 * what each did last, and the ones that ended, with the end of a shell or Monitor task's output once it has ended.
 */
export function TasksPanel({ onClose }: { onClose: () => void }) {
  const sessions = useStore((s) => s.sessions)
  const withTasks = Object.values(sessions).filter((s) => s.backgroundTasks?.length || s.finishedTasks?.length)
  const now = useNow(withTasks.some((s) => s.backgroundTasks?.length) ? 1000 : 60_000)
  return (
    <section aria-label="Background tasks" className="panel grid gap-3 p-3 text-[14px]">
      <h3 className="m-0 text-[15px]">Background tasks</h3>
      {withTasks.length ? (
        withTasks.map((s) => <SessionTasks key={s.id} session={s} now={now} />)
      ) : (
        <p className="m-0 text-mut">No session has anything working in the background, and nothing has finished there yet.</p>
      )}
      <div>
        <button type="button" className="btn" onClick={onClose}>
          Done
        </button>
      </div>
    </section>
  )
}

function SessionTasks({ session, now }: { session: SessionInfo; now: number }) {
  const running = session.backgroundTasks ?? []
  const finished = [...(session.finishedTasks ?? [])].reverse()
  return (
    <div className="grid gap-1">
      <h4 className="m-0 text-[14px]">{session.title ?? session.project}</h4>
      <ul className="m-0 grid gap-1 p-0" aria-label={`${session.title ?? session.project}, background tasks`}>
        {running.map((t) => (
          <RunningRow key={t.id} sessionId={session.id} task={t} now={now} />
        ))}
        {finished.map((t) => (
          <FinishedRow key={t.id} sessionId={session.id} task={t} />
        ))}
      </ul>
    </div>
  )
}

function RunningRow({ sessionId, task, now }: { sessionId: string; task: Running; now: number }) {
  const stop = async () => {
    const r = await send({ type: "stop_task", sessionId, taskId: task.id })
    if (!r.ok) toast.error(r.error?.message ?? "It could not be stopped", { id: "task" })
  }
  return (
    <li className="grid gap-0.5" style={{ listStyle: "none" }}>
      <span className="flex justify-between gap-2">
        <span className="min-w-0 break-words">
          <span className="text-mut">{task.type ?? "task"}:</span> {task.description || "A task"}
        </span>
        <span className="flex shrink-0 items-center gap-2 tabular-nums text-mut">
          {ranFor(now - Date.parse(task.startedAt))}
          <button type="button" className="btn !min-h-6 !px-2 !text-[12.5px]" aria-label={`Stop ${task.description || "this task"}`} onClick={() => void stop()}>
            Stop
          </button>
        </span>
      </span>
      {task.progress ? <span className="text-[13px] text-mut">{task.progress}</span> : null}
    </li>
  )
}

function FinishedRow({ sessionId, task }: { sessionId: string; task: Finished }) {
  const [output, setOutput] = useState<string>()
  const show = async () => {
    const r = await send({ type: "task_output", sessionId, taskId: task.id })
    if (r.ok) setOutput((r.data as { output: string }).output || "It printed nothing.")
    else toast.error(r.error?.message ?? "Its output could not be read", { id: "task" })
  }
  return (
    <li className="grid gap-0.5" style={{ listStyle: "none" }}>
      <span className="flex justify-between gap-2">
        <span className="min-w-0 break-words">
          <span className="text-mut">{task.type ?? "task"}:</span> {task.description || "A task"}
        </span>
        <span className="flex shrink-0 items-center gap-2 text-mut">
          <span className={task.status === "failed" ? "font-semibold text-sev" : undefined}>{STATUS[task.status]}</span>
          {task.output && output === undefined ? (
            <button type="button" className="btn !min-h-6 !px-2 !text-[12.5px]" onClick={() => void show()}>
              Show output
            </button>
          ) : null}
        </span>
      </span>
      {task.summary ? <span className="text-[13px] text-mut">{task.summary}</span> : null}
      {output !== undefined ? (
        <pre className="cmd max-h-[16em] overflow-auto text-[12.5px]" tabIndex={0} aria-label={`The end of what ${task.description || "it"} printed`}>
          {output}
        </pre>
      ) : null}
    </li>
  )
}
