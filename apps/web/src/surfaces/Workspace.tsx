import { finalReplies } from "../lib/final-reply"
import { END_REACH } from "../lib/scroll-end"
import { MemoryGiven, useMemoryGiven } from "../components/MemoryGiven"
import { sessionInWorktree, clearSession } from "../lib/fork"
import { stashDraft } from "../lib/stash"
import { QuoteSelection } from "../components/QuoteSelection"
import { withQuote } from "../lib/quote"
import { recallStep, rememberSent, type Recall } from "../lib/promptRecall"
import { HistorySearch } from "../components/HistorySearch"
import { vimKey, vimStart } from "../lib/vim"
import { everyWords, parseLoop } from "../lib/loop"
import { addDir } from "../lib/addDir"
import { StatusLine, StatusLinePanel } from "../components/StatusLine"
import { TasksPanel } from "../components/TasksPanel"
import { AgentsPanel } from "../components/AgentsPanel"
import { MemoryPanel } from "../components/MemoryPanel"
import { builtinPrompt, type BuiltinCommand, type LocalFinding } from "../lib/builtinCommands"
import { isMac, onMac } from "../lib/platform-mac" // Mac fork: Command-R as well as Ctrl+R
import { Decisions } from "../components/Decisions"
import { Architecture } from "../components/Architecture"
import { TestsFirstBanner, TestsFirstStart } from "../components/TestsFirst"
import { Requirements } from "../components/Requirements"
import { Evidence } from "../components/Evidence"
import { MigrationPanel } from "../components/MigrationPanel"
import { KnowledgePanel } from "../components/KnowledgePanel"
import { EgressPanel } from "../components/EgressPanel"
import { ToursPanel } from "../components/ToursPanel"
import { EnvironmentPanel } from "../components/EnvironmentPanel"
import { ProcessesPanel } from "../components/ProcessesPanel"
import { SchemaDiffPanel } from "../components/SchemaDiffPanel"
import { RehearsalPanel } from "../components/RehearsalPanel"
import { QueryPlanPanel } from "../components/QueryPlanPanel"
import { TestDataPanel } from "../components/TestDataPanel"
import { ContractProbePanel } from "../components/ContractProbePanel"
import { LogsPanel } from "../components/LogsPanel"
import { TracesPanel } from "../components/TracesPanel"
import { ProfilePanel } from "../components/ProfilePanel"
import { ReproPanel } from "../components/ReproPanel"
import { BisectPanel } from "../components/BisectPanel"
import { PlaybooksPanel } from "../components/PlaybooksPanel"
import { TeamPanel } from "../components/TeamPanel"
import { WorkflowsPanel } from "../components/WorkflowsPanel"
import { NightPanel } from "../components/NightPanel"
import { EpicPanel } from "../components/EpicPanel"
import { WorkItemsPanel } from "../components/WorkItemsPanel"
import { DodPanel } from "../components/DodPanel"
import { ReadinessPanel } from "../components/ReadinessPanel"
import { EffortPanel } from "../components/EffortPanel"
import { CachePanel } from "../components/CachePanel"
import { ConflictPanel } from "../components/ConflictPanel"
import { TurnTimings } from "../components/TurnTimings"
import { DuplicatesPanel } from "../components/DuplicatesPanel"
import { SuggestedTasks } from "../components/SuggestedTasks"
import { ProjectNotes } from "../components/ProjectNotes"
import { followTarget } from "../lib/follow"
import { AiRegisterPanel } from "../components/AiRegisterPanel"
import { NoticesPanel } from "../components/NoticesPanel"
import { RetentionPanel } from "../components/RetentionPanel"
import { MeetingNotesPanel } from "../components/MeetingNotesPanel"
import { SequencePanel } from "../components/SequencePanel"
import { IndustryPacksPanel } from "../components/IndustryPacksPanel"
import { SkillsPanel } from "../components/SkillsPanel"
import { TeachBackPanel } from "../components/TeachBackPanel"
import { TutorPanel } from "../components/TutorPanel"
import { OnboardingPanel } from "../components/OnboardingPanel"
import { PatternCardsPanel } from "../components/PatternCardsPanel"
import { HandoverPackPanel } from "../components/HandoverPackPanel"
import { ExceptionsPanel } from "../components/ExceptionsPanel"
import { ReviewersPanel } from "../components/ReviewersPanel"
import { TestExplorerPanel } from "../components/TestExplorerPanel"
import { DebugPanel } from "../components/DebugPanel"
import { SharePanel } from "../components/SharePanel"
import { DailyPlanPanel } from "../components/DailyPlanPanel"
import { useScreenShare } from "../components/ScreenShare"
import { hiddenSessions, setHidden } from "../lib/screenshare"
import { IacCheckPanel } from "../components/IacCheckPanel"
import { PwshModernisePanel } from "../components/PwshModernisePanel"
import { SessionDetails } from "../components/SessionDetails"
import { CounterexampleCards } from "../components/CounterexampleCards"
import { InstructionsReview } from "../components/InstructionsReview"
import { InjectionFlags } from "../components/InjectionFlags"
import { BranchNav, BranchSteps, useBranchSteps } from "../components/BranchNav"
import {
  aboveCap,
  type PendingView,
  type ResourceLevel,
  type SessionInfo,
} from "@gatehouse/shared/ws-protocol"
import clsx from "clsx"
import { EditDiff } from "../components/EditDiff"
import { RetryBanner } from "../components/RetryBanner"
import {
  createContext,
  isValidElement,
  memo,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import Markdown from "react-markdown"
import { outward } from "../lib/links"
import { Virtuoso, type VirtuosoHandle } from "react-virtuoso"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import { mathCode, mathPre } from "../components/MathView"
import { mathText } from "../lib/math-text"
import { toast } from "sonner"
import {
  addSystem,
  emptyTranscript,
  type Item,
  type Picture as Shown,
  type Todo,
} from "../lib/transcript"
import { usePictures } from "../lib/pictures"
import { describeActivity, describePulse } from "../lib/activity"
import { groupItems, summarise, failureItems, summaryItems } from "../lib/groups"
import { ProgressCard, StepList } from "../components/ProgressCard"
import { carryOnFrom } from "../lib/redo"
import { HeldList } from "../components/HeldList"
import { SecretPasteGuard } from "../components/SecretPasteGuard"
import { checkSecrets, type SecretHold } from "../lib/promptSecrets"
import { linkSessions } from "../lib/linkSessions"
import { prLinks } from "../lib/prLinks"
import { PrLinksMenu } from "../components/PrLinksMenu"
import { listServers, mcpMatches, giveServer, type BuiltServerView } from "../lib/mcpServers"
import { getSendKey, sends, useSendKey } from "../lib/sendKey"
import { isCommand } from "../lib/isCommand"
import { cloneRequest, PUBLISH_REQUEST } from "../lib/repoRequests"
import { bringBack, sideOf, startSide } from "../lib/side"
import { useHeld } from "../lib/held"
import { nameSession } from "../lib/autoTitle"
import { EditRevert } from "../components/EditRevert"
import { findIn } from "../lib/find"
import { FindBar } from "../components/FindBar"
import { RecapCard } from "../components/RecapCard"
import { SideAnswerCard } from "../components/SideAnswer"
import { askSideQuestion } from "../lib/btw"
import { COMPOSE_EVENT, composeIn } from "../lib/compose"
import { chooseMention, mentionAt, writeRanges } from "../lib/mentions"
import {
  LOCAL_PAGE,
  OpenLocalPage,
  readViewerPrefs,
  useOpenWhatClaudeWrites,
} from "../lib/viewerPrefs"
import { ARM_MS, useTwoStep } from "../lib/twoStep"
import { useNow } from "../lib/useNow"
import { usePhone } from "../lib/phone"
import { PhonePanels, PhoneSessionBack } from "../components/Phone"
import { PhoneSheet } from "../components/PhoneSheet"
import { ApprovalCard } from "../components/ApprovalCard"
import { QuickDecision } from "../components/QuickDecision"
import { clock, longStamp, money, stamp } from "../lib/format"
import { loadOlder, MAIN_ACCOUNT, send, useHqSessions, usePending, useMainSessionList, useStore } from "../store"
import { HqLocked, HqPanel } from "../components/HqPanel"
import { PlanMeter } from "../components/PlanMeter"
import { StartProgress } from "./Sessions"
import { modelLabel, useModels } from "../lib/models"
import { SessionCode } from "../components/SessionCode"
import { Menu, type MenuItem } from "../components/Menu"
import { parseFindings, REVIEW_FENCE, ReviewCard, ReviewSession } from "../components/ReviewCard"
import { GUIDE_FENCE, GuideCard, parseGuide } from "../components/ReviewGuide"
import { Walkthrough } from "../components/Walkthrough"
import { Timeline } from "../components/Timeline"
import { SummaryTimeline } from "../components/SummaryTimeline"
import { SearchPane } from "../components/SearchPane"
import { GitPane } from "../components/GitPane"
import { PictureViewer } from "../components/PictureViewer"
import { RenameDialog } from "../components/RenameDialog"
import { groupMenu } from "../lib/menuGroups"
import { fitsOneMessage, readyToSend } from "../lib/remoteUpload"
import { MAX_FILE_BYTES, sendFile } from "../lib/sendFile"
import { archiveSession, closeSession, copyConversation, reopenSession, setSessionMeta, titleOf } from "../lib/sessionActions"
import { useShallow } from "zustand/react/shallow"
import { CopyButton } from "../components/CopyButton"
import { ReadAloud } from "../components/ReadAloud"
import { Fighter } from "../components/Fighter"
import { openExport } from "../components/ExportDialog"
import { SourcesPane } from "../components/SourcesPane"
import { sourcesOf } from "../lib/sources"
import { useDismiss } from "../lib/useDismiss"
import { ChangesPane } from "../components/ChangesPane"
import { TerminalPane } from "../components/TerminalPane"
import { FilesPanel, Viewer, type Opened } from "../components/FilesPanel"
import { PlusMenu } from "../components/PlusMenu"
import { VoiceButton } from "../components/VoiceButton"
import { ArtifactsPane } from "../components/ArtifactsPane"
import { AskPane } from "../components/AskPane"
import { SideResizer, useSideWidth } from "../components/SideResizer"
import { onAskOpen } from "../lib/askAbout"
import { api } from "../lib/api"
import { describeDecision, fromRecord } from "../lib/decision"
import { sessionCode } from "../lib/codes"
import {
  readPaneView,
  savePaneView,
  SIZES,
  stepSize,
  type Detail,
  type PaneView,
} from "../lib/paneView"
import { EFFORTS, MODE_OPTIONS, uiModeOf, wireOf, type EffortId, type UiMode } from "../lib/modes"
import { Icon, type IconName } from "../components/Icon"
import { EmptyState } from "../components/EmptyState"
import { loadBars } from "../lib/load"
import { useScreenReaderMode } from "../lib/screenReader"
import { inShell, tellShell } from "../lib/shell"

/** This page is a session's own window (B16): ?view=pane&session=<id>. */
const poppedOut = new URLSearchParams(location.search).get("view") === "pane"
import { attachedName, relInside, splitAttachments, type AttachedFile } from "../lib/attachments"
import { FileChip } from "../components/FileChip"
import { PastedCard } from "../components/PastedCard"
import { SentFileViewer } from "../components/SentFile"
import { isLargePaste, textToBase64 } from "../lib/paste"
import { CompareBar } from "../components/CompareBar"
import { FallbackButton } from "../components/FallbackButton"
import { GoalDialog } from "../components/GoalDialog"
import { LeaseDialog } from "../components/LeaseDialog"
import { startReview } from "../lib/review"
import { runTestsUntilPass } from "../lib/testLoop"
import { indent as indentList, marks, newLine } from "../lib/markdown-edit"
import { chipToken, expandChips, type Chip, type ChipKind } from "../lib/chips"

/** Moves a session to a mode. Extreme approval is Manual plus the session flag, so both are set in order. */
async function changeMode(session: SessionInfo, m: UiMode) {
  const w = wireOf(m)
  if (session.mode !== w.mode) await send({ type: "set_mode", sessionId: session.id, mode: w.mode })
  if ((session.extreme === true) !== w.extreme || (session.extremeMax === true) !== (w.extremeMax === true))
    await send({ type: "set_extreme", sessionId: session.id, on: w.extreme, ...(w.extremeMax ? { max: true } : {}) })
}

const SLASH: Array<{ cmd: string; help: string }> = [
  { cmd: "/plan", help: "Switch this session to Plan" },
  { cmd: "/default", help: "Switch this session to Manual" },
  { cmd: "/accept-edits", help: "Switch this session to Accept edits" },
  { cmd: "/auto", help: "Switch this session to Auto" },
  { cmd: "/extreme", help: "Turn Max approval on or off for this session" },
  { cmd: "/effort", help: "Set effort: low, medium, high, xhigh or max" },
  { cmd: "/fast", help: "Turn fast mode on or off: faster replies, billed as extra usage" },
  { cmd: "/model", help: "Change model, for example /model claude-sonnet-5-5" },
  { cmd: "/btw", help: "Ask a side question about this session, without interrupting it" },
  { cmd: "/add-dir", help: "Let this session work in another folder too: /add-dir and its full path; your rules treat it as part of the project" },
  { cmd: "/loop", help: "Repeat a prompt in this session: /loop 10m check the build (5x for at most 5 runs); /loop off stops it" },
  { cmd: "/vim", help: "Turn vim keys in the prompt box on or off: Esc for normal mode, i to type" },
  { cmd: "/memory", help: "See this project's CLAUDE.md and what Claude remembers here; # and a note adds to CLAUDE.md" },
  { cmd: "/agents", help: "See this project's subagents and yours, and make a new one" },
  { cmd: "/tasks", help: "See what every session has working in the background, and what ended, with its output" },
  { cmd: "/statusline", help: "Choose what the line under the session bar shows: folder, branch, context, cost, turns, time" },
  { cmd: "/init", help: "Ask Claude to write the project's CLAUDE.md; you see the file before it is written" },
  { cmd: "/security-review", help: "Ask Claude to review this branch's changes for security problems, with Codehouse's own check" },
  { cmd: "/clear", help: "Start afresh in this pane, set up as now; the earlier session stays in the sidebar" },
  { cmd: "/side", help: "Ask in a side session beside this one, in Plan mode; Bring back its answer here" },
  { cmd: "/clone", help: "A request to clone a repository here, for you to send; it asks you before it reaches the network" },
  { cmd: "/publish", help: "A request to publish this folder as a private GitHub repository, for you to send; it asks you" },
  { cmd: "/mcp", help: "Give this session an MCP server you built and started in MCP; Tab completes its name" },
  {
    cmd: "/tell",
    help: "Send a message to another session by its code, e.g. /tell GT 407 run the tests",
  },
  { cmd: "/stop", help: "Stop the turn and anything in the background" },
  { cmd: "/close", help: "End this session" },
]

/** The workspace: one session, or up to four side by side (two by two when four), each with its own everything. */
const lastActive = new Map<string, number>()
/** E-063: tells the Host you are working in a session, at most every half minute, for the effort log. */
function noteActive(sessionId: string) {
  const now = Date.now()
  if (now - (lastActive.get(sessionId) ?? 0) < 30_000) return
  lastActive.set(sessionId, now)
  void send({ type: "effort_active", sessionId })
}

export function Workspace() {
  const sessions = useStore((s) => s.sessions)
  const storePanes = useStore((s) => s.panes)
  const selected = useStore((s) => s.selectedSession)
  const selectSession = useStore((s) => s.selectSession)
  const setRoute = useStore((s) => s.setRoute)
  const setPane = useStore((s) => s.setPane)
  const focusPane = useStore((s) => s.focusPane)
  const setFocusPane = useStore((s) => s.setFocusPane)
  const sessionList = useMainSessionList()
  const list = useMemo(
    () => [...sessionList].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [sessionList],
  )
  // O55: on a phone the session you chose fills the screen; the panes you set on a computer are kept for it.
  const phone = usePhone()
  const panes = useMemo(() => {
    const live = storePanes.filter((id) => sessions[id])
    if (phone) return selected && sessions[selected] ? [selected] : live.slice(0, 1)
    return live.length ? live : selected && sessions[selected] ? [selected] : []
  }, [storePanes, sessions, selected, phone])
  const session = panes[0] ? sessions[panes[0]] : undefined

  if (!session) {
    return (
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto mt-14 grid max-w-xl gap-4 px-6">
          <div>
            <h1 className="m-0">Pick a session</h1>
            {list.length === 0 ? (
              <EmptyState picture="empty-sessions">
                <p className="m-0 mt-1 text-mut">
                  No sessions are running. Start one from the Sessions page.
                </p>
              </EmptyState>
            ) : (
              <p className="m-0 mt-1 text-mut">
                Choose a session to see its transcript and work with it.
              </p>
            )}
          </div>
          {list.length > 0 ? (
            <div className="panel overflow-hidden">
              {list.map((s) => (
                <button
                  key={s.id}
                  className="board-row grid-cols-[auto_minmax(0,1fr)_auto]"
                  data-lit={s.state === "waiting" ? "" : undefined}
                  onClick={() => selectSession(s.id)}
                >
                  <SessionCode session={s} className="!text-[15px]" />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold">{s.project}</span>
                    <span className="mono block truncate text-xs text-mut">{s.cwd}</span>
                  </span>
                  <span className="text-[13px] text-mut">
                    {s.state === "waiting" ? "Waiting on you" : s.state}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          <div>
            <button className="btn" onClick={() => setRoute("sessions")}>
              Go to sessions
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="panes grid min-h-0 flex-1"
      data-count={panes.length}
      style={
        panes.length === 4
          ? {
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gridTemplateRows: "repeat(2, minmax(0, 1fr))",
            }
          : {
              gridTemplateColumns: `repeat(${panes.length}, minmax(0, 1fr))`,
              gridTemplateRows: "minmax(0, 1fr)",
            }
      }
    >
      {panes.map((id, i) => (
        // The pane you click or type in has focus; with several on screen it is marked.
        <div
          // Review, 19 Dec: keyed by the session (and which showing of it, if it is in two panes), not by place, so closing
          // a pane leaves the others as they were (their scroll, their draft) instead of drawing them all again.
          key={`${id}#${panes.slice(0, i).filter((p) => p === id).length}`}
          className="pane-slot grid min-h-0 min-w-0"
          data-focus={
            panes.length > 1 && i === Math.min(focusPane, panes.length - 1) ? "" : undefined
          }
          onFocusCapture={() => setFocusPane(i)}
          onMouseDown={() => setFocusPane(i)}
        >
          <SessionPane
            sessionId={id}
            index={i}
            panes={panes}
            onChangeSession={(next) => setPane(i, next)}
          />
        </div>
      ))}
    </div>
  )
}

const DETAIL_LABEL: Record<Detail, string> = {
  summary: "Summary: what was said, and what needs you",
  normal: "Normal: each run of work on one line",
  verbose: "Verbose: every tool call and Claude's thinking, open",
  failures: "Failures only: what went wrong, and what needs you",
}
/** The view the transcript is drawn in, for the parts that open by themselves in Verbose. */
const DetailView = createContext<Detail>("normal")

const STATE_WORDS: Record<SessionInfo["state"], string> = {
  starting: "Starting",
  idle: "Ready",
  running: "Working",
  waiting: "Needs you",
  error: "Stopped with an error",
  ended: "Ended",
}

type Side =
  | "plan"
  | "files"
  | "search"
  | "changes"
  | "git"
  | "terminal"
  | "artifacts"
  | "sources"
  | "memory"
  | "ask"
  | "details"
/** Each side panel's icon from the Codehouse pack. */
const SIDE_ICON: Record<Side, IconName> = {
  plan: "plan",
  files: "files",
  search: "search",
  changes: "changes",
  git: "checkpoint",
  terminal: "terminal",
  artifacts: "artifacts",
  sources: "sources",
  memory: "memory",
  ask: "chat",
  details: "usage",
}
const SIDE_LABEL: Record<Side, string> = {
  plan: "Plan",
  files: "Files",
  search: "Search",
  changes: "Changes",
  git: "Git",
  terminal: "Terminal",
  artifacts: "Artifacts",
  sources: "Sources",
  memory: "Memory",
  ask: "Ask",
  details: "Details",
}

function SessionPane({
  sessionId,
  index,
  panes,
  onChangeSession,
}: {
  sessionId: string
  index: number
  panes: string[]
  onChangeSession: (id: string) => void
}) {
  const sessions = useStore((s) => s.sessions)
  const selected = sessionId
  const setRoute = useStore((s) => s.setRoute)
  const selectRequest = useStore((s) => s.selectRequest)
  const openBeside = useStore((s) => s.openBeside)
  const closePane = useStore((s) => s.closePane)
  const transcript =
    useStore((s) => (selected ? s.transcripts[selected] : undefined)) ?? emptyTranscript()
  // Owner, 27 Dec: while the earlier conversation is read, the page says so rather than "Nothing yet".
  const historyLoading = useStore((s) => Boolean(selected && s.historyLoading[selected]))
  // N33: earlier messages still to read; reaching the top of the conversation reads the page before.
  const historyMore = useStore((s) => Boolean(selected && s.historyMore[selected]))
  const allPending = usePending()
  const pending = useMemo(
    () => allPending.filter((p) => p.request.sessionId === selected),
    [allPending, selected],
  )
  const sessionList = useMainSessionList()
  const list = useMemo(
    () => [...sessionList].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [sessionList],
  )
  const session = selected ? sessions[selected] : undefined
  const [opened, setOpened] = useState<Opened>()
  // E-022: Follow the agent: each file Claude reads or edits opens in the viewer as it happens, inside the folder only.
  const [follow, setFollow] = useState(false)
  const followed = useRef<string | undefined>(undefined)
  const lastTool = useMemo(
    () => transcript.items.findLast((i): i is Extract<Item, { kind: "tool" }> => i.kind === "tool"),
    [transcript.items],
  )
  useEffect(() => {
    if (!follow || !session || !lastTool || lastTool.id === followed.current) return
    followed.current = lastTool.id
    const t = followTarget(lastTool, session.cwd)
    if (t) setOpened({ kind: "file", rel: t.rel, ...(t.line ? { line: t.line } : {}) })
  }, [follow, lastTool, session])
  const [side, setSide] = useState<Side | null>(null)
  // Owner, 18 Dec: the side panel is as wide as you last dragged it.
  const sideWidth = useSideWidth()
  // Owner, 12 Dec: on a phone, the session's controls in a sheet, opened from the one row under the prompt box.
  const [controlsOpen, setControlsOpen] = useState(false)
  const barFolded = useStore((s) => s.barFolded)
  const setBarFolded = useStore((s) => s.setBarFolded)
  // Text size and spacing, kept for this session (owner, 31 Oct).
  const [view, setViewState] = useState<PaneView>(() => readPaneView(sessionId))
  useEffect(() => setViewState(readPaneView(sessionId)), [sessionId])
  const setView = (next: PaneView) => {
    setViewState(next)
    savePaneView(sessionId, next)
  }
  const [renaming, setRenaming] = useState(false)
  const [goalOpen, setGoalOpen] = useState(false)
  const [leaseOpen, setLeaseOpen] = useState(false)
  const [bypassOpen, setBypassOpen] = useState(false)
  // G31: the evidence for this session's work, above its transcript.
  const [walkthrough, setWalkthrough] = useState(false)
  // N35: the programme session's panel of HQ-managed sessions, and how many it holds.
  const [hqOpen, setHqOpen] = useState(false)
  const hqCount = useHqSessions().length
  // C-010: every call of the session from the audit log, in order.
  const [timeline, setTimeline] = useState(false)
  // O42: the ten-minute summaries, opened from the Timeline button on the bar.
  const [summaries, setSummaries] = useState(false)
  // T-016: the models to offer, yours from Settings included.
  const models = useModels()
  // D-003: the change's evidence pack.
  const [evidence, setEvidence] = useState(false)
  const [migration, setMigration] = useState(false)
  const [pwsh7, setPwsh7] = useState(false)
  const [knowledge, setKnowledge] = useState(false)
  const [egress, setEgress] = useState(false)
  const [tours, setTours] = useState(false)
  const [environment, setEnvironment] = useState(false)
  const [processes, setProcesses] = useState(false)
  const [schema, setSchema] = useState(false)
  const [rehearsal, setRehearsal] = useState(false)
  const [plans, setPlans] = useState(false)
  const [testData, setTestData] = useState(false)
  const [contract, setContract] = useState(false)
  const [logsOpen, setLogsOpen] = useState(false)
  const [tracesOpen, setTracesOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [reproOpen, setReproOpen] = useState(false)
  const [bisectOpen, setBisectOpen] = useState(false)
  const [playbooksOpen, setPlaybooksOpen] = useState(false)
  const [teamOpen, setTeamOpen] = useState(false)
  const [workflowsOpen, setWorkflowsOpen] = useState(false)
  const [nightOpen, setNightOpen] = useState(false)
  const [epicOpen, setEpicOpen] = useState(false)
  const [itemsOpen, setItemsOpen] = useState(false)
  const [dodOpen, setDodOpen] = useState(false)
  const [readyOpen, setReadyOpen] = useState(false)
  const [effortOpen, setEffortOpen] = useState(false)
  const [cacheOpen, setCacheOpen] = useState(false)
  const [conflictsOpen, setConflictsOpen] = useState(false)
  const [timingsOpen, setTimingsOpen] = useState(false)
  const [dupesOpen, setDupesOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  // /statusline, or Status line... in the menu: what the line under the session bar shows.
  const [statusOpen, setStatusOpen] = useState(false)
  // /tasks, or Background tasks... in the menu: what every session has working in the background, and what ended.
  const [tasksOpen, setTasksOpen] = useState(false)
  // /agents, or Agents... in the menu: the subagents of this project and yours, and a new one.
  const [agentsOpen, setAgentsOpen] = useState(false)
  // /memory, or Memory... in the menu: CLAUDE.md and what Claude Code remembers for this project.
  const [memoryOpen, setMemoryOpen] = useState(false)
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail === session?.id) setStatusOpen(true)
    }
    const onTasks = (e: Event) => {
      const d = (e as CustomEvent<string | { id: string; panel: "agents" | "memory" }>).detail
      if (typeof d === "object" && d?.id === session?.id) (d.panel === "memory" ? setMemoryOpen : setAgentsOpen)(true)
      else if (d === session?.id) setTasksOpen(true)
    }
    window.addEventListener(STATUS_LINE_EVENT, on)
    window.addEventListener(TASKS_EVENT, onTasks)
    return () => {
      window.removeEventListener(STATUS_LINE_EVENT, on)
      window.removeEventListener(TASKS_EVENT, onTasks)
    }
  }, [session?.id])
  const [registerOpen, setRegisterOpen] = useState(false)
  const [noticesOpen, setNoticesOpen] = useState(false)
  const [retentionOpen, setRetentionOpen] = useState(false)
  const [meetingOpen, setMeetingOpen] = useState(false)
  const [sequenceOpen, setSequenceOpen] = useState(false)
  const [industryOpen, setIndustryOpen] = useState(false)
  const [skillsOpen, setSkillsOpen] = useState(false)
  const [teachOpen, setTeachOpen] = useState(false)
  const [tutorOpen, setTutorOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [patternsOpen, setPatternsOpen] = useState(false)
  const [handoverOpen, setHandoverOpen] = useState(false)
  const [exceptionsOpen, setExceptionsOpen] = useState(false)
  const [reviewersOpen, setReviewersOpen] = useState(false)
  // G38: the test explorer.
  const [testsOpen, setTestsOpen] = useState(false)
  // G37: the debugger.
  const [debugOpen, setDebugOpen] = useState(false)
  // G40: share as a zip, and publish.
  const [shareOpen, setShareOpen] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  // E-091: a session you chose to hide shows nothing of itself while you share your screen.
  const sharing = useScreenShare()
  const [hideWhenSharing, setHideWhenSharing] = useState(() => !!session && hiddenSessions().has(session.id))
  const hiddenNow = sharing && hideWhenSharing
  const [iacCheck, setIacCheck] = useState(false)
  // D-033: the project's requirements and their trace matrix.
  const [requirements, setRequirements] = useState(false)
  // D-042, D-043: the project's architecture and its drift.
  const [architecture, setArchitecture] = useState(false)
  // D-038: the session's decisions as ADR drafts.
  const [decisions, setDecisions] = useState(false)
  // D-036: starting tests-first mode.
  const [testsFirst, setTestsFirst] = useState(false)
  const [lastUrl, setLastUrl] = useState("http://localhost:5173/")
  // A file from one session is never shown in another.
  useEffect(() => setOpened(undefined), [selected])
  // How this session's tool calls were decided, read back from the audit log, so the lines show after a reload.
  const addDecisions = useStore((s) => s.addDecisions)
  useEffect(() => {
    let gone = false
    void api<{ records: unknown[] }>(
      "GET",
      `/api/audit?session=${encodeURIComponent(sessionId)}&limit=500`,
    ).then((r) => {
      if (gone || !r.ok || !Array.isArray(r.data?.records)) return
      addDecisions(
        r.data.records.map(fromRecord).filter((x): x is NonNullable<typeof x> => x !== undefined),
      )
    })
    return () => {
      gone = true
    }
  }, [sessionId, addDecisions])
  useEffect(() => {
    if (opened?.kind === "browser") setLastUrl(opened.url)
  }, [opened])
  // Settings, Viewer: a page or picture Claude writes opens in the viewer by itself, and a link to a page on this
  // computer opens there (kept in this window, read at each use).
  const cwd = session?.cwd
  const openWritten = useCallback(
    (file: string) => {
      if (cwd) setOpened({ kind: "file", rel: relInside(cwd, file) ?? file })
    },
    [cwd],
  )
  useOpenWhatClaudeWrites(
    selected,
    selected ? transcript.items : undefined,
    openWritten,
    readViewerPrefs().autoOpen,
  )
  const openLocalPage = useCallback((url: string) => setOpened({ kind: "browser", url }), [])

  // Runs of tool calls read as one line each, opened on demand.
  // Calls refused or waiting on you stay in Summary (W1-12).
  const keepIds = useStore(
    useShallow((st) => [
      ...Object.entries(st.decisions)
        .filter(([, d]) => d.outcome === "deny")
        .map(([id]) => id),
      ...Object.values(st.pending).map((p) => p.request.toolUseId),
    ]),
  )
  const shownItems = useMemo(
    () =>
      groupItems(
        view.detail === "summary"
          ? summaryItems(transcript.items, new Set(keepIds))
          : view.detail === "failures"
            ? failureItems(transcript.items, new Set(keepIds))
            : transcript.items,
      ),
    [transcript.items, view.detail, keepIds],
  )
  // CH-03: the versions of each of your messages in a chat, for the "2 of 3" arrows.
  const isChat = session?.kind === "chat"
  const branchSteps = useBranchSteps(
    session?.id ?? "",
    isChat,
    session?.state ?? "",
    isChat ? transcript.items.filter((i) => i.kind === "user" && !i.queued).map((i) => i.id) : [],
  )
  // Owner, 31 Oct: a quick way back to the latest, and a resumed or restarted session opens at its latest.
  const scroller = useRef<VirtuosoHandle>(null)
  const screenReader = useScreenReaderMode()
  const [atEnd, setAtEnd] = useState(true)
  // Read by the list's own callbacks, which keep the first render's values.
  const following = useRef(true)
  // Where a finger first touched the conversation, to tell a drag back up through it (owner, 27 Dec).
  const touchY = useRef<number | undefined>(undefined)
  const toLatest = (smooth = false) => {
    following.current = true // Mac fork: going to the latest follows it again (the list's onWheel)
    scroller.current?.scrollToIndex({
      index: "LAST",
      align: "end",
      ...(smooth ? { behavior: "smooth" } : {}),
    })
  }
  // N33: the session whose page before is read when the top is reached (a ref: the list keeps its first callbacks).
  const olderFor = useRef<string | undefined>(undefined)
  olderFor.current = historyMore && selected ? selected : undefined
  // N33: when the page before is put in at the top, the message that was first stays where you were reading.
  const firstShown = shownItems[0]?.id
  const wasFirst = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    const was = wasFirst.current
    wasFirst.current = firstShown
    if (!was || was === firstShown || following.current) return
    const k = shownItems.findIndex((i) => i.id === was)
    if (k > 0) scroller.current?.scrollToIndex({ index: k, align: "start" })
  }, [firstShown])
  // Find in this conversation (Ctrl+F): which lines match, and which one is shown.
  const paneRef = useRef<HTMLDivElement>(null)
  const [finding, setFinding] = useState(false)
  const [findQuery, setFindQuery] = useState("")
  const [findAt, setFindAt] = useState(0)
  const hits = useMemo(
    () => (finding ? findIn(shownItems, findQuery) : []),
    [finding, shownItems, findQuery],
  )
  const hitSet = useMemo(() => new Set(hits), [hits])
  const finals = useMemo(() => finalReplies(shownItems), [shownItems])
  const current = hits.length ? hits[Math.min(findAt, hits.length - 1)] : undefined
  useEffect(() => {
    if (current === undefined) return
    following.current = false
    scroller.current?.scrollToIndex({ index: current, align: "center" })
  }, [current])
  const stepFind = (by: 1 | -1) =>
    setFindAt((a) =>
      hits.length ? (Math.min(a, hits.length - 1) + by + hits.length) % hits.length : 0,
    )
  const closeFind = () => {
    setFinding(false)
    setFindQuery("")
    paneRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus()
  }
  const historyShown = useRef(false)
  const hasHistory = shownItems.some((i) => i.id.startsWith("h") || i.id.startsWith("g-h"))
  useEffect(() => {
    if (!hasHistory || historyShown.current) return
    historyShown.current = true
    // The conversation read back arrives after the pane opened at the top: go to its end.
    requestAnimationFrame(() => toLatest())
  }, [hasHistory])
  const tools = useRef<Partial<Record<Side, HTMLButtonElement | null>>>({})
  const toggleSide = (t: Side) => setSide((s) => (s === t ? null : t))
  // An artifact's card in the transcript opens the Artifacts panel (Stitch, R8).
  const openArtifacts = useCallback(() => setSide("artifacts"), [])
  // Owner, 11 Dec: "Ask about this session..." (its ... menu, the command palette) opens this session's Ask panel.
  useEffect(() => onAskOpen(sessionId, () => setSide("ask")), [sessionId])
  // CH-03: exactly what this chat was told it remembers, when its Memory panel is open.
  const memoryGiven = useMemoryGiven(sessionId, side === "memory")
  // Closing puts focus back on the button that opened it, so the keyboard does not lose its place.
  const closeRail = () => {
    const was = side
    setSide(null)
    if (was) tools.current[was]?.focus()
  }
  if (!session) return null

  const running = session.state === "running" || session.state === "waiting"
  // A turn that ended can leave subagents or commands working; the session is busy until they finish.
  const background = session.background ?? []
  const busy = running || background.length > 0
  const prs = useMemo(() => prLinks(transcript.items), [transcript.items])
  const ended = session.state === "ended" || session.state === "error"
  const chat = session.kind === "chat"
  const phone = usePhone()
  const panelsFor = (group: ReactNode) => (phone ? <PhonePanels>{group}</PhonePanels> : group)
  // Each artifact a chat saves shows in its panel at once.
  const artifactSaves = transcript.items.filter(
    (i) =>
      i.kind === "tool" && i.name === "mcp__companion__save_artifact" && i.result !== undefined,
  ).length
  // What the chat found on the web and read (W1-10), numbered as Claude is told to cite them.
  const sourceCount = chat ? sourcesOf(transcript.items).length : 0
  const others = list.filter((s) => !panes.includes(s.id))
  // Each item says what it does, so it reads right out of context. A session shown in another pane swaps places.
  const titleMenu: MenuItem[] = [
    ...list
      .filter((s) => s.id !== session.id)
      .map((s) => ({
        // O38: named by its title or project, without its code.
        label: `Show ${s.title ?? s.project} here`,
        onSelect: () => onChangeSession(s.id),
      })),
    ...(panes.length < 3 && index === panes.length - 1
      ? others.map((s) => ({
          label: `Open ${s.title ?? s.project} beside`,
          onSelect: () => openBeside(s.id),
        }))
      : []),
    // B27, B28: a second session in Plan mode reviews this one's uncommitted changes, changing nothing.
    ...(chat || session.local
      ? []
      : [
          { kind: "separator" as const },
          // B29: the project's own test command as the goal, run and fixed until it passes.
          {
            label: "Run the tests until they pass",
            onSelect: () => void runTestsUntilPass(session),
          },
          { label: "Review the changes", onSelect: () => void startReview(session, "review") },
          {
            label: "Security review of the changes",
            onSelect: () => void startReview(session, "security"),
          },
        ]),
    { kind: "separator" },
    ...(panes.length > 1 ? [{ label: "Close this pane", onSelect: () => closePane(index) }] : []),
    // B16: a window of its own, in the Codehouse window only; closing that window brings it back here.
    ...(inShell() && !poppedOut
      ? [
          {
            label: "Pop out into its own window",
            onSelect: () => {
              tellShell(`popout:${session.id}`)
              if (panes.length > 1) closePane(index)
            },
          },
        ]
      : []),
    {
      // REV-046 L3: named for what it does, as /stop is; the Stop button stops the turn only.
      label: "Stop the turn and background tasks",
      disabled: !busy,
      onSelect: () => void send({ type: "stop_session", sessionId: session.id }),
    },
    { label: "Rename...", onSelect: () => setRenaming(true) },
    // T-085: another session in this worktree, beside this one.
    ...(session.worktree && session.kind !== "chat" ? [{ label: "New session in this worktree", onSelect: () => void sessionInWorktree(session.id) }] : []),
    // T-034: a side session takes its latest answer back to the session it came from.
    ...(sideOf(session.id) ? [{ label: "Bring back the answer", onSelect: () => void bringBack(session.id) }] : []),
    // T-019: Claude names it again from its first messages, over the title it has.
    {
      label: "Name it again",
      disabled: !session.sdkSessionId,
      onSelect: () =>
        void nameSession(session, transcript.items, true).then((t) =>
          toast(t ? `Named ${t}.` : "It could not be named now.", { id: "session" }),
        ),
    },
    // Owner, 9 Nov: past the limits in Settings only by a bypass for this session, with a time or a most it may spend.
    session.bypass
      ? { label: "End the limit bypass", onSelect: () => void setBypass(session.id, null) }
      : { label: "Bypass the limits...", onSelect: () => setBypassOpen(true) },
    // D-025: a dead-man timer for Extreme approval: it pauses if nothing is heard from you in time.
    ...(session.extreme
      ? session.deadman
        ? [{ label: `Dead-man timer off (now ${session.deadman.minutes} min)`, onSelect: () => void send({ type: "set_deadman", sessionId: session.id, minutes: null }) }]
        : [5, 15, 30, 60].map((m) => ({
            label: `Dead-man timer: ${m} minutes`,
            onSelect: () => void send({ type: "set_deadman", sessionId: session.id, minutes: m }),
          }))
      : []),
    // B25: carry on until a check passes, while Extreme approval carries on.
    ...(chat
      ? []
      : [
          {
            label: session.goal ? "Change the goal..." : "Set a goal...",
            onSelect: () => setGoalOpen(true),
          },
          // D-023: what Auto and Accept edits may do by themselves.
          { label: session.lease ? "Change the scope lease..." : "Scope lease...", onSelect: () => setLeaseOpen(true) },
        ]),
    {
      label: session.pinned ? "Unpin" : "Pin to the top",
      onSelect: () =>
        void setSessionMeta(
          session,
          { pinned: !session.pinned },
          session.pinned ? `Unpinned ${titleOf(session)}.` : `Pinned ${titleOf(session)}.`,
        ),
    },
    // Persona round, 20 Dec: the tools under headings by what each is for (lib/menuGroups); about 90 in one list.
    { kind: "separator" },
    ...groupMenu([
      { label: "Copy conversation", onSelect: () => void copyConversation(session) },
      {
        label: "Export...",
        onSelect: () =>
          openExport({
            title: titleOf(session),
            cwd: session.cwd,
            sessionId: session.id,
            ...(session.sdkSessionId ? { sdkSessionId: session.sdkSessionId } : {}),
          }),
      },
      ...(chat ? [] : [{ label: "Walkthrough...", onSelect: () => setWalkthrough(true) }]),
      ...(chat ? [] : [{ label: "Audit trail...", onSelect: () => setTimeline(true) }]),
      ...(chat ? [] : [{ label: "Evidence...", onSelect: () => setEvidence(true) }]),
      // D-067: a migration in waves, with each wave's behaviour captured before and compared after.
      ...(chat ? [] : [{ label: "Plan a migration...", onSelect: () => setMigration(true) }]),
      // D-070: what in the scripts will not run in PowerShell 7.
      ...(chat ? [] : [{ label: "Check PowerShell for version 7...", onSelect: () => setPwsh7(true) }]),
      // D-080: the project's ADRs, glossary and instructions as a signed pack.
      ...(chat ? [] : [{ label: "Knowledge pack...", onSelect: () => setKnowledge(true) }]),
      // D-094: where this session's processes connected.
      { label: "Where it connected...", onSelect: () => setEgress(true) },
      // D-079: codebase tours, each step linked to its symbol.
      ...(chat ? [] : [{ label: "Codebase tours...", onSelect: () => setTours(true) }]),
      // E-012: the database schema before and after the change, as an ER diff.
      ...(chat ? [] : [{ label: "Schema changes...", onSelect: () => setSchema(true) }]),
      // E-013: the migrations up and down against a throwaway database.
      ...(chat ? [] : [{ label: "Rehearse migrations...", onSelect: () => setRehearsal(true) }]),
      // E-014: the queries the change adds, with their plans.
      ...(chat ? [] : [{ label: "Query plans...", onSelect: () => setPlans(true) }]),
      // E-015: real-looking personal data in fixtures, and synthetic seed rows.
      ...(chat ? [] : [{ label: "Test data...", onSelect: () => setTestData(true) }]),
      // E-031 to E-036: the app probed against its OpenAPI spec, its mocks, its security gaps and its generated clients.
      ...(chat ? [] : [{ label: "API contract...", onSelect: () => setContract(true) }]),
      // E-038: the project's log lines, searched by words, level and time.
      ...(chat ? [] : [{ label: "Logs...", onSelect: () => setLogsOpen(true) }]),
      // E-040: traces the project's app sends to the receiver on this computer.
      ...(chat ? [] : [{ label: "Traces...", onSelect: () => setTracesOpen(true) }]),
      // E-041: a command run once with the CPU profiler.
      ...(chat ? [] : [{ label: "Profile...", onSelect: () => setProfileOpen(true) }]),
      // E-043: a reproduction test, confirmed failing before the fix and passing after, then locked.
      ...(chat ? [] : [{ label: "Reproduce a bug...", onSelect: () => setReproOpen(true) }]),
      // E-044: git bisect in a scratch worktree.
      ...(chat ? [] : [{ label: "Find the bad commit...", onSelect: () => setBisectOpen(true) }]),
      // E-055: ask Claude for a handover note for the next session in this folder.
      // E-053: the project's playbooks, with a checklist verified at the end.
      ...(chat ? [] : [{ label: "Playbooks...", onSelect: () => setPlaybooksOpen(true) }]),
      // E-046: the project's roles, each its own session in its own worktree.
      ...(chat ? [] : [{ label: "Team...", onSelect: () => setTeamOpen(true) }]),
      // E-047: workflows of roles, gates and approval points.
      ...(chat ? [] : [{ label: "Workflows...", onSelect: () => setWorkflowsOpen(true) }]),
      // E-054: the night's tasks and the morning report.
      ...(chat ? [] : [{ label: "Night shift...", onSelect: () => setNightOpen(true) }]),
      // E-062: an epic broken into ledger stories.
      ...(chat ? [] : [{ label: "Break down an epic...", onSelect: () => setEpicOpen(true) }]),
      // E-056: Azure DevOps and Jira ids linked to the session, its commits and stories.
      ...(chat ? [] : [{ label: "Work items...", onSelect: () => setItemsOpen(true) }]),
      // E-057: the project's definition of done, ticked by hand where only a person can check.
      ...(chat ? [] : [{ label: "Definition of done...", onSelect: () => setDodOpen(true) }]),
      // E-058: whether the change is ready to release.
      ...(chat ? [] : [{ label: "Release readiness...", onSelect: () => setReadyOpen(true) }]),
      { label: "Effort and billing...", onSelect: () => setEffortOpen(true) },
      { label: "Prompt cache...", onSelect: () => setCacheOpen(true) },
      { label: "Merge conflicts...", onSelect: () => setConflictsOpen(true) },
      { label: "Turn timings...", onSelect: () => setTimingsOpen(true) },
      // E-048: one notice when this session's turn ends, on the desktop, the phone and the push channels.
      {
        label: "Tell me when this one finishes",
        checked: session.watched === true,
        onSelect: () => void send({ type: "watch_session", sessionId: session.id, on: session.watched !== true }),
      },
      { label: "Duplicate work...", onSelect: () => setDupesOpen(true) },
      ...(chat ? [] : [{ label: "Project notes...", onSelect: () => setNotesOpen(true) }]),
      {
        label: "Follow the agent",
        checked: follow,
        onSelect: () => {
          // From the next file on: turning it on does not jump back to one already read.
          followed.current = lastTool?.id
          setFollow((f) => !f)
        },
      },
      { label: "Status line...", onSelect: () => setStatusOpen(true) },
      { label: "Background tasks...", onSelect: () => setTasksOpen(true) },
      ...(chat ? [] : [{ label: "Agents...", onSelect: () => setAgentsOpen(true) }]),
      ...(chat ? [] : [{ label: "Memory and CLAUDE.md...", onSelect: () => setMemoryOpen(true) }]),
      { label: "AI system register...", onSelect: () => setRegisterOpen(true) },
      ...(chat ? [] : [{ label: "Third-party notices...", onSelect: () => setNoticesOpen(true) }]),
      { label: "Retention and legal hold...", onSelect: () => setRetentionOpen(true) },
      ...(chat ? [] : [{ label: "Meeting notes to backlog...", onSelect: () => setMeetingOpen(true) }]),
      ...(chat ? [] : [{ label: "Sequence diagram from code...", onSelect: () => setSequenceOpen(true) }]),
      { label: "Industry packs...", onSelect: () => setIndustryOpen(true) },
      { label: "Topics to learn...", onSelect: () => setSkillsOpen(true) },
      ...(chat ? [] : [{ label: "Explain the change...", onSelect: () => setTeachOpen(true) }]),
      ...(chat ? [] : [{ label: "Start a tutor session...", onSelect: () => setTutorOpen(true) }]),
      ...(chat ? [] : [{ label: "Onboarding path...", onSelect: () => setOnboardingOpen(true) }]),
      ...(chat ? [] : [{ label: "How this repository does things...", onSelect: () => setPatternsOpen(true) }]),
      { label: "Handover pack...", onSelect: () => setHandoverOpen(true) },
      { label: "Policy exceptions...", onSelect: () => setExceptionsOpen(true) },
      { label: "Today's plan...", onSelect: () => setPlanOpen(true) },
      {
        label: hideWhenSharing ? "Show this session while sharing" : "Hide this session while sharing",
        onSelect: () => {
          setHidden(session.id, !hideWhenSharing)
          setHideWhenSharing(!hideWhenSharing)
        },
      },
      ...(chat ? [] : [{ label: "Suggest reviewers...", onSelect: () => setReviewersOpen(true) }]),
      ...(chat ? [] : [{ label: "Tests...", onSelect: () => setTestsOpen(true) }]),
      ...(chat ? [] : [{ label: "Debug...", onSelect: () => setDebugOpen(true) }]),
      ...(chat ? [] : [{ label: "Share and publish...", onSelect: () => setShareOpen(true) }]),
      ...(chat ? [] : [{ label: "Ask for a handover note", onSelect: () => void send({ type: "handover_ask", sessionId: session.id }) }]),
      // E-022: misconfigurations in the project's infrastructure code.
      ...(chat ? [] : [{ label: "Infrastructure checks...", onSelect: () => setIacCheck(true) }]),
      // E-025: the tools this computer has against what the project asks for.
      ...(chat ? [] : [{ label: "Environment...", onSelect: () => setEnvironment(true) }]),
      // E-029: what this session left running, with its ports.
      ...(chat ? [] : [{ label: "Ports and processes...", onSelect: () => setProcesses(true) }]),
      ...(chat ? [] : [{ label: "Requirements...", onSelect: () => setRequirements(true) }]),
      ...(chat ? [] : [{ label: "Architecture...", onSelect: () => setArchitecture(true) }]),
      ...(chat ? [] : [{ label: "Decisions...", onSelect: () => setDecisions(true) }]),
      ...(chat || session.testsFirst ? [] : [{ label: "Tests first...", onSelect: () => setTestsFirst(true) }]),
    ]),
    { kind: "separator" },
    {
      label: "Larger text",
      disabled: view.size >= SIZES[SIZES.length - 1]!,
      onSelect: () => setView({ ...view, size: stepSize(view.size, 1) }),
    },
    {
      label: "Smaller text",
      disabled: view.size <= SIZES[0]!,
      onSelect: () => setView({ ...view, size: stepSize(view.size, -1) }),
    },
    {
      label: view.density === "compact" ? "Comfortable spacing" : "Compact spacing",
      onSelect: () =>
        setView({ ...view, density: view.density === "compact" ? "comfortable" : "compact" }),
    },
    { kind: "separator" },
    ...(["summary", "normal", "verbose", "failures"] as const).map((d) => ({
      label: DETAIL_LABEL[d],
      checked: view.detail === d,
      onSelect: () => setView({ ...view, detail: d }),
    })),
    { kind: "separator" },
    // Owner, 17 Dec: a closed session can be opened again, on the same conversation.
    session.state === "ended"
      ? { label: "Reopen", onSelect: () => void reopenSession(session) }
      : {
          label: "Close session",
          danger: true,
          onSelect: () => void closeSession(session),
        },
    { label: "Archive", danger: true, onSelect: () => void archiveSession(session) },
  ]

  const paneStateText = session.paused
    ? "Paused"
    : session.state === "idle" && background.length
      ? "Working in the background"
      : STATE_WORDS[session.state]
  // Owner, 9 Dec (ADR 0087): on a phone this is a sheet on top of the session, never a column beside it.
  const rail = (
    <aside
      id={`rail-${session.id}`}
      aria-label={side ? SIDE_LABEL[side] : "Files"}
      className="pane-rail relative min-h-0 min-w-0 grid-rows-[auto_1fr] border-l border-line bg-s1"
      onKeyDown={(e) => {
        if (e.key === "Escape" && side) {
          e.stopPropagation()
          closeRail()
        }
      }}
    >
      <SideResizer label={side ? SIDE_LABEL[side] : "Files"} />
      <div className="flex items-center justify-between border-b border-line px-4 py-2">
        <h2 className="m-0 text-[15px]">{side ? SIDE_LABEL[side] : "Files"}</h2>
        <button type="button" className="btn !min-h-7 !text-[13px]" onClick={closeRail}>
          Close
        </button>
      </div>
      <div
        className={clsx(
          "min-h-0 p-4",
          side === "terminal" ? "overflow-hidden" : "overflow-auto",
        )}
      >
        {side === "ask" ? (
          <AskPane session={session} />
        ) : side === "details" ? (
          <SessionDetails
            session={session}
            chat={chat}
            onOpenChanges={chat ? undefined : () => toggleSide("changes")}
          />
        ) : side === "artifacts" ? (
          <ArtifactsPane sessionId={session.id} refresh={artifactSaves} />
        ) : side === "sources" ? (
          <SourcesPane items={transcript.items} sessionId={session.id} />
        ) : side === "memory" ? (
          <MemoryGiven entries={memoryGiven} />
        ) : side === "terminal" ? (
          <TerminalPane sessionId={session.id} cwd={session.cwd} />
        ) : side === "changes" ? (
          <ChangesPane sessionId={session.id} cwd={session.cwd} />
        ) : side === "search" ? (
          <SearchPane sessionId={session.id} onOpen={setOpened} />
        ) : side === "git" ? (
          <GitPane sessionId={session.id} onOpen={setOpened} />
        ) : side === "files" ? (
          <FilesPanel
            sessionId={session.id}
            cwd={session.cwd}
            items={transcript.items}
            onOpen={setOpened}
          />
        ) : (
          <>
            <TodoPanel todos={transcript.todos} />
            <SessionFacts sessionId={session.id} />
          </>
        )}
      </div>
    </aside>
  )

  // The session's model, effort, mode and level: under the prompt box, or on a phone in the Session sheet (owner, 12 Dec).
  const settingsBar = (
            <div className="composer-bar" role="group" aria-label="Model, effort and mode">
              <ContextMeter
                sessionId={session.id}
                state={session.state}
                pending={session.compactPending === true}
                chat={session.kind === "chat"}
              />
              <label className="composer-pick" title="Model">
                <span className="sr-only">Model</span>
                <select
                  className="composer-select"
                  data-picker="model"
                  data-session={session.id}
                  value={
                    models.some((m) => m.id === (session.model ?? "")) ? (session.model ?? "") : ""
                  }
                  disabled={ended}
                  onChange={(e) =>
                    void send({
                      type: "set_model",
                      sessionId: session.id,
                      ...(e.target.value ? { model: e.target.value } : {}),
                    })
                  }
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              {/* A model on this computer has no effort to set (B18), so the picker is not offered for it. */}
              {session.local ? null : (
                <label className="composer-pick" title="Effort: how hard Claude thinks">
                  <span className="sr-only">Effort</span>
                  <select
                    className="composer-select"
                    data-picker="effort"
                    data-session={session.id}
                    value={session.effort ?? ""}
                    disabled={ended}
                    onChange={(e) =>
                      e.target.value &&
                      void send({
                        type: "set_effort",
                        sessionId: session.id,
                        effort: e.target.value as EffortId,
                      })
                    }
                  >
                    <option value="" disabled>
                      Model default
                    </option>
                    {EFFORTS.map((x) => (
                      <option
                        key={x.id}
                        value={x.id}
                        // Above the cap in Settings: shown, so you know it exists, but not chosen (B18).
                        disabled={
                          session.effortCap !== undefined && aboveCap(x.id, session.effortCap)
                        }
                      >
                        {x.label} effort
                        {session.effortCap !== undefined && aboveCap(x.id, session.effortCap)
                          ? " (above the limit in Settings)"
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {session.local ? null : (
                <button
                  type="button"
                  className="composer-select"
                  data-picker="fast"
                  aria-pressed={session.fast === true}
                  disabled={ended}
                  title={fastTitle(session)}
                  onClick={() => void send({ type: "set_fast", sessionId: session.id, on: session.fast !== true })}
                >
                  Fast{session.fast && session.fastState === "cooldown" ? " (cooling down)" : ""}
                </button>
              )}
              {chat ? (
                <span className="composer-pick">Plan mode, always, in a chat</span>
              ) : (
                <label className="composer-pick" title="Mode: what Claude may do without asking you">
                  <span className="sr-only">Mode</span>
                  <select
                    className="composer-select"
                    data-picker="mode"
                    data-session={session.id}
                    value={uiModeOf(session)}
                    disabled={ended}
                    onChange={(e) => void changeMode(session, e.target.value as UiMode)}
                  >
                    {MODE_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {session.resources ? (
                <label className="composer-pick" title={LEVEL_NOTES[session.resources as Level]}>
                  <span className="sr-only">This PC’s processor and memory</span>
                  <select
                    className="composer-select"
                    value={session.resources}
                    disabled={ended}
                    aria-describedby={`lvl-${session.id}`}
                    onChange={(e) => void changeResources(session.id, e.target.value as Level)}
                  >
                    {LEVEL_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {session.resources ? (
                // What the level means, said where you choose it (owner, 1 Nov): in its tooltip and to a screen reader, so the
                // line stays short (owner, 3 Nov).
                <span id={`lvl-${session.id}`} className="sr-only">
                  {LEVEL_NOTES[session.resources as Level]}
                </span>
              ) : null}
              {ended ? null : <LoadBars sessionId={session.id} />}
              <span className="ml-auto flex items-center gap-2">
                <PlanMeter
                  account={session.account ?? MAIN_ACCOUNT}
                  idle={session.state === "idle"}
                />
                <button
                  type="button"
                  className="btn composer-icon composer-icon-sm"
                  aria-label="Hide settings"
                  title="Hide settings"
                  onClick={() => setBarFolded(true)}
                >
                  <Icon name="close" size={12} />
                </button>
                <StopButton sessionId={session.id} busy={busy} />
              </span>
            </div>  )
  return (
    <div
      ref={paneRef}
      onPointerDown={() => noteActive(session.id)}
      onKeyDown={(e) => {
        noteActive(session.id)
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") {
          e.preventDefault()
          setFinding(true)
        }
      }}
      // One column as wide as the pane: an auto column grew to its widest content, so with two panes the request card
      // and the prompt area ran over the next pane (16 Nov).
      className="pane relative grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_minmax(0,1fr)_auto]"
      // Owner, 9 Dec (ADR 0087): on a phone the side panel and the viewer are sheets on top, so the pane never splits.
      data-rail={side && !phone ? "open" : undefined}
      data-density={view.density}
      style={{ "--pane-scale": view.size / 100 } as React.CSSProperties}
      data-side={side ?? "none"}
      data-viewer={opened && !phone ? "" : undefined}
      aria-label={`Session ${session.project}`}
    >
      {/* O21: what this session runs on, its context, connectors, changes and background work. */}
      <header className="pane-head">
        {/* O55: on a phone the session fills the screen, and its head starts with the way back to the list. */}
        {phone ? <PhoneSessionBack session={session} /> : null}
        <SessionCode session={session} className="!text-[16px]" />
        {/* Never narrower than the name and its state: the side panel buttons wrap below instead. */}
        <span className="grid min-w-[11rem] flex-1">
          <Menu
            // UX audit, 19 Dec: the name starts with what the button shows (title and state), then what it offers.
            label={`${titleOf(session)} ${paneStateText}: switch, open beside, rename, interrupt or close`}
            className="pane-title"
            button={
              <>
                <span className="min-w-[6ch] truncate">{titleOf(session)}</span>{" "}
                <span className="pane-state shrink-0 text-[12.5px] font-normal text-mut" data-state={session.paused ? "paused" : session.state === "idle" && background.length ? "running" : session.state}>
                  {paneStateText}
                </span>
                <span aria-hidden="true" className="text-[12px]">
                  &#9662;
                </span>
              </>
            }
            items={titleMenu}
          />
          {chat && session.local ? (
            // A model on this computer, named as text: no vendor logo (ADR 0011).
            <span className="pane-sub truncate text-xs text-mut">
              <span className="mr-1.5 rounded border border-line px-1.5 py-px font-medium text-tx">
                {session.localLabel ?? "On this computer"} · {session.model}
              </span>
              A chat in Plan mode: it reads files, and never changes them or searches the web
            </span>
          ) : chat && session.about ? (
            // Ask about code (owner, 6 Nov): which session it is about, and that it changes nothing.
            <span className="pane-sub truncate text-xs text-mut">
              About the code session {session.about.title}: Claude reads its files and what was said
              in it, and never changes anything
            </span>
          ) : chat ? (
            <span className="pane-sub truncate text-xs text-mut">
              {session.research ? "A research chat" : "A chat"}
              {session.chatProject ? ` in the project ${session.chatProject}` : ""}, in Plan mode:
              Claude reads and searches, and never changes files
            </span>
          ) : (
            <span className="pane-sub mono truncate text-xs text-mut">{session.cwd}</span>
          )}
          {/* T-078: the pull requests this session opened, as one small button (owner, 16 Nov). */}
          <PrLinksMenu prs={prs} />
        </span>
        {/* A chat has no project, so none of the project panels; it has what it made to show you. */}
        {/* O55: on a phone they are one Panels button, which opens them as a sheet. Owner, 16 Dec: on a computer they are
            icons alone in one segmented control, as the sidebar's sections are, each name its tooltip and what a screen
            reader says; the phone's sheet lists them with their names. */}
        {panelsFor(chat ? (
          <span role="group" aria-label="Side panels" className="pane-tools">
            <button
              ref={(el) => {
                tools.current.artifacts = el
              }}
              type="button"
              className="pane-tool"
              aria-pressed={side === "artifacts"}
              aria-controls={`rail-${session.id}`}
              onClick={() => toggleSide("artifacts")}
              title="Artifacts"
            >
              <Icon name="artifacts" size={16} />
              <span className="pane-tool-label">Artifacts</span>
            </button>
            <button
              ref={(el) => {
                tools.current.sources = el
              }}
              type="button"
              className="pane-tool"
              aria-pressed={side === "sources"}
              aria-controls={`rail-${session.id}`}
              onClick={() => toggleSide("sources")}
              title={sourceCount ? `Sources, ${sourceCount}` : "Sources"}
            >
              <Icon name="sources" size={16} />
              <span className="pane-tool-label">Sources{sourceCount ? ` ${sourceCount}` : ""}</span>
              {sourceCount ? (
                <span className="pane-tool-count" aria-hidden="true">
                  {sourceCount}
                </span>
              ) : null}
            </button>
            <button
              ref={(el) => {
                tools.current.memory = el
              }}
              type="button"
              className="pane-tool"
              aria-pressed={side === "memory"}
              aria-controls={`rail-${session.id}`}
              onClick={() => toggleSide("memory")}
              title="Memory"
            >
              <Icon name="memory" size={16} />
              <span className="pane-tool-label">Memory</span>
            </button>
            <button
              ref={(el) => {
                tools.current.details = el
              }}
              type="button"
              className="pane-tool"
              aria-pressed={side === "details"}
              aria-controls={`rail-${session.id}`}
              onClick={() => toggleSide("details")}
              title="Details"
            >
              <Icon name="usage" size={16} />
              <span className="pane-tool-label">Details</span>
            </button>
          </span>
        ) : (
          <span role="group" aria-label="Side panels" className="pane-tools">
            {/* T-058: a coding session shows what it made to show you too. */}
            {/* Owner, 11 Dec: Ask about code is a button on every code session, its questions in the side panel. */}
            {(["plan", "files", "search", "changes", "git", "terminal", "artifacts", "ask"] as const).map((t) => (
              <button
                key={t}
                ref={(el) => {
                  tools.current[t] = el
                }}
                type="button"
                className="pane-tool"
                aria-pressed={side === t}
                aria-controls={`rail-${session.id}`}
                onClick={() => toggleSide(t)}
                title={SIDE_LABEL[t]}
              >
                <Icon name={SIDE_ICON[t]} size={16} />
                <span className="pane-tool-label">{SIDE_LABEL[t]}</span>
              </button>
            ))}
            {/* O42: what happened, summed up every ten minutes; hidden until you open it. */}
            <button type="button" className="pane-tool" aria-pressed={summaries} title="Timeline" onClick={() => setSummaries((o) => !o)}>
              <Icon name="timeline" size={16} />
              <span className="pane-tool-label">Timeline</span>
            </button>
            <button
              type="button"
              className="pane-tool"
              aria-pressed={opened?.kind === "browser"}
              title="Browser"
              onClick={() =>
                setOpened(
                  opened?.kind === "browser" ? undefined : { kind: "browser", url: lastUrl },
                )
              }
            >
              <Icon name="browser" size={16} />
              <span className="pane-tool-label">Browser</span>
            </button>
            <button
              ref={(el) => {
                tools.current.details = el
              }}
              type="button"
              className="pane-tool"
              aria-pressed={side === "details"}
              aria-controls={`rail-${session.id}`}
              onClick={() => toggleSide("details")}
              title="Details"
            >
              <Icon name="usage" size={16} />
              <span className="pane-tool-label">Details</span>
            </button>
          </span>
        ))}
      </header>
      {/* R-496 (owner FI-149): every panel opened under the header shares one row of its own, at most half the pane, and
          scrolls there. The pane is a grid with a row for the header, one for these, one for the session's own text and
          one for the foot; before, each panel was a grid item of its own and took the text's row, leaving it no height.
          The programme session's HQ-managed sessions button is always there, so its text was never seen. */}
      <div className="pane-extras min-h-0 max-h-[50vh] overflow-auto" data-pane-extras="">
      {/* N35 (Everworld R-442): the programme session holds every other session HQ manages, here and nowhere else. */}
      {session.hq === "programme" ? (
        hqOpen ? (
          <div className="px-3">
            <HqPanel onClose={() => setHqOpen(false)} />
          </div>
        ) : (
          <div className="px-3 pt-1">
            <button type="button" className="btn" onClick={() => setHqOpen(true)}>
              HQ-managed sessions ({hqCount})
            </button>
          </div>
        )
      ) : null}
      {walkthrough ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <Walkthrough sessionId={session.id} onClose={() => setWalkthrough(false)} />
        </div>
      ) : null}
      {timeline ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <Timeline sessionId={session.id} onClose={() => setTimeline(false)} />
        </div>
      ) : null}
      {summaries ? (
        <div className="px-3 pt-2">
          <SummaryTimeline
            sessionId={session.id}
            onClose={() => setSummaries(false)}
            onAuditTrail={() => {
              setSummaries(false)
              setTimeline(true)
            }}
          />
        </div>
      ) : null}
      {testsFirst ? (
        <div className="px-3 pt-2">
          <TestsFirstStart sessionId={session.id} {...(session.goal ? { goal: session.goal } : {})} onClose={() => setTestsFirst(false)} />
        </div>
      ) : null}
      {decisions ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <Decisions sessionId={session.id} onClose={() => setDecisions(false)} />
        </div>
      ) : null}
      {architecture ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <Architecture sessionId={session.id} onClose={() => setArchitecture(false)} />
        </div>
      ) : null}
      {requirements ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <Requirements sessionId={session.id} onClose={() => setRequirements(false)} />
        </div>
      ) : null}
      {processes ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ProcessesPanel sessionId={session.id} onClose={() => setProcesses(false)} />
        </div>
      ) : null}
      {environment ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <EnvironmentPanel sessionId={session.id} onClose={() => setEnvironment(false)} />
        </div>
      ) : null}
      {tours ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ToursPanel sessionId={session.id} onOpen={(file, line) => setOpened({ kind: "file", rel: file, line })} onClose={() => setTours(false)} />
        </div>
      ) : null}
      {schema ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <SchemaDiffPanel sessionId={session.id} onOpenArtifacts={openArtifacts} onClose={() => setSchema(false)} />
        </div>
      ) : null}
      {iacCheck ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <IacCheckPanel sessionId={session.id} onOpen={(file, line) => setOpened({ kind: "file", rel: file, line })} onClose={() => setIacCheck(false)} />
        </div>
      ) : null}
      {readyOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ReadinessPanel sessionId={session.id} onClose={() => setReadyOpen(false)} />
        </div>
      ) : null}
      {memoryOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <MemoryPanel sessionId={session.id} onClose={() => setMemoryOpen(false)} />
        </div>
      ) : null}
      {agentsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <AgentsPanel sessionId={session.id} onClose={() => setAgentsOpen(false)} />
        </div>
      ) : null}
      {tasksOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <TasksPanel onClose={() => setTasksOpen(false)} />
        </div>
      ) : null}
      {statusOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <StatusLinePanel onClose={() => setStatusOpen(false)} />
        </div>
      ) : null}
      {effortOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <EffortPanel sessionId={session.id} project={session.project} onClose={() => setEffortOpen(false)} />
        </div>
      ) : null}
      {cacheOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <CachePanel sessionId={session.id} onClose={() => setCacheOpen(false)} />
        </div>
      ) : null}
      {conflictsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ConflictPanel sessionId={session.id} onClose={() => setConflictsOpen(false)} />
        </div>
      ) : null}
      {timingsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <TurnTimings sessionId={session.id} onClose={() => setTimingsOpen(false)} />
        </div>
      ) : null}
      {dupesOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <DuplicatesPanel sessionId={session.id} onClose={() => setDupesOpen(false)} />
        </div>
      ) : null}
      {notesOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ProjectNotes sessionId={session.id} onClose={() => setNotesOpen(false)} />
        </div>
      ) : null}
      {registerOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <AiRegisterPanel sessionId={session.id} project={session.project} onClose={() => setRegisterOpen(false)} />
        </div>
      ) : null}
      {noticesOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <NoticesPanel sessionId={session.id} onClose={() => setNoticesOpen(false)} />
        </div>
      ) : null}
      {retentionOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <RetentionPanel sessionId={session.id} onClose={() => setRetentionOpen(false)} />
        </div>
      ) : null}
      {meetingOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <MeetingNotesPanel sessionId={session.id} onClose={() => setMeetingOpen(false)} />
        </div>
      ) : null}
      {sequenceOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <SequencePanel sessionId={session.id} onOpenArtifacts={openArtifacts} onClose={() => setSequenceOpen(false)} />
        </div>
      ) : null}
      {industryOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <IndustryPacksPanel onClose={() => setIndustryOpen(false)} />
        </div>
      ) : null}
      {skillsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <SkillsPanel onClose={() => setSkillsOpen(false)} />
        </div>
      ) : null}
      {teachOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <TeachBackPanel sessionId={session.id} onClose={() => setTeachOpen(false)} />
        </div>
      ) : null}
      {tutorOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <TutorPanel sessionId={session.id} onClose={() => setTutorOpen(false)} />
        </div>
      ) : null}
      {onboardingOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <OnboardingPanel
            sessionId={session.id}
            onOpen={(file, line) => setOpened({ kind: "file", rel: file, ...(line ? { line } : {}) })}
            onOpenTours={() => setTours(true)}
            onClose={() => setOnboardingOpen(false)}
          />
        </div>
      ) : null}
      {patternsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <PatternCardsPanel sessionId={session.id} onOpen={(file, line) => setOpened({ kind: "file", rel: file, line })} onClose={() => setPatternsOpen(false)} />
        </div>
      ) : null}
      {handoverOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <HandoverPackPanel onClose={() => setHandoverOpen(false)} />
        </div>
      ) : null}
      {exceptionsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ExceptionsPanel onClose={() => setExceptionsOpen(false)} />
        </div>
      ) : null}
      {reviewersOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ReviewersPanel sessionId={session.id} onClose={() => setReviewersOpen(false)} />
        </div>
      ) : null}
      {testsOpen ? (
        <div className="max-h-[70vh] overflow-auto px-3 pt-2">
          <TestExplorerPanel sessionId={session.id} onClose={() => setTestsOpen(false)} />
        </div>
      ) : null}
      {debugOpen ? (
        <div className="max-h-[70vh] overflow-auto px-3 pt-2">
          <DebugPanel sessionId={session.id} onClose={() => setDebugOpen(false)} />
        </div>
      ) : null}
      {shareOpen ? (
        <div className="max-h-[70vh] overflow-auto px-3 pt-2">
          <SharePanel sessionId={session.id} onClose={() => setShareOpen(false)} />
        </div>
      ) : null}
      {planOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <DailyPlanPanel onClose={() => setPlanOpen(false)} />
        </div>
      ) : null}
      {dodOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <DodPanel sessionId={session.id} onClose={() => setDodOpen(false)} />
        </div>
      ) : null}
      {itemsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <WorkItemsPanel sessionId={session.id} onClose={() => setItemsOpen(false)} />
        </div>
      ) : null}
      {epicOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <EpicPanel sessionId={session.id} onClose={() => setEpicOpen(false)} />
        </div>
      ) : null}
      {nightOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <NightPanel folder={session.cwd} onClose={() => setNightOpen(false)} />
        </div>
      ) : null}
      {workflowsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <WorkflowsPanel sessionId={session.id} onClose={() => setWorkflowsOpen(false)} />
        </div>
      ) : null}
      {teamOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <TeamPanel sessionId={session.id} onClose={() => setTeamOpen(false)} />
        </div>
      ) : null}
      {playbooksOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <PlaybooksPanel sessionId={session.id} onClose={() => setPlaybooksOpen(false)} />
        </div>
      ) : null}
      {bisectOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <BisectPanel sessionId={session.id} onClose={() => setBisectOpen(false)} />
        </div>
      ) : null}
      {reproOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ReproPanel sessionId={session.id} onClose={() => setReproOpen(false)} />
        </div>
      ) : null}
      {profileOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ProfilePanel sessionId={session.id} onClose={() => setProfileOpen(false)} />
        </div>
      ) : null}
      {tracesOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <TracesPanel sessionId={session.id} onClose={() => setTracesOpen(false)} />
        </div>
      ) : null}
      {logsOpen ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <LogsPanel sessionId={session.id} onClose={() => setLogsOpen(false)} />
        </div>
      ) : null}
      {contract ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <ContractProbePanel sessionId={session.id} onClose={() => setContract(false)} />
        </div>
      ) : null}
      {testData ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <TestDataPanel sessionId={session.id} onOpen={(file, line) => setOpened({ kind: "file", rel: file, line })} onClose={() => setTestData(false)} />
        </div>
      ) : null}
      {plans ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <QueryPlanPanel sessionId={session.id} onOpen={(file, line) => setOpened({ kind: "file", rel: file, line })} onClose={() => setPlans(false)} />
        </div>
      ) : null}
      {rehearsal ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <RehearsalPanel sessionId={session.id} onClose={() => setRehearsal(false)} />
        </div>
      ) : null}
      {egress ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <EgressPanel sessionId={session.id} onClose={() => setEgress(false)} />
        </div>
      ) : null}
      {knowledge ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <KnowledgePanel sessionId={session.id} onClose={() => setKnowledge(false)} />
        </div>
      ) : null}
      {pwsh7 ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <PwshModernisePanel sessionId={session.id} onClose={() => setPwsh7(false)} />
        </div>
      ) : null}
      {migration ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <MigrationPanel sessionId={session.id} onClose={() => setMigration(false)} />
        </div>
      ) : null}
      {evidence ? (
        <div className="max-h-[60vh] overflow-auto px-3 pt-2">
          <Evidence sessionId={session.id} onClose={() => setEvidence(false)} />
        </div>
      ) : null}
      {leaseOpen ? (
        <LeaseDialog
          current={session.lease}
          onClose={() => setLeaseOpen(false)}
          onSave={(lease) =>
            void send({ type: "set_lease", sessionId: session.id, paths: lease?.paths ?? null, commands: lease?.commands ?? null }).then((r) =>
              r.ok ? toast(lease ? "Scope lease set" : "Scope lease cleared") : toast.error(r.error?.message ?? "The scope lease was not changed"),
            )
          }
        />
      ) : null}
      {goalOpen ? (
        <GoalDialog
          current={session.goal}
          extreme={session.extreme === true}
          onClose={() => setGoalOpen(false)}
          onSave={(check) =>
            void send({ type: "set_goal", sessionId: session.id, check }).then((r) =>
              r.ok
                ? toast(check ? `Goal set: carry on until ${check} passes.` : "Goal cleared.")
                : toast.error(r.error?.message ?? "The goal was not changed"),
            )
          }
        />
      ) : null}
      {renaming ? (
        <RenameDialog
          current={session.title}
          fallback={session.project}
          onClose={() => setRenaming(false)}
          onSave={(title) =>
            void setSessionMeta(
              session,
              { title },
              title ? `Renamed to ${title}.` : `${session.project} has its own name again.`,
            )
          }
        />
      ) : null}

      </div>
      <div className="pane-body min-h-0" style={{ ["--side-w" as string]: `${sideWidth}px` }}>
        <DetailView.Provider value={view.detail}>
          <OpenLocalPage.Provider value={openLocalPage}>
            <section
              aria-label="Transcript"
              className="pane-transcript relative min-h-0"
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "End") {
                  // Mac fork: Command too
                  e.preventDefault()
                  toLatest()
                }
              }}
            >
              <RecapCard sessionId={session.id} />
              <SideAnswerCard sessionId={session.id} />
              <RetryBanner retry={transcript.retry} />
              {finding ? (
                <FindBar
                  query={findQuery}
                  count={hits.length}
                  at={Math.min(findAt, Math.max(0, hits.length - 1))}
                  onQuery={(q) => {
                    setFindQuery(q)
                    setFindAt(0)
                  }}
                  onStep={stepFind}
                  onClose={closeFind}
                />
              ) : null}
              {hiddenNow ? (
                <p className="m-auto p-6 text-mut" role="status">
                  This session is hidden while you share your screen. Turn screen-share safe mode off to see it.
                </p>
              ) : (
              <BranchSteps.Provider value={{ sessionId: session.id, steps: branchSteps }}>
                {(() => {
                  // One message as drawn in either list.
                  const itemAt = (index: number, it: (typeof shownItems)[number]) => (
                    <div
                      className={clsx(
                        "pane-item mx-auto max-w-[var(--transcript-width,860px)]",
                        hitSet.has(index) && "find-hit",
                        index === current && "find-current",
                        finals.has(index) && "final-reply",
                      )}
                    >
                      {it.kind === "group" ? (
                        <ToolGroup
                          tools={it.tools}
                          onOpenArtifact={openArtifacts}
                          onOpenFile={(file) => {
                            // A file outside the folder opens by its full path; the Host lets the pane read it only if
                            // this session wrote or edited it (owner, 4 Nov).
                            setOpened({ kind: "file", rel: relInside(session.cwd, file) ?? file })
                          }}
                        />
                      ) : (
                        <ItemView item={it} sessionId={session.id} />
                      )}
                    </div>
                  )
                  return screenReader ? (
                    // Screen reader mode (B40): every message in order, in one plain list a screen reader can move through.
                    <ol
                      className="pane-linear m-0 h-full list-none overflow-y-auto p-0"
                      aria-label="Conversation"
                    >
                      {shownItems.length === 0 ? (
                        <li className="mx-auto max-w-[var(--transcript-width,860px)] p-6 text-mut" role="status">
                          {historyLoading ? "Loading this conversation..." : "Nothing yet. Write a prompt below to start the work."}
                        </li>
                      ) : null}
                      {historyMore && selected ? (
                        <li className="mx-auto max-w-[var(--transcript-width,860px)] p-2">
                          <button type="button" className="btn" onClick={() => void loadOlder(selected)}>
                            Load earlier messages
                          </button>
                        </li>
                      ) : null}
                      {shownItems.map((it, index) => (
                        <li key={`${view.detail}:${it.id}`}>{itemAt(index, it)}</li>
                      ))}
                    </ol>
                  ) : (
                    <Virtuoso
                      ref={scroller}
                      className="transcript-scroller"
                      style={{ height: "100%" }}
                      data={shownItems}
                      // At once, not smoothly (owner, 4 Dec: scrolled to the bottom, it jumped back up): a smooth scroll
                      // begun as output arrived could still be heading for an earlier, higher end once the list had moved
                      // to the new one, which in the Mac window's Safari engine showed as a jump up.
                      followOutput={() => (following.current ? "auto" : false)} // Mac fork
                      // Mac fork: a trackpad scrolls a few pixels at a time, so within the 80 px below the output kept
                      // pulled you back down; scrolling up stops following at once, and scrolling down at the end starts it.
                      onWheel={(e) => {
                        if (e.deltaY < 0) following.current = false
                        else if (e.deltaY > 0 && atEnd) following.current = true
                      }}
                      // Owner, 27 Dec: "The CNW iOS screen jumps around when I am scrolling back up through a running
                      // session." A finger sends no wheel, so the list went on following new output, pulling the view
                      // back down, until the drag had gone 80 px up. Dragging the conversation down (to read what came
                      // before) stops following at once, as the wheel does; reaching the end again follows again.
                      onTouchStart={(e) => {
                        touchY.current = e.touches[0]?.clientY
                      }}
                      onTouchMove={(e) => {
                        const y = e.touches[0]?.clientY
                        if (touchY.current !== undefined && y !== undefined && y - touchY.current > 4) following.current = false
                      }}
                      // Mac fork (owner, 9 Dec: "i can't get to the bottom of the pane"): Safari's engine scrolls only as far
                      // as the messages drawn, not over the space the list keeps for those not drawn yet, so at the end it
                      // stopped short. Drawing well past what is in view means the end's messages are drawn before you
                      // reach them.
                      increaseViewportBy={END_REACH}
                      atBottomThreshold={80}
                      atBottomStateChange={(b) => {
                        following.current = b
                        setAtEnd(b)
                      }}
                      // A message that grows once shown (a picture loading, a tool line opened) keeps the end in view too,
                      // unless you have scrolled up to read.
                      totalListHeightChanged={() => {
                        if (following.current) toLatest()
                      }}
                      initialTopMostItemIndex={Math.max(0, shownItems.length - 1)}
                      // N33: at the top of what is shown, the page before is read, when there is one.
                      startReached={() => {
                        if (olderFor.current) void loadOlder(olderFor.current)
                      }}
                      computeItemKey={(_, it) => `${view.detail}:${it.id}`}
                      itemContent={itemAt}
                      components={{
                        EmptyPlaceholder: () => (
                          <p className="mx-auto max-w-[var(--transcript-width,860px)] p-6 text-mut" role="status">
                            {historyLoading ? "Loading this conversation..." : "Nothing yet. Write a prompt below to start the work."}
                          </p>
                        ),
                      }}
                    />
                  )
                })()}
              </BranchSteps.Provider>
              )}
              {atEnd || shownItems.length === 0 ? null : (
                <button
                  type="button"
                  className="jump-latest"
                  aria-label="Jump to latest"
                  onClick={() => toLatest(true)}
                >
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path
                      d="M8 2.5v10M3.5 8.5 8 13l4.5-4.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              )}
            </section>
          </OpenLocalPage.Provider>
        </DetailView.Provider>
        {opened ? (
          phone ? (
            <PhoneSheet kind="full" label={opened.kind === "file" ? `File ${opened.rel}` : "Browser"} onClose={() => setOpened(undefined)}>
              <Viewer
            key={opened.kind === "file" ? `${opened.rel}:${opened.line ?? ""}` : "browser"}
            sessionId={session.id}
            opened={opened}
            onClose={() => setOpened(undefined)}
            onNavigate={setOpened}
          />
            </PhoneSheet>
          ) : (
            <Viewer
            key={opened.kind === "file" ? `${opened.rel}:${opened.line ?? ""}` : "browser"}
            sessionId={session.id}
            opened={opened}
            onClose={() => setOpened(undefined)}
            onNavigate={setOpened}
          />
          )
        ) : null}
        {phone ? (side ? <PhoneSheet label={SIDE_LABEL[side]} title={SIDE_LABEL[side]} onClose={closeRail}>{rail}</PhoneSheet> : null) : rail}
      </div>

      <CompareBar sessionId={session.id} />
      <footer className="bg-s1 px-3 pb-2 pt-1.5">
        {session.state === "error" ? <StoppedLine session={session} /> : null}
        {session.state === "starting" ? <ComingBack session={session} /> : null}
        {session.paused ? <PausedLine session={session} paused={session.paused} /> : null}
        {!session.paused && session.bypass ? <BypassLine session={session} /> : null}
        <CounterexampleCards session={session} />
        {session.kind === "chat" ? null : <InstructionsFor session={session} />}
        <InjectionFlags session={session} />
        {!session.paused && !session.bypass && bypassOpen ? (
          <div className="pane-stopped">
            <BypassForm session={session} onClose={() => setBypassOpen(false)} />
          </div>
        ) : null}
        {session.forkOf ? (
          // CH-07: carried on from an imported claude.ai chat, and not synced back.
          <p role="note" className="m-0 mb-1 text-[12.5px] text-mut">
            Continued in Codehouse. Not synced to claude.ai.
          </p>
        ) : null}
        {pending[0] ? (
          <SessionRequest
            view={pending[0]}
            more={pending.length - 1}
            onOpen={(id) => {
              selectRequest(id)
              setRoute("approvals")
            }}
          />
        ) : running ? (
          <ActivityLine sessionId={session.id} cwd={session.cwd} compact={barFolded || phone} />
        ) : background.length ? (
          <BackgroundLine tasks={background} />
        ) : null}
        {session.repeat ? <RepeatLine sessionId={session.id} repeat={session.repeat} /> : null}
        {/* The plan while there is one to follow: steps done, in progress and not started (owner, 2 Nov). */}
        {session.testsFirst ? <TestsFirstBanner sessionId={session.id} /> : null}
        {session.intentDrift ? (
          <section aria-label="Drifting from the goal" role="status" className="panel mb-2 px-3 py-2 text-[13px]">
            <strong className="text-warn">Drifting from the goal?</strong> {session.intentDrift.reason}
          </section>
        ) : null}
        {(transcript.todos.length &&
          (session.state === "running" || transcript.todos.some((t) => t.status !== "completed"))) ||
        session.assumptions?.some((a) => !a.verified) ? (
          <ProgressCard todos={transcript.todos} sessionId={session.id} {...(session.assumptions ? { assumptions: session.assumptions } : {})} />
        ) : null}
        {session.hq && session.hq !== "programme" && !(session.hqUnlockedUntil && Date.parse(session.hqUnlockedUntil) > Date.now()) ? (
          <HqLocked sessionId={session.id} />
        ) : (
          <Composer sessionId={session.id} disabled={ended} starting={session.state === "starting"} />
        )}
        {/* What the session runs on, under the prompt box where you look when you send. */}
        {phone ? (
          // Owner, 12 Dec: on a phone the canvas and the prompt box come first; the controls under the prompt took about a
          // quarter of the screen. One row: what is set, as a button that opens them all in a sheet, and Stop while busy.
          // R-479: Stop comes first, on the left and a gap below the prompt box, away from Send on the right, and big
          // enough for a thumb (an accidental tap stopped a session and four background agents).
          <div className={clsx("composer-bar phone-session-bar", busy && "has-stop")} role="group" aria-label="Session controls">
            <StopButton sessionId={session.id} busy={busy} phone />
            <button type="button" className="phone-session-chip" aria-haspopup="dialog" onClick={() => setControlsOpen(true)}>
              <span className="min-w-0 truncate">{settingsSummary(session, chat)}</span>
              <span aria-hidden="true">&#9662;</span>
            </button>
          </div>
        ) : barFolded ? (
          <div className="composer-bar" role="group" aria-label="Session bar, folded">
            {/* Folded, it still says what is set, in a line of small text, and keeps the plan ring (owner, 3 Nov). */}
            <span className="composer-summary">{settingsSummary(session, chat)}</span>
            <button type="button" className="composer-link" onClick={() => setBarFolded(false)}>
              Show model and settings
            </button>
            <span className="ml-auto flex items-center gap-2">
              <PlanMeter
                account={session.account ?? MAIN_ACCOUNT}
                idle={session.state === "idle"}
              />
              <StopButton sessionId={session.id} busy={busy} />
            </span>
          </div>
        ) : (
          settingsBar
        )}
        {phone ? null : <StatusLine session={session} />}
        {phone && controlsOpen ? (
          <PhoneSheet label="Session controls" title="Session" onClose={() => setControlsOpen(false)}>
            <div className="phone-session-controls grid gap-3">
              {settingsBar}
              <StatusLine session={session} />
            </div>
          </PhoneSheet>
        ) : null}
      </footer>
    </div>
  )
}

/**
 * The oldest request from this session, decided here. A permission gets Allow once and Deny in place; a question
 * or a plan needs reading, so it shows the full card.
 */
function SessionRequest({
  view,
  more,
  onOpen,
}: {
  view: PendingView
  more: number
  onOpen: (id: string) => void
}) {
  return (
    <div className="session-request grid max-h-[40vh] overflow-y-auto">
      {view.request.kind === "permission" ? (
        <QuickDecision key={view.request.id} view={view} variant="panel" onMore={() => onOpen(view.request.id)} />
      ) : (
        <div className="mb-2">
          <ApprovalCard key={view.request.id} view={view} />
        </div>
      )}
      {more > 0 ? (
        <p className="m-0 mb-2 flex items-center gap-3 text-[13.5px]">
          {more} more from this session after this one.
          <button type="button" className="btn" onClick={() => onOpen(view.request.id)}>
            Open the queue
          </button>
        </p>
      ) : null}
    </div>
  )
}

type Level = ResourceLevel
/** Most first, as the picker lists them (owner: five levels). */
export const LEVEL_OPTIONS: Array<{ id: Level; label: string }> = [
  { id: "high", label: "High: no limits" },
  { id: "higher", label: "Higher: three quarters of the processor, 8 GB" },
  { id: "medium", label: "Medium: half the processor, 4 GB" },
  { id: "low", label: "Low: a fifth of the processor, 2 GB" },
  { id: "lowest", label: "Lowest: a tenth of the processor, 1 GB" },
]
/** What each level lets the session use, said when you choose it. */
export const LEVEL_WORDS: Record<Level, string> = {
  high: "High: no limits for this session.",
  higher:
    "Higher: this session and the commands it runs may use three quarters of the processor and 8 GB of memory. A command that needs more memory fails.",
  medium:
    "Medium: this session and the commands it runs may use half the processor and 4 GB of memory, and give way to what you are doing. A command that needs more memory fails.",
  low: "Low: this session and the commands it runs may use a fifth of the processor and 2 GB of memory, and give way to what you are doing. A command that needs more memory fails.",
  lowest:
    "Lowest: this session and the commands it runs may use a tenth of the processor and 1 GB of memory, and give way to what you are doing. A command that needs more memory fails.",
}

/**
 * The level in a few words beside its picker (owner, 1 Nov: "say what sort of limits it puts on hardware and concurrent
 * processes"). The values are the Host's LEVELS in apps/host/src/limits.ts. Every command the session runs shares the
 * one limit: however many run at once, together they get no more.
 */
export const LEVEL_NOTES: Record<Level, string> = {
  high: "No limits on processor or memory.",
  higher: "Three quarters of the processor and 8 GB, shared by everything it runs at once.",
  medium: "Half the processor and 4 GB, shared by everything it runs at once; gives way to you.",
  low: "A fifth of the processor and 2 GB, shared by everything it runs at once; gives way to you.",
  lowest:
    "A tenth of the processor and 1 GB, shared by everything it runs at once; gives way to you.",
}

/** "# always use pnpm": one line starting with a single # and a space is a note for CLAUDE.md. */
export const isNote = (t: string): boolean => /^#(?!#)\s+\S/.test(t) && !/[\r\n]/.test(t)

/** What the Fast button says when you point at it: what it does, and why it cannot serve now if Claude Code said. */
export function fastTitle(s: SessionInfo): string {
  if (s.fast && s.fastUnavailable) return `Fast mode is on but cannot serve now (${s.fastUnavailable.replace(/_/g, " ")}), so replies come at standard speed`
  if (s.fast && s.fastState === "cooldown") return "Fast mode is cooling down after a rate limit; replies come at standard speed for now"
  return s.fast
    ? "Fast mode is on: faster replies from the same model, billed as extra usage. Click to turn it off"
    : "Fast mode: faster replies from the same model, billed as extra usage"
}

/** What a session is set to, in a few words, for the folded line: "Opus 5.5, High effort, Auto, Medium". */
export function settingsSummary(s: SessionInfo, chat: boolean): string {
  const model = modelLabel(s.model)
  const effort = EFFORTS.find((e) => e.id === s.effort)?.label
  const mode = chat ? "Plan mode" : MODE_OPTIONS.find((m) => m.id === uiModeOf(s))?.label
  const level = s.resources
    ? LEVEL_OPTIONS.find((o) => o.id === s.resources)?.label.split(":")[0]
    : undefined
  return [
    model,
    effort ? `${effort} effort` : undefined,
    s.fast ? "Fast" : undefined,
    mode,
    level,
    s.goal ? `goal: ${s.goal}` : undefined,
  ]
    .filter(Boolean)
    .join(", ")
}

/** A level for one session, applied at once to it and to everything it started (owner, 30 Oct). */
async function changeResources(sessionId: string, level: Level) {
  const r = await send({ type: "set_resources", sessionId, level })
  if (r.ok) toast(LEVEL_WORDS[level], { id: "resources" })
  else toast.error(r.error?.message ?? "The limits were not changed", { id: "resources" })
}

/** What the session is doing while a turn runs: thinking, writing a file, running a command. */
interface ContextUsage {
  percentage: number
  totalTokens: number
  maxTokens: number
  categories: Array<{ name: string; tokens: number; kind?: string }>
}

const tokens = (n: number) => (n < 1000 ? `${n}` : `${Math.round(n / 1000)}k`)

/** From this full, compacting is worth it; from the second, it is pressing. Claude Code compacts by itself near the limit. */
export const COMPACT_WORTH = 60
export const COMPACT_SOON = 80
/** T-045: how long a session sits idle before Codehouse offers to compact it, ahead of its prompt cache running out. */
export const IDLE_OFFER_MS = 50 * 60_000

/**
 * T-045: offer to compact an idle session before its prompt cache runs out, when compacting is worth it, so the next
 * prompt reads a summary rather than the whole conversation again. Not while it compacts, and not once you chose Keep.
 */
export function shouldOfferCompact(o: { idleMs: number; pct: number | undefined; kept: boolean; pending: boolean }): boolean {
  return !o.kept && !o.pending && o.pct !== undefined && o.pct >= COMPACT_WORTH && o.idleMs >= IDLE_OFFER_MS
}

/**
 * How full the conversation is: what Claude holds in mind for this session, as a share of what it can. Always shown;
 * read when the pane opens and after each turn, from the last response and local estimates (no extra calls to count
 * tokens). Opens to what fills it, and to Compact now, which summarises the older parts between turns.
 */
function ContextMeter({
  sessionId,
  state,
  pending,
  chat = false,
}: {
  sessionId: string
  state: SessionInfo["state"]
  /** You asked to compact while a turn ran: it compacts when the turn ends. */
  pending: boolean
  /** A chat talks of Claude, not Claude Code. */
  chat?: boolean
}) {
  const claude = chat ? "Claude" : "Claude Code"
  const [u, setU] = useState<ContextUsage>()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const closeBox = useCallback(() => setOpen(false), [])
  useDismiss(open, closeBox, box)
  const read = useRef(false)
  const known = u !== undefined
  const between = state === "idle"
  useEffect(() => {
    // Once when the pane opens, whatever the session is doing; then after every turn.
    if (read.current && state !== "idle") return
    read.current = true
    let gone = false
    let retry: ReturnType<typeof setTimeout> | undefined
    const ask = () =>
      void send({ type: "context_usage", sessionId }).then((r) => {
        if (gone) return
        if (r.ok && r.data) setU(r.data as ContextUsage)
        // A session still starting has nothing to say yet (owner, 1 Nov: an empty Context bar): ask again soon.
        else if (!known) retry = setTimeout(ask, 15_000)
      })
    ask()
    return () => {
      gone = true
      clearTimeout(retry)
    }
  }, [sessionId, state, known])
  const pct = u ? Math.max(0, Math.round(u.percentage)) : undefined
  const used = (u?.categories ?? [])
    .filter((c) => (c.kind ?? "used") === "used" && c.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 6)
  const worth = pct !== undefined && pct >= COMPACT_WORTH
  // T-045: since when it has been idle, looked at each minute; Keep holds until the next turn.
  const idleSince = useRef<number | undefined>(undefined)
  const [kept, setKept] = useState(false)
  const [, setMinute] = useState(0)
  useEffect(() => {
    if (state === "idle") idleSince.current ??= Date.now()
    else {
      idleSince.current = undefined
      setKept(false)
    }
  }, [state])
  useEffect(() => {
    const t = setInterval(() => setMinute((n) => n + 1), 60_000)
    return () => clearInterval(t)
  }, [])
  const offer = shouldOfferCompact({
    idleMs: idleSince.current === undefined ? 0 : Date.now() - idleSince.current,
    pct,
    kept,
    pending,
  })
  const advice =
    pct === undefined
      ? "Codehouse reads this after each turn."
      : pct >= COMPACT_SOON
        ? `Compact now: the conversation is nearly full, and ${claude} will soon summarise it by itself, at a moment it chooses.`
        : worth
          ? "Worth compacting now. It summarises the older parts, so Claude keeps the thread and has room to work."
          : `Not needed yet. Compacting is worth it from about ${COMPACT_WORTH}%.`
  // Owner, 31 Oct: Compact can be pressed while Claude works; it then compacts when the turn ends.
  function compact() {
    setOpen(false)
    useStore.setState((s) => ({
      transcripts: {
        ...s.transcripts,
        [sessionId]: addSystem(
          s.transcripts[sessionId] ?? emptyTranscript(),
          between
            ? `You asked ${claude} to compact the conversation.`
            : `You asked ${claude} to compact the conversation when this turn ends.`,
        ),
      },
    }))
    void send({ type: "compact", sessionId }).then((r) => {
      if (!r.ok) toast.error(r.error?.message ?? "Compacting did not start")
    })
  }
  return (
    <span className="relative" ref={box}>
      <button
        type="button"
        className="ctx-meter"
        aria-expanded={open}
        aria-label={
          u && pct !== undefined
            ? `Context ${pct}% used, ${tokens(u.totalTokens)} of ${tokens(u.maxTokens)} tokens${worth ? ", worth compacting" : ""}`
            : "Context, not read yet"
        }
        onClick={() => setOpen((v) => !v)}
      >
        <span className="text-mut">Context</span> {pct !== undefined ? `${pct}%` : "–"}
        <span className="ctx-track" aria-hidden="true">
          <span
            className={clsx("ctx-fill", pct !== undefined && pct >= COMPACT_SOON && "ctx-high")}
            style={{ width: `${Math.min(100, pct ?? 0)}%` }}
          />
        </span>
        {worth ? <span className="ctx-advice">Compact</span> : null}
      </button>
      {offer ? (
        <span role="status" className="ctx-offer">
          Idle for a while: compact now, so the next prompt reads a summary instead of all of it again?
          <button type="button" className="btn !min-h-6 !px-2 !text-[12.5px]" onClick={compact}>
            Compact
          </button>
          <button type="button" className="btn !min-h-6 !px-2 !text-[12.5px]" onClick={() => setKept(true)}>
            Keep
          </button>
        </span>
      ) : null}
      {open ? (
        <div role="group" aria-label="What fills the context" className="ctx-panel panel">
          {u ? (
            <>
              <p className="m-0 font-semibold">
                {tokens(u.totalTokens)} of {tokens(u.maxTokens)} tokens
              </p>
              <ul className="m-0 grid list-none gap-0.5 p-0 text-[13px]">
                {used.map((c) => (
                  <li key={c.name} className="flex justify-between gap-4">
                    <span>{c.name}</span>
                    <span className="tabular-nums text-mut">{tokens(c.tokens)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <p
            className={clsx(
              "m-0 text-[13px]",
              pct !== undefined && pct >= COMPACT_SOON && "font-semibold",
            )}
          >
            {advice}
          </p>
          <span className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={clsx("btn !min-h-7", worth && "btn-primary")}
              disabled={pending || state === "starting" || state === "ended" || state === "error"}
              onClick={compact}
            >
              {pending
                ? "Compacts after this turn"
                : between
                  ? "Compact now"
                  : "Compact after this turn"}
            </button>
          </span>
          <p className="m-0 text-[12.5px] text-mut">
            How much of what Claude can hold in mind this conversation uses. When it is nearly full,
            {claude} summarises the older parts by itself and the conversation carries on.
          </p>
        </div>
      ) : null}
    </span>
  )
}

/**
 * Why a session stopped, in its own words, and a way to start it again on the same conversation (owner, 31 Oct:
 * "it is not clear why").
 */
/** D-059: a message refused because the project's instructions changed outside Codehouse. */
const INSTRUCTIONS_EVENT = "codehouse-instructions-changed"
/** /statusline in a pane's prompt box opens that pane's status line choices. */
const STATUS_LINE_EVENT = "codehouse-status-line"
/** /tasks in a pane's prompt box opens that pane's list of background tasks. */
const TASKS_EVENT = "codehouse-tasks"

/** D-059: the review of a change to what the project tells Claude, looked at again after each turn and refusal. */
function InstructionsFor({ session }: { session: SessionInfo }) {
  const [refused, setRefused] = useState(0)
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail === session.id) setRefused((n) => n + 1)
    }
    window.addEventListener(INSTRUCTIONS_EVENT, on)
    return () => window.removeEventListener(INSTRUCTIONS_EVENT, on)
  }, [session.id])
  // Only when the Host says the instructions changed, or a message was refused for it; looked at again each time.
  if (!session.instructionsChanged && !refused) return null
  return <InstructionsReview cwd={session.cwd} nonce={refused * 2 + (session.instructionsChanged ? 1 : 0)} />
}

function StoppedLine({ session }: { session: SessionInfo }) {
  const [busy, setBusy] = useState(false)
  return (
    <div role="alert" className="pane-stopped">
      <span>
        <strong>Stopped with an error:</strong>{" "}
        {session.error ??
          `${session.kind === "chat" ? "Claude" : "Claude Code"} did not say why. The Host's log (host.log) may say more.`}
      </span>
      {session.error ? <CopyButton text={session.error} what="the error" /> : null}
      {session.sdkSessionId ? (
        <button
          type="button"
          className="btn !min-h-7"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void send({ type: "force_stop", sessionId: session.id }, 120_000).then((r) => {
              setBusy(false)
              if (!r.ok) toast.error(r.error?.message ?? "It could not be started again")
            })
          }}
        >
          {busy ? "Starting again" : "Start again"}
        </button>
      ) : null}
      <FallbackButton session={session} />
    </div>
  )
}

/** Owner, 9 Nov: how long a bypass of the limits may last, in minutes, and how much it may spend, in dollars. */
export const BYPASS_MINUTES = [30, 60, 180, 480, 1440] as const
export const BYPASS_USD = [5, 10, 25, 50, 100] as const

const minutesLabel = (m: number) =>
  m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`

function setBypass(
  sessionId: string,
  b: { minutes?: number; maxUsd?: number } | null,
): Promise<boolean> {
  return send(
    b === null
      ? { type: "set_limit_bypass", sessionId, end: true }
      : { type: "set_limit_bypass", sessionId, ...b },
  ).then((r) => {
    if (!r.ok) toast.error(r.error?.message ?? "The bypass could not be changed")
    else
      toast(b === null ? "The limits in Settings apply to this session again" : "Bypass set", {
        id: "bypass",
      })
    return r.ok
  })
}

/**
 * Owner, 9 Nov: going past the limits in Settings, for this session only, with a time, a most it may spend, or both.
 * Whichever runs out first ends it, and the session pauses again until you set another.
 */
function BypassForm({ session, onClose }: { session: SessionInfo; onClose?: () => void }) {
  const [minutes, setMinutes] = useState("")
  const [usd, setUsd] = useState("")
  const [busy, setBusy] = useState(false)
  const maxUsd = usd.trim() ? Number(usd) : undefined
  const usdBad = maxUsd !== undefined && !(Number.isFinite(maxUsd) && maxUsd > 0 && maxUsd <= 1000)
  const ready = (minutes !== "" || maxUsd !== undefined) && !usdBad
  return (
    <div className="grid gap-1.5" role="group" aria-label="Bypass the limits for this session">
      <span className="text-[13px]">
        Keep going past the limits in Settings, for this session only. Give it a time, a most it
        may spend, or both; when either runs out it pauses again.
      </span>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-0.5 text-[13px]">
          <span>For</span>
          <select
            className="field !min-h-7 !py-0"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          >
            <option value="">No time limit</option>
            {BYPASS_MINUTES.map((m) => (
              <option key={m} value={m}>
                {minutesLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-0.5 text-[13px]">
          <span>Spending at most, in $</span>
          <input
            className="field !min-h-7 w-28 !py-0"
            inputMode="decimal"
            list={`bypass-usd-${session.id}`}
            placeholder="No limit"
            value={usd}
            aria-invalid={usdBad || undefined}
            onChange={(e) => setUsd(e.target.value)}
          />
          <datalist id={`bypass-usd-${session.id}`}>
            {BYPASS_USD.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <button
          type="button"
          className="btn btn-primary !min-h-7"
          disabled={!ready || busy}
          onClick={() => {
            setBusy(true)
            void setBypass(session.id, {
              ...(minutes ? { minutes: Number(minutes) } : {}),
              ...(maxUsd !== undefined ? { maxUsd } : {}),
            }).then((ok) => {
              setBusy(false)
              if (ok) onClose?.()
            })
          }}
        >
          {busy ? "Setting" : "Keep going"}
        </button>
        {onClose ? (
          <button type="button" className="btn !min-h-7" onClick={onClose}>
            Cancel
          </button>
        ) : null}
      </div>
      {usdBad ? (
        <span className="text-[13px] text-sev">Give an amount above $0 and at most $1,000.</span>
      ) : !ready ? (
        <span className="text-[12.5px] text-mut">Choose a time, an amount, or both.</span>
      ) : null}
    </div>
  )
}

/** Owner, 20 Nov: a bypass's bar folded to one line, kept for that bypass only (by when it began), per session. */
const foldKey = (sessionId: string) => `gatehouse.bypassFolded.${sessionId}`
export function bypassFolded(sessionId: string, since: string): boolean {
  try {
    return localStorage.getItem(foldKey(sessionId)) === since
  } catch {
    return false
  }
}
export function setBypassFolded(sessionId: string, since: string | undefined): void {
  try {
    if (since) localStorage.setItem(foldKey(sessionId), since)
    else localStorage.removeItem(foldKey(sessionId))
  } catch {
    // storage blocked: it stays folded until the window reloads
  }
}

/**
 * A bypass running: how long it has left and what it may still spend, and a way to end it now. It folds to one line
 * (owner, 20 Nov) once you have read it; a new bypass shows in full again, and ending it is there either way.
 */
export function BypassLine({ session }: { session: SessionInfo }) {
  const b = session.bypass!
  const [folded, setFolded] = useState(() => bypassFolded(session.id, b.since))
  const fold = (on: boolean) => {
    setBypassFolded(session.id, on ? b.since : undefined)
    setFolded(on)
  }
  const parts = [
    b.until ? `until ${clock(b.until) || "later today"}` : "",
    b.maxUsd !== undefined
      ? `up to $${b.maxUsd.toFixed(2)} of spending ($${b.spentUsd.toFixed(2)} so far)`
      : "",
  ].filter(Boolean)
  const short = [
    b.maxUsd !== undefined ? `$${b.spentUsd.toFixed(2)} of $${b.maxUsd.toFixed(2)}` : "",
    b.until ? `until ${clock(b.until) || "later today"}` : "",
  ].filter(Boolean)
  const end = (
    <button type="button" className="btn !min-h-7" onClick={() => void setBypass(session.id, null)}>
      End the bypass
    </button>
  )
  // Owner, 21 Dec: "Even when I fold away the limit bypassed message ... on CNW it takes up a good amount of screen
  // space. It needs to be much more discrete." Folded, it is one small chip at the pane's edge; tapping it opens the
  // full line, where End the bypass is.
  if (folded)
    return (
      <div role="status" className="bypass-chip-row">
        <button
          type="button"
          className="bypass-chip"
          aria-expanded={false}
          title="Limits bypassed for this session. Open to see more or end it."
          onClick={() => fold(false)}
        >
          Limits bypassed{short.length ? `: ${short.join(", ")}` : ""}
        </button>
      </div>
    )
  return (
    <div role="status" className="pane-stopped">
      <span>
        <strong>Limits bypassed</strong> for this session {parts.join(" or ")}, whichever comes
        first. Then the limits in Settings apply again and it pauses if they are still over.
      </span>
      <button type="button" className="btn !min-h-7" aria-expanded={true} onClick={() => fold(true)}>
        Fold it away
      </button>
      {end}
    </div>
  )
}

/**
 * A session Codehouse paused at a limit in Settings (owner, 31 Oct; 9 Nov): why, when it starts again by itself, Start
 * now for once the limit is no longer over, and a bypass to keep going past it.
 */
function PausedLine({
  session,
  paused,
}: {
  session: SessionInfo
  paused: NonNullable<SessionInfo["paused"]>
}) {
  const [busy, setBusy] = useState(false)
  return (
    <div role="status" className="pane-stopped flex-wrap">
      {paused.reason === "battery" ? (
        // E-089: on battery, with "Pause Max approval sessions on battery" on in Settings, or (a Mac) a low battery.
        <span>
          <strong>Paused.</strong> The computer is on battery, and Settings pauses Max approval on battery or the
          battery is low. It starts again by itself on mains power, or start it now.
        </span>
      ) : paused.reason === "heartbeat" ? (
        // D-025: nothing was heard from you in time.
        <span>
          <strong>Paused.</strong> Nothing was heard from you within this session's dead-man timer, so
          Max approval stopped it. Start it again when you are back.
        </span>
      ) : paused.reason === "tripwire" ? (
        // E-018: a planted decoy credential was touched.
        <span>
          <strong>Paused.</strong> This session touched a decoy credential Codehouse planted, which nothing legitimate
          uses, so the call was denied. Look at what it did and what it read before you start it again.
        </span>
      ) : paused.reason === "storm" ? (
        // E-017: the storm brake: many requests to you in a short time.
        <span>
          <strong>Paused.</strong> This session sent you many requests in a short time, so Codehouse paused it at
          the end of its turn. Look at what it asked (the notice says what), then start it again.
        </span>
      ) : paused.reason === "risk" ? (
        // D-018: the session's risk budget is spent.
        <span>
          <strong>Paused.</strong> This session's risk budget is spent: Max approval approved as much
          as Settings allows without you. Start it again when you have looked; its budget is then full.
        </span>
      ) : paused.reason === "spend" ? (
        // B20: today's spending over every session reached the cap in Settings.
        <span>
          <strong>Paused.</strong> Today's extra spending beyond your plan reached the most Settings
          allows a day, so Codehouse stopped this session
          {paused.wasRunning ? " part way through a turn" : ""}. It starts again by itself tomorrow,
          or sooner if you raise the limit in Settings, Sessions.
        </span>
      ) : (
        <span>
          <strong>Paused.</strong> The plan's 5-hour limit reached {Math.round(paused.percent)}%, so
          Codehouse stopped this session{paused.wasRunning ? " part way through a turn" : ""}.{" "}
          {paused.until && clock(paused.until)
            ? `It starts again by itself when the limit resets at ${clock(paused.until)}.`
            : "It starts again by itself when the limit resets."}
        </span>
      )}
      <button
        type="button"
        className="btn !min-h-7"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void send({ type: "resume_session", sessionId: session.id }).then((r) => {
            setBusy(false)
            if (!r.ok) toast.error(r.error?.message ?? "It could not be started")
          })
        }}
      >
        {busy ? "Starting" : "Start now"}
      </button>
      <BypassForm session={session} />
      {/* B21: or carry a chat on now with a model you allow, no looser with your words than Claude. */}
      <FallbackButton session={session} />
    </div>
  )
}

/**
 * A session still starting, usually one Codehouse is bringing back after a restart (owner, 31 Oct: one sat on Starting
 * with nothing to say how long, and End did nothing). It shows the seconds so far and lets you close it.
 */
function ComingBack({ session }: { session: SessionInfo }) {
  const since = useRef(Date.now()).current
  const [busy, setBusy] = useState(false)
  return (
    <div className="mb-2 grid gap-1.5">
      <StartProgress
        since={since}
        what={session.restarted ? "Bringing this session back" : "Starting this session"}
        note="A session with a long conversation takes a while to read back, and Codehouse brings two back at a time, so with several open this can take a few minutes. If it has not started after five minutes, Codehouse stops waiting and offers Start again."
      />
      <span>
        <button
          type="button"
          className="btn !min-h-7"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void send({ type: "close_session", sessionId: session.id }).then((r) => {
              setBusy(false)
              if (!r.ok) toast.error(r.error?.message ?? "It could not be closed")
            })
          }}
        >
          {busy ? "Closing" : "Close this session"}
        </button>
      </span>
    </div>
  )
}

/** What is still working after the turn ended: subagents and commands Claude left running. */
/** /loop: what repeats in this session, how far it has gone, when the next run is due, and a way to stop it. */
function RepeatLine({ sessionId, repeat }: { sessionId: string; repeat: NonNullable<SessionInfo["repeat"]> }) {
  return (
    <div className="activity" role="status">
      <span className="font-semibold">Repeating {everyWords(repeat.everySeconds)}:</span>
      <span className="min-w-0 truncate">{repeat.prompt}</span>
      <span className="text-mut tabular-nums">
        {repeat.done} of {repeat.max}, next at {clock(repeat.nextAt)}
      </span>
      <button type="button" className="btn !min-h-6 !px-2 !text-[12.5px]" onClick={() => void send({ type: "set_repeat", sessionId })}>
        Stop repeating
      </button>
    </div>
  )
}

function BackgroundLine({ tasks }: { tasks: string[] }) {
  const named = tasks.filter(Boolean)
  return (
    <div className="activity">
      <span className="activity-dot" aria-hidden="true" />
      <span role="status" className="font-semibold">
        {tasks.length === 1 ? "1 task" : `${tasks.length} tasks`} working in the background
      </span>
      {named.length ? <span className="text-mut">{named.join(", ")}</span> : null}
    </div>
  )
}

/** Seconds after Stop before Force stop is offered, for a session that does not stop when asked. */
export const FORCE_AFTER_MS = 5000

/**
 * Stops the session there and then: the turn and everything in the background. If it is still working a few
 * seconds later, Force stop ends its Claude process and starts it again on the same conversation.
 */
/**
 * Two small bars for what this session's processes use now (owner, 1 Nov): its share of the processor, and its memory
 * against its level's cap or this computer's. Nothing until the first reading, or where Codehouse cannot measure it.
 */
function LoadBars({ sessionId }: { sessionId: string }) {
  const load = useStore((s) => s.load[sessionId])
  if (!load) return null
  const b = loadBars(load)
  return (
    <span className="load-bars" role="img" aria-label={b.words} title={b.words}>
      <span className="load-bar" data-high={b.cpu >= 80 ? "" : undefined}>
        <span style={{ width: `${b.cpu}%` }} />
      </span>
      <span className="load-bar is-mem" data-high={b.memory >= 85 ? "" : undefined}>
        <span style={{ width: `${b.memory}%` }} />
      </span>
    </span>
  )
}

/**
 * Owner FI-144 (R-479, 31 Dec): Stop takes two presses. The first arms it ("Press again to stop") for a few seconds; the
 * second stops the turn only, so the session's background agents and tasks keep going. They stop only by their own
 * button, which says how many. A session doing only background work says that on the second press.
 */
function StopButton({ sessionId, busy, phone = false }: { sessionId: string; busy: boolean; phone?: boolean }) {
  // What you asked to stop, and when: the turn (interrupt) or everything (stop_session).
  const [asked, setAsked] = useState<{ what: "turn" | "all"; at: number }>()
  const now = useNow(1000)
  const two = useTwoStep()
  const state = useStore((s) => s.sessions[sessionId]?.state)
  const background = useStore((s) => s.sessions[sessionId]?.background?.length ?? s.sessions[sessionId]?.backgroundTasks?.length ?? 0)
  const turn = state === "running" || state === "waiting"
  useEffect(() => {
    if (!busy) {
      setAsked(undefined)
      two.disarm()
    }
  }, [busy, two.disarm])
  // REV-046 M2: a turn you stopped has stopped once it is no longer running; what goes on in the background was kept on
  // purpose, so nothing says "Stopping" about it, and Force stop (which would end it) is not offered.
  useEffect(() => {
    if (asked?.what === "turn" && !turn) setAsked(undefined)
  }, [asked?.what, turn])
  if (!busy) return null
  const stuck = asked !== undefined && now - asked.at >= FORCE_AFTER_MS
  const tasks = `${background} background ${background === 1 ? "task" : "tasks"}`
  // REV-046 M3: what the press stops is fixed when it is armed. If the turn ends meanwhile, the next press arms the
  // background tasks instead, and says so, rather than stopping them unannounced.
  const target = turn ? "turn" : "background"
  const stopAll = () => {
    setAsked({ what: "all", at: Date.now() })
    void send({ type: "stop_session", sessionId })
  }
  const press = () =>
    two.press(target, () => {
      if (target === "background") return stopAll()
      setAsked({ what: "turn", at: Date.now() })
      void send({ type: "interrupt", sessionId })
    })
  const armedTurn = two.armedFor === "turn"
  const label = two.armed
    ? armedTurn
      ? "Press again to stop"
      : `Press again to stop ${tasks}`
    : asked !== undefined && !stuck
      ? "Stopping"
      : "Stop"
  return (
    // REV-046 H1: the second press is always on this same Stop button, in the same place: it comes first and nothing is
    // put before it. "Also stop" comes after it, smaller (below it on a phone), so a quick second tap cannot land on it.
    <span className={clsx("flex gap-2", phone ? "phone-stop flex-col items-start" : "items-center")}>
      <button
        type="button"
        className="btn btn-deny !min-h-7"
        // REV-046 M4: a key held down on Stop repeats; only a fresh press counts.
        onKeyDown={(e) => {
          if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault()
        }}
        onClick={press}
      >
        {label}
      </button>
      {/* REV-047 H1: its space is kept while a turn runs with background work, armed or not, so arming changes nothing on
          screen: Stop stays exactly where it was, on a phone and on the desktop alike. Until Stop is armed it is there
          but not seen and cannot be pressed; armed, a press on it counts only after the same gap as Stop's. */}
      {turn && background > 0 ? (
        <button
          type="button"
          className="btn btn-deny !min-h-6 !text-[12px] stop-also"
          style={two.armed && armedTurn ? undefined : { visibility: "hidden" }}
          disabled={!(two.armed && armedTurn)}
          aria-hidden={two.armed && armedTurn ? undefined : true}
          tabIndex={two.armed && armedTurn ? undefined : -1}
          onClick={() => {
            if (!two.settled()) return
            two.disarm()
            stopAll()
          }}
        >
          Also stop {tasks}
        </button>
      ) : null}
      {stuck ? (
        <button
          type="button"
          className="btn btn-deny !min-h-7 font-semibold"
          onClick={() =>
            void send({ type: "force_stop", sessionId }, 60_000).then((r) => {
              if (!r.ok) toast.error(r.error?.message ?? "It could not be force-stopped")
            })
          }
        >
          Force stop
        </button>
      ) : null}
      {/* REV-046 L2: said to a screen reader as it changes. */}
      <span className="sr-only" aria-live="polite" data-stop-status="">
        {two.armed ? `${label}, within ${ARM_MS / 1000} seconds.` : asked !== undefined && !stuck ? "Stopping." : ""}
      </span>
    </span>
  )
}

/**
 * A queued message's "Interrupt now": it stops the turn so Claude reads the message at once. Two presses too (R-479),
 * and the turn only, as Stop: background work goes on.
 */
function InterruptNow({ sessionId }: { sessionId: string }) {
  const two = useTwoStep()
  return (
    <button
      type="button"
      className="btn !min-h-7 !text-[13px]"
      onKeyDown={(e) => {
        if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault()
      }}
      onClick={() => two.press("turn", () => void send({ type: "interrupt", sessionId }))}
    >
      {two.armed ? "Press again to interrupt" : "Interrupt now"}
    </button>
  )
}

function ActivityLine({
  sessionId,
  cwd,
  compact = false,
}: {
  sessionId: string
  cwd: string
  /** Folded: the label alone, without the detail and counts. */
  compact?: boolean
}) {
  const activity = useStore((s) => s.activity[sessionId])
  const pulse = useStore((s) => s.pulse[sessionId])
  const now = useNow(1000)
  const line = describeActivity(activity, now, cwd)
  const beat = describePulse(pulse, now)
  const detail = [line.detail, beat.tokens, beat.quiet].filter(Boolean).join(", ")
  if (beat.stuck)
    return (
      <div className="activity" data-stuck="">
        <span className="activity-dot" aria-hidden="true" />
        <span role="status" className="font-semibold">
          Possibly stuck: {line.label.charAt(0).toLowerCase() + line.label.slice(1)}
        </span>
        <span className="text-mut tabular-nums">{detail}</span>
        <span className="basis-full pl-[19px] text-[13px]">
          Nothing has arrived for {Math.round((now - (pulse?.last ?? now)) / 60_000)} min and
          nothing is waiting for you. Interrupt stops this turn and keeps what was done.
        </span>
      </div>
    )
  return (
    <div className="activity">
      {/* The little fighter spars while Claude works (owner, 16 Nov), in place of the turning ring. */}
      <Fighter mode="working" />
      <span role="status" className="font-semibold">
        {line.label}
      </span>
      {detail && !compact ? <span className="text-mut tabular-nums">{detail}</span> : null}
      {line.hint ? (
        <span className="basis-full pl-[44px] text-[13px] text-mut">{line.hint}</span>
      ) : null}
    </div>
  )
}

interface Picture {
  id: string
  name: string
  url: string
  /** Where it was saved in the session's folder; absent while it is being attached. */
  rel?: string
}
let pictureSeq = 0

function Composer({
  sessionId,
  disabled,
  starting = false,
}: {
  sessionId: string
  disabled: boolean
  /** Still coming back after a restart: you can write, and send once it has started. */
  starting?: boolean
}) {
  // Owner, 13 Dec: on a phone the box is one short line until you type; its hint says only what it is for.
  const composerOnPhone = usePhone()
  // One composer per pane in split view, so its id must be its own.
  const composerId = useId()
  // What you typed and had not sent comes back after Codehouse restarts.
  const draftKey = `gatehouse.draft.${sessionId}`
  const [text, setText] = useState(() => localStorage.getItem(draftKey) ?? "")
  useEffect(() => {
    if (text) localStorage.setItem(draftKey, text)
    else localStorage.removeItem(draftKey)
  }, [text, draftKey])
  const [active, setActive] = useState(0)
  // T-041: Up in an empty box brings back what you sent before; typing ends it.
  const [recall, setRecall] = useState<Recall>()
  // /vim: vim keys in the box, insert mode first.
  const vimOn = useStore((s) => s.vimOn)
  const [vim, setVim] = useState(vimStart)
  // Where a vim edit leaves the cursor, put there as soon as the box has the new text, before the next key.
  const vimCaret = useRef<number>(undefined)
  useLayoutEffect(() => {
    if (vimCaret.current === undefined) return
    area.current?.setSelectionRange(vimCaret.current, vimCaret.current)
    vimCaret.current = undefined
  }, [text])
  // Ctrl+R: search what you sent and said; what was open stays in the box until you pick one.
  const [searching, setSearching] = useState<readonly string[]>()
  // T-040: part of Claude's reply in this pane, quoted in for you to comment on.
  const quotePane = useCallback(() => area.current?.closest(".pane") ?? null, [])
  const quoteIn = useCallback((selected: string) => {
    setText((cur) => withQuote(cur, selected))
    setRecall(undefined)
    requestAnimationFrame(() => {
      const el = area.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
  }, [])
  // F15: the @ word at the cursor, and the session's files that match it.
  const [mention, setMention] = useState<{ start: number; query: string }>()
  const [found, setFound] = useState<string[]>([])
  const [foundAt, setFoundAt] = useState(0)
  useEffect(() => {
    if (!mention) {
      setFound([])
      return
    }
    let gone = false
    const t = setTimeout(() => {
      void api<{ files: string[] }>(
        "GET",
        `/api/files/find?session=${encodeURIComponent(sessionId)}&q=${encodeURIComponent(mention.query)}`,
      ).then((r) => {
        if (gone) return
        setFound(r.ok && r.data ? r.data.files : [])
        setFoundAt(0)
      })
    }, 120)
    return () => {
      gone = true
      clearTimeout(t)
    }
  }, [mention, sessionId])
  const pickMention = (rel: string) => {
    if (!mention) return
    const next = chooseMention(text, mention, rel)
    setText(next.text)
    setMention(undefined)
    requestAnimationFrame(() => {
      area.current?.focus()
      area.current?.setSelectionRange(next.caret, next.caret)
    })
  }
  const area = useRef<HTMLTextAreaElement>(null)
  // T-037: what the Markdown in the box is, coloured behind the text.
  const backdrop = useRef<HTMLDivElement>(null)
  const addUserText = useStore((s) => s.addUserText)
  const meta = useStore((s) => s.meta[sessionId])
  const insert = (more: string) => {
    setText((t) => (t && !/\s$/.test(t) ? t + " " : t) + more)
    area.current?.focus()
  }
  // Edit on a message you sent puts it here to change and send again; what you had typed is kept above it.
  useEffect(() => {
    const onCompose = (e: Event) => {
      const d = (e as CustomEvent<{ sessionId: string; text: string; chip?: { kind: ChipKind; label: string }; pictures?: File[] }>).detail
      if (d?.sessionId !== sessionId) return
      if (d.pictures?.length) void attachRef.current?.(d.pictures)
      // T-048: context comes in as a chip: a short token here, its text kept aside until you send.
      if (d.chip) {
        const n = ++chipSeq.current
        const chip = d.chip
        setChips((c) => ({ ...c, [n]: { kind: chip.kind, label: chip.label, text: d.text } }))
        const token = chipToken(chip.kind, n, chip.label)
        setText((t) => (t.trim() ? `${t.replace(/\s+$/, "")} ${token} ` : `${token} `))
      } else setText((t) => (t.trim() ? `${t}\n\n${d.text}` : d.text))
      requestAnimationFrame(() => {
        const a = area.current
        if (!a) return
        a.focus()
        a.setSelectionRange(a.value.length, a.value.length)
      })
    }
    window.addEventListener(COMPOSE_EVENT, onCompose)
    return () => window.removeEventListener(COMPOSE_EVENT, onCompose)
  }, [sessionId])
  // The compose event's pictures are attached as pasted ones are; read at the event, so it needs no new listener.
  const attachRef = useRef<(files: File[]) => Promise<boolean>>(undefined)
  // Pictures you paste, drop or add: shown as thumbnails, saved into the session's folder, and sent as references
  // with your message, so the prompt box keeps only what you typed (owner, 30 Oct).
  const [pictures, setPictures] = useState<Picture[]>([])
  // Other files you attached: an icon each, named to Claude with @ when you send (owner, 3 Nov).
  const [files, setFiles] = useState<AttachedFile[]>([])
  // A large paste: a card above the box, sent as a text file with the message (owner, 4 Nov).
  const [pasted, setPasted] = useState<Array<{ id: string; text: string }>>([])
  // E-009: a secret found in what you were sending; nothing goes until you choose. "Send as it is" passes it once.
  const [secretHold, setSecretHold] = useState<SecretHold>()
  const sendAsIs = useRef(false)
  // T-048: the context each chip in the box stands for, by its number.
  const [chips, setChips] = useState<Record<number, Chip>>({})
  const chipSeq = useRef(0)
  const addFiles = (rels: string[]) => {
    setFiles((f) => [
      ...f,
      ...rels
        .filter((rel) => !f.some((x) => x.rel === rel))
        .map((rel) => ({ rel, name: attachedName(rel) })),
    ])
    area.current?.focus()
  }
  const [viewing, setViewing] = useState<{ url: string; name: string }>()
  const [dropping, setDropping] = useState(false)
  /**
   * Files dropped on the prompt row: pictures as thumbnails, as when pasted; any other file is sent to the Host, which
   * checks its name against the policy and copies it into the session's attachments, and is mentioned in the prompt,
   * as Add files does.
   */
  async function attachDropped(given: File[]): Promise<void> {
    // R-140: through Neighbourhood Watch, pictures made smaller and anything still too big said (lib/remoteUpload).
    const { ok: files, tooBig } = await readyToSend(given)
    if (tooBig.length) toast.error(`A file may be up to ${MAX_FILE_BYTES / 1024 / 1024} MB, so these were not attached: ${tooBig.join(", ")}.`)
    const picture = (f: File) => /^image\/(png|jpeg|gif|webp)$/.test(f.type) && fitsOneMessage(f)
    await attachPictures(files.filter(picture))
    await attachAsFiles(files.filter((f) => !picture(f)).slice(0, 20))
  }
  /**
   * Owner, 24 Dec: files (a video, say) sent to the session, in parts when large, with how far each has got; each is
   * then named to Claude with @ like Add files.
   */
  async function attachAsFiles(given: File[]): Promise<void> {
    const mentions: string[] = []
    for (const f of given) {
      const id = f.size > 2 * 1024 * 1024 ? toast.loading(`Sending ${f.name}...`) : undefined
      const r = await sendFile(sessionId, f, (done) => {
        if (id !== undefined) toast.loading(`Sending ${f.name}: ${Math.round(done * 100)}%`, { id })
      })
      if (id !== undefined) toast.dismiss(id)
      if ("rel" in r) mentions.push(r.rel)
      else toast.error(`${f.name}: ${r.error}`)
    }
    if (mentions.length) addFiles(mentions)
  }
  attachRef.current = attachPictures
  async function attachPictures(given: File[]): Promise<boolean> {
    const { ok: files, tooBig } = await readyToSend(given.filter((f) => f.type.startsWith("image/")))
    if (tooBig.length) toast.error(`A file may be up to ${MAX_FILE_BYTES / 1024 / 1024} MB, so these were not attached: ${tooBig.join(", ")}.`)
    // A picture too large for one message (a long GIF through CNW) goes in parts as a file instead.
    const large = files.filter((f) => !fitsOneMessage(f))
    if (large.length) await attachAsFiles(large)
    const chosen = files.filter((f) => fitsOneMessage(f) && /^image\/(png|jpeg|gif|webp)$/.test(f.type))
    if (chosen.length === 0) return large.length > 0
    await Promise.all(
      chosen.map(async (f) => {
        const id = `p${++pictureSeq}`
        const url = URL.createObjectURL(f)
        const name = f.name && f.name !== "image.png" ? f.name : "Pasted picture"
        setPictures((p) => [...p, { id, name, url }])
        const data = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "")
          reader.readAsDataURL(f)
        })
        const r = await api<{ rel: string }>("POST", "/api/files/attach-data", {
          session: sessionId,
          name: f.name,
          type: f.type,
          data,
        })
        if (r.ok && r.data) {
          const rel = r.data.rel
          setPictures((p) => p.map((x) => (x.id === id ? { ...x, rel } : x)))
        } else {
          setPictures((p) => p.filter((x) => x.id !== id))
          URL.revokeObjectURL(url)
          toast.error(r.error ?? "The picture was not attached")
        }
      }),
    )
    area.current?.focus()
    return true
  }
  /** Pictures the + menu already saved into the folder: shown through the session's preview address. */
  async function addSavedPictures(rels: string[]) {
    const r = await api<{ base: string }>("POST", "/api/files/preview", { session: sessionId })
    const base = r.ok && r.data ? r.data.base : undefined
    if (!base) {
      insert(rels.map((rel) => `@${rel}`).join(" ") + " ")
      return
    }
    setPictures((p) => [
      ...p,
      ...rels.map((rel) => ({
        id: `p${++pictureSeq}`,
        name: rel.split("/").at(-1) ?? rel,
        url: base + rel.split("/").map(encodeURIComponent).join("/"),
        rel,
      })),
    ])
    area.current?.focus()
  }

  // T-020: the session's suggested next prompt, shown in the empty box; Tab fills it in.
  const suggestion = useStore((s) => s.suggestions[sessionId])
  // T-053: which key sends.
  const sendKey = useSendKey()
  const showMenu = (text === "/" || isCommand(text)) && !text.includes(" ") && !text.includes("\n")
  // O39: /mcp and the start of a name lists the servers you built that are running, so Tab completes the name.
  const typingMcp = /^\/mcp(?: \S*)?$/i.test(text)
  const [built, setBuilt] = useState<BuiltServerView[]>([])
  useEffect(() => {
    if (!typingMcp) return
    let live = true
    void listServers().then((r) => live && r.ok && setBuilt(r.data?.servers ?? []))
    return () => {
      live = false
    }
  }, [typingMcp])
  const mcpOptions = typingMcp && text.includes(" ") ? mcpMatches(text, built) : []
  const matches = mcpOptions.length
    ? mcpOptions
    : showMenu
      ? [...SLASH.filter((c) => c.cmd.startsWith(text.toLowerCase())), ...(text.toLowerCase() === "/mcp" ? mcpMatches(text, built) : [])]
      : []

  async function submit(hold = false) {
    // T-048: each chip's token becomes what it stands for.
    const t = expandChips(text.trim(), chips)
    if (!t && pictures.length === 0 && files.length === 0 && pasted.length === 0) return
    // E-009: everything sent is checked for a secret first, your words (commands too) and each paste, before it is
    // kept for recall or sent anywhere.
    // A bare command (/vim, /tasks, /plan) carries nothing that could be a secret, so it acts at once, unchecked.
    const bareCommand = isCommand(t) && !/\s/.test(t) && pasted.length === 0
    if (!sendAsIs.current && !bareCommand) {
      const found = await checkSecrets([t, ...pasted.map((p) => p.text)])
      if (found) {
        setSecretHold(found)
        return
      }
    }
    sendAsIs.current = false
    setSecretHold(undefined)
    rememberSent(sessionId, t)
    setRecall(undefined)
    if (starting) {
      toast(
        "This session is still starting. What you wrote stays here: send it once it is ready.",
        { id: "starting" },
      )
      return
    }
    // # and a note: a line for the project's CLAUDE.md, not a message (as Claude Code's #). A chat keeps its own memory.
    if (isNote(t) && !pictures.length && !files.length && !pasted.length && useStore.getState().sessions[sessionId]?.kind !== "chat") {
      const r = await send({ type: "memory_note_add", sessionId, note: t })
      if (!r.ok) {
        toast.error(r.error?.message ?? "The note was not added", { id: "note" })
        return
      }
      setText("")
      toast("Added to CLAUDE.md under Notes from you. Sessions started from now on read it; /memory shows it.", { id: "note" })
      return
    }
    if (isCommand(t)) {
      const [cmd, ...rest] = t.split(/\s+/)
      const arg = rest.join(" ")
      let r
      switch (cmd?.toLowerCase()) {
        case "/plan":
          r = await send({ type: "set_mode", sessionId, mode: "plan" })
          break
        case "/default":
          r = await send({ type: "set_mode", sessionId, mode: "default" })
          break
        case "/accept-edits":
          r = await send({ type: "set_mode", sessionId, mode: "acceptEdits" })
          break
        case "/auto":
          r = await send({ type: "set_mode", sessionId, mode: "auto" })
          break
        case "/extreme": {
          const cur = useStore.getState().sessions[sessionId]?.extreme === true
          r = await send({ type: "set_extreme", sessionId, on: !cur })
          break
        }
        case "/effort":
          r = EFFORTS.some((x) => x.id === arg)
            ? await send({ type: "set_effort", sessionId, effort: arg as EffortId })
            : {
                ok: false,
                error: { code: "bad-effort", message: "Use low, medium, high, xhigh or max" },
              }
          break
        case "/fast": {
          const cur = useStore.getState().sessions[sessionId]?.fast === true
          r = await send({ type: "set_fast", sessionId, on: arg === "on" ? true : arg === "off" ? false : !cur })
          break
        }
        case "/model":
          r = await send({ type: "set_model", sessionId, ...(arg ? { model: arg } : {}) })
          break
        case "/clear": {
          // T-046: a fresh session in this pane, set up as this one; this one stays in the sidebar.
          setText("")
          await clearSession(sessionId)
          return
        }
        case "/clone": {
          // T-073: a request for you to send; Claude runs git clone through your rules.
          const req = cloneRequest(arg)
          if (!req) {
            toast("Write /clone and a repository address, for example /clone https://github.com/acme/shop.git", { id: "clone" })
            return
          }
          setText(req)
          return
        }
        case "/publish":
          // T-073: a request for you to send; Claude runs gh repo create (private) and git push through your rules.
          setText(PUBLISH_REQUEST)
          return
        case "/mcp": {
          // O39: a server you built, given to this session; each of its calls still asks the Approver.
          if (!arg) {
            toast("Write the server's name after /mcp, for example /mcp greeter. Tab completes it.", { id: "mcp" })
            return
          }
          const u = await giveServer(sessionId, arg)
          if (!u.ok) {
            toast(u.error ?? "The server could not be given to this session.", { id: "mcp" })
            return
          }
          setText("")
          toast(`This session can now use ${u.data!.name} (${u.data!.tools.length === 1 ? "1 tool" : `${u.data!.tools.length} tools`}).`, { id: "mcp" })
          return
        }
        case "/side": {
          // T-034: a side session beside this one, in Plan mode, for something that came up.
          if (!arg) {
            toast("Write your question after /side, for example /side how is the cache invalidated?", { id: "side" })
            return
          }
          setText("")
          await startSide(sessionId, arg)
          return
        }
        case "/btw": {
          // A side question, answered from what was said while the session carries on; never sent to it.
          if (!arg) {
            toast("Write your question after /btw, for example /btw how far has it got?", {
              id: "btw",
            })
            return
          }
          setText("")
          void askSideQuestion(
            sessionId,
            arg,
            useStore.getState().transcripts[sessionId]?.items ?? [],
          )
          return
        }
        case "/tell": {
          // G18: a message to another open session, by its code, without leaving this one.
          const m = /^\/tell\s+([A-Za-z]{2,3})\s*(\d{3})\s+([\s\S]+)$/i.exec(t)
          if (!m) {
            toast(
              "Write /tell, a session's code and your message, for example /tell GT 407 run the tests",
              {
                id: "tell",
              },
            )
            return
          }
          const code = `${m[1]!.toUpperCase()} ${m[2]}`
          const target = Object.values(useStore.getState().sessions).find(
            (s) => sessionCode(s) === code && s.state !== "ended" && s.state !== "error",
          )
          if (!target || target.id === sessionId) {
            toast.error(
              target ? "That is this session: just write here." : `No open session is ${code}.`,
            )
            return
          }
          r = await send({ type: "tell", from: sessionId, to: target.id, text: m[3]! })
          if (r.ok) {
            addUserText(
              target.id,
              m[3]!,
              undefined,
              target.state === "running" || target.state === "waiting",
            )
            toast(`Sent to ${code}`, { id: "tell" })
          }
          break
        }
        case "/stop":
          r = await send({ type: "stop_session", sessionId })
          break
        case "/close":
          r = await send({ type: "close_session", sessionId })
          break
        case "/statusline":
          setText("")
          window.dispatchEvent(new CustomEvent(STATUS_LINE_EVENT, { detail: sessionId }))
          return
        case "/add-dir": {
          if (useStore.getState().sessions[sessionId]?.kind === "chat") {
            toast.error("/add-dir is for coding sessions, not chats.")
            return
          }
          if (!arg.trim()) {
            toast.error("Write /add-dir and the folder's full path, or choose Work in another folder too in the + menu.", { id: "add-dir" })
            return
          }
          if (await addDir(sessionId, arg)) setText("")
          return
        }
        case "/loop": {
          // Your own prompt, repeated by Codehouse while the session is idle; Claude Code's own scheduling is denied.
          const ask = parseLoop(arg)
          if ("error" in ask) {
            toast.error(ask.error, { id: "loop" })
            return
          }
          r = await send("off" in ask ? { type: "set_repeat", sessionId } : { type: "set_repeat", sessionId, ...ask })
          if (r.ok && !("off" in ask)) toast(`Repeating ${everyWords(ask.everySeconds)}, up to ${ask.max ?? 20} times. Stop repeating ends it.`, { id: "loop" })
          break
        }
        case "/vim": {
          const on = !useStore.getState().vimOn
          useStore.getState().setVimOn(on)
          setVim(vimStart())
          setText("")
          toast(on ? "Vim keys are on in the prompt box. Esc for normal mode, i to type." : "Vim keys are off.", { id: "vim" })
          return
        }
        case "/memory":
          setText("")
          if (useStore.getState().sessions[sessionId]?.kind === "chat") {
            toast("A chat's memory is under Memory in the sidebar.", { id: "memory" })
            return
          }
          window.dispatchEvent(new CustomEvent(TASKS_EVENT, { detail: { id: sessionId, panel: "memory" } }))
          return
        case "/agents":
          setText("")
          if (useStore.getState().sessions[sessionId]?.kind === "chat") {
            toast.error("/agents is for coding sessions, not chats.")
            return
          }
          window.dispatchEvent(new CustomEvent(TASKS_EVENT, { detail: { id: sessionId, panel: "agents" } }))
          return
        case "/tasks":
          setText("")
          window.dispatchEvent(new CustomEvent(TASKS_EVENT, { detail: sessionId }))
          return
        case "/init":
        case "/security-review": {
          const name = cmd!.slice(1).toLowerCase() as BuiltinCommand
          const st = useStore.getState().sessions[sessionId]
          if (st?.kind === "chat") {
            toast.error(`/${name} is for coding sessions, not chats.`)
            return
          }
          const offered = useStore.getState().meta[sessionId]?.slashCommands.includes(name) === true
          // D-062: what Codehouse's own check finds on the lines this session changed, nothing run.
          let local: LocalFinding[] = []
          if (name === "security-review") {
            const f = await send({ type: "change_findings", sessionId })
            local = f.ok ? ((f.data as { findings?: LocalFinding[] } | undefined)?.findings ?? []) : []
          }
          const prompt = builtinPrompt(name, offered, arg, local)
          addUserText(sessionId, prompt, undefined, st?.state === "running" || st?.state === "waiting")
          setText("")
          r = await send({ type: "prompt", sessionId, text: prompt })
          if (!r.ok) toast.error(r.error?.message ?? "The prompt was not sent")
          else if (offered && local.length)
            toast(`Codehouse's own check also found ${local.length === 1 ? "1 problem" : `${local.length} problems`} in this session's changes. They are listed in Changes.`)
          return
        }
        default: {
          // A Claude Code command or skill this session offers (the plus menu lists them) goes to Claude as typed.
          const own = useStore.getState().meta[sessionId]
          const name = (cmd ?? "").slice(1)
          if (own && (own.slashCommands.includes(name) || own.skills.includes(name))) {
            const st = useStore.getState().sessions[sessionId]?.state
            addUserText(sessionId, t, undefined, st === "running" || st === "waiting")
            setText("")
            r = await send({ type: "prompt", sessionId, text: t })
            if (!r.ok) toast.error(r.error?.message ?? "The prompt was not sent")
            return
          }
          toast.error(`Unknown command ${cmd}. Type / to see the list.`)
          return
        }
      }
      if (!r.ok) toast.error(r.error?.message ?? "That did not work")
      setText("")
      return
    }
    if (pictures.some((p) => !p.rel)) {
      toast("A picture is still being attached. Send again in a moment.")
      return
    }
    // Each large paste goes into the session's attachments as a text file, checked and recorded as a dropped file is.
    const pastedRels: string[] = []
    for (const [i, p] of pasted.entries()) {
      const r = await api<{ rel: string }>("POST", "/api/files/attach-data", {
        session: sessionId,
        kind: "file",
        name: pasted.length > 1 ? `pasted-text-${i + 1}.txt` : "pasted-text.txt",
        type: "text/plain",
        data: textToBase64(p.text),
      })
      if (!r.ok || !r.data) {
        toast.error(r.error ?? "The pasted text was not attached, so nothing was sent")
        return
      }
      pastedRels.push(r.data.rel)
    }
    // What Claude gets: your words, then a reference to each file and picture, which it opens.
    const named = [...files.map((f) => f.rel), ...pastedRels].map((rel) => `@${rel}`).join(" ")
    // F15: "@file:10-20" written out as "@file (lines 10 to 20)", so Claude reads those lines.
    const said = writeRanges(t)
    // T-049: a session named as context goes as its title and mark, so Claude may read it.
    const full = [linkSessions(said, Object.values(useStore.getState().sessions), sessionId), named, pictures.map((p) => `@${p.rel}`).join(" ")]
      .filter(Boolean)
      .join("\n\n")
    // While Claude works, the message waits for its next step (owner, 30 Oct), and says so until it is taken in.
    const st = useStore.getState().sessions[sessionId]?.state
    // T-039: Alt+Enter while Claude works holds it until the turn ends instead, in the list above the prompt box.
    if (hold && (st === "running" || st === "waiting")) {
      useHeld.getState().hold(sessionId, full)
      setText("")
      setPictures([])
      setFiles([])
      setPasted([])
      setChips({})
      toast("Held: it is sent when this turn ends.", { id: "held" })
      return
    }
    const shown = addUserText(
      sessionId,
      [said, named].filter(Boolean).join("\n\n"),
      pictures.map((p) => ({ url: p.url, name: p.name })),
      st === "running" || st === "waiting",
    )
    const box = { text: t, pictures, files, pasted, chips }
    setText("")
    setPictures([])
    setFiles([])
    setPasted([])
    setChips({})
    const r = await send({ type: "prompt", sessionId, text: full })
    if (!r.ok) {
      // Audit, 18 Dec: a message the Host refused (a session paused at a limit, changed instructions, a fault) was lost:
      // gone from the box and shown as sent. It leaves the transcript and goes back in the box, unless you have
      // started writing something else there meanwhile.
      useStore.getState().unsendUserText(sessionId, shown)
      if (!area.current?.value.trim()) {
        setText(box.text)
        setPictures(box.pictures)
        setFiles(box.files)
        setPasted(box.pasted)
        setChips(box.chips)
      }
      // D-059: the change to the project's instructions is shown above the prompt box for you to read.
      if (r.error?.code === "instructions-changed")
        window.dispatchEvent(new CustomEvent(INSTRUCTIONS_EVENT, { detail: sessionId }))
      toast.error(r.error?.message ?? "The prompt was not sent")
    }
  }

  return (
    <div className="relative grid gap-1">
      <QuoteSelection pane={quotePane} onQuote={quoteIn} disabled={disabled} />
      <HeldList sessionId={sessionId} onEdit={(held) => setText((cur) => (cur.trim() ? `${cur}\n\n${held}` : held))} />
      {/* E-031: side tasks Claude suggested, to start later as sessions of their own, or drop. */}
      <SuggestedTasks sessionId={sessionId} />
      {searching ? (
        <HistorySearch
          older={searching}
          onPick={(picked) => {
            setSearching(undefined)
            setText(picked)
            setRecall(undefined)
            requestAnimationFrame(() => area.current?.focus())
          }}
          onClose={() => {
            setSearching(undefined)
            requestAnimationFrame(() => area.current?.focus())
          }}
        />
      ) : null}
      {secretHold ? (
        <SecretPasteGuard
          hold={secretHold}
          onClean={() => {
            const [words = "", ...rest] = secretHold.cleaned
            setText(words)
            setChips({})
            setPasted((ps) => ps.map((p, i) => ({ ...p, text: rest[i] ?? p.text })))
            setSecretHold(undefined)
            toast("Taken out. Read it, then send.", { id: "secret" })
          }}
          onSendAnyway={() => {
            sendAsIs.current = true
            setSecretHold(undefined)
            void submit()
          }}
          onEdit={() => setSecretHold(undefined)}
        />
      ) : null}
      {matches.length > 0 ? (
        <ul
          role="listbox"
          aria-label="Commands"
          className="panel absolute bottom-full left-0 z-10 mb-1 m-0 w-[420px] list-none p-1"
        >
          {matches.map((c, i) => (
            <li key={c.cmd} role="option" aria-selected={i === active}>
              <button
                className={clsx(
                  "flex w-full gap-3 rounded border-0 bg-transparent px-2 py-1 text-left",
                  i === active && "bg-s2",
                )}
                onMouseDown={(e) => {
                  e.preventDefault()
                  setText(c.cmd + " ")
                  area.current?.focus()
                }}
              >
                <span className="mono font-semibold">{c.cmd}</span>
                <span className="text-mut">{c.help}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {mention && found.length > 0 && matches.length === 0 ? (
        <ul
          role="listbox"
          aria-label="Files"
          className="panel absolute bottom-full left-0 z-10 mb-1 m-0 w-[460px] max-w-full list-none p-1"
        >
          {found.map((rel, i) => (
            <li key={rel} role="option" aria-selected={i === foundAt}>
              <button
                className={clsx(
                  "mono w-full truncate rounded border-0 bg-transparent px-2 py-1 text-left text-[13px]",
                  i === foundAt && "bg-s2",
                )}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pickMention(rel)
                }}
              >
                {rel}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <label htmlFor={composerId} className="sr-only">
        Prompt
      </label>
      {pasted.length ? (
        <ul
          className="m-0 flex list-none flex-wrap gap-2 p-0 pl-12"
          aria-label="Pasted text to send"
        >
          {pasted.map((p) => (
            <li key={p.id}>
              <PastedCard
                text={p.text}
                onChange={(text) =>
                  setPasted((all) => all.map((x) => (x.id === p.id ? { ...x, text } : x)))
                }
                onRemove={() => {
                  setPasted((all) => all.filter((x) => x.id !== p.id))
                  area.current?.focus()
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {files.length ? (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0 pl-12" aria-label="Files to send">
          {files.map((f) => (
            <li key={f.rel}>
              <FileChip
                name={f.name}
                onRemove={() => {
                  setFiles((all) => all.filter((x) => x.rel !== f.rel))
                  area.current?.focus()
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {pictures.length ? (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0 pl-12" aria-label="Pictures to send">
          {pictures.map((p) => (
            <li key={p.id} className="pic-chip" data-busy={p.rel ? undefined : ""}>
              <button
                type="button"
                className="pic-thumb"
                aria-label={`Show ${p.name}`}
                onClick={() => setViewing({ url: p.url, name: p.name })}
              >
                <img src={p.url} alt="" />
              </button>
              {p.rel ? null : <span className="pic-busy">Attaching</span>}
              <button
                type="button"
                className="pic-remove"
                aria-label={`Remove ${p.name}`}
                onClick={() => {
                  setPictures((all) => all.filter((x) => x.id !== p.id))
                  area.current?.focus()
                }}
              >
                <Icon name="close" size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {viewing ? (
        <PictureViewer
          url={viewing.url}
          name={viewing.name}
          onClose={() => setViewing(undefined)}
        />
      ) : null}
      {/*
        One box, as Claude Code's own (owner, 3 Nov): + at the left, send and the microphone at the right, and the text
        between, which grows with what you write up to a limit and then scrolls. Drop files anywhere on it (owner, 1
        Nov): pictures as thumbnails, other files mentioned.
      */}
      <div
        className="composer-row composer-box"
        data-drop={dropping ? "" : undefined}
        onDragOver={(e) => {
          if (disabled || !e.dataTransfer.types.includes("Files")) return
          e.preventDefault()
          setDropping(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false)
        }}
        onDrop={(e) => {
          setDropping(false)
          const files = [...e.dataTransfer.files]
          if (disabled || !files.length) return
          e.preventDefault()
          void attachDropped(files)
        }}
      >
        <PlusMenu
          sessionId={sessionId}
          meta={meta}
          onInsert={insert}
          onPictures={(rels) => void addSavedPictures(rels)}
          onFiles={addFiles}
          onDeviceFiles={(chosen) => void attachDropped(chosen)}
          onStash={() => {
            const project = useStore.getState().sessions[sessionId]?.project
            if (!stashDraft(text, files.map((x) => x.rel), project)) return false
            setText("")
            setFiles([])
            setRecall(undefined)
            toast("Stashed. Bring it back from + then Stashed drafts.", { id: "stash" })
            return true
          }}
          onRestore={(d) => {
            setText((cur) => (cur.trim() ? `${cur.trimEnd()}\n\n${d.text}` : d.text))
            if (d.files.length) addFiles(d.files)
            area.current?.focus()
          }}
          disabled={disabled}
        />
        <div className="composer-field">
        <div aria-hidden="true" dir="auto" className="composer-backdrop" ref={backdrop}>
          {marks(text).map((m, i) => (
            <span key={i} className={`md-${m.kind}`}>
              {m.text}
            </span>
          ))}
          {"\u200b"}
        </div>
        <textarea
          id={composerId}
          dir="auto"
          ref={area}
          className="composer-input composer-md"
          onScroll={(e) => {
            if (backdrop.current) backdrop.current.scrollTop = e.currentTarget.scrollTop
          }}
          onPaste={(e) => {
            const files = [...e.clipboardData.files]
            if (files.length) {
              e.preventDefault()
              void attachPictures(files)
              return
            }
            const pastedText = e.clipboardData.getData("text/plain")
            if (isLargePaste(pastedText)) {
              e.preventDefault()
              setPasted((p) => [...p, { id: `t${++pictureSeq}`, text: pastedText }])
            }
          }}
          rows={1}
          maxLength={100_000}
          disabled={disabled}
          title={`${sendKey === "enter" ? "Enter sends, Shift+Enter adds a line" : sendKey === "button" ? "Return adds a line; the Send button sends" : "Ctrl+Enter sends, Enter adds a line"}, / for commands, @ for files`}
          placeholder={
            disabled
              ? "This session has ended"
              : suggestion
                ? `${suggestion}   (Tab to use it)`
                : composerOnPhone
                  ? "Message"
                  : "Write a prompt, / for commands, @ for files"
          }
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setRecall(undefined)
            setActive(0)
            setMention(mentionAt(e.target.value, e.target.selectionStart ?? e.target.value.length))
          }}
          onKeyDown={(e) => {
            // /vim: in normal mode the keys move and edit; in insert mode only Esc is vim's.
            // An open list of commands or files keeps its own keys (Esc closes it).
            if (vimOn && !e.nativeEvent.isComposing && matches.length === 0 && !(mention && found.length > 0)) {
              const el = e.currentTarget
              const r = vimKey(vim, e.key, text, el.selectionStart, { ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey })
              if (r.state !== vim) setVim(r.state)
              if (r.handled) {
                e.preventDefault()
                if (r.send) {
                  setVim(vimStart())
                  void submit()
                  return
                }
                if (r.text !== text) {
                  vimCaret.current = r.caret
                  setText(r.text)
                } else el.setSelectionRange(r.caret, r.caret)
                return
              }
            }
            // Ctrl+R, as in a terminal, and Command-R on a Mac as well: search your prompts.
            if (e.key === "r" && (e.ctrlKey || (isMac() && e.metaKey)) && !e.altKey && !e.shiftKey) {
              e.preventDefault()
              setSearching(
                Object.values(useStore.getState().transcripts).flatMap((t) =>
                  t.items.flatMap((i) => (i.kind === "user" ? [i.text] : [])),
                ),
              )
              return
            }
            // T-020: Tab in an empty box fills in the suggested next prompt; you still send it yourself.
            if (e.key === "Tab" && !e.shiftKey && !text && suggestion && matches.length === 0 && !(mention && found.length > 0)) {
              e.preventDefault()
              setText(suggestion)
              return
            }
            if (mention && found.length > 0) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault()
                setFoundAt(
                  (a) => (a + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length,
                )
                return
              }
              if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
                e.preventDefault()
                pickMention(found[foundAt] ?? found[0]!)
                return
              }
            }
            if (mention && e.key === "Escape") {
              e.preventDefault()
              setMention(undefined)
              return
            }
            if (matches.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault()
              setActive(
                (a) => (a + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length,
              )
            } else if (matches.length > 0 && e.key === "Tab") {
              e.preventDefault()
              setText((matches[active]?.cmd ?? text) + " ")
            } else if (
              (e.key === "ArrowUp" || e.key === "ArrowDown") &&
              !e.shiftKey &&
              !e.altKey &&
              !e.ctrlKey &&
              !e.metaKey
            ) {
              const el = e.currentTarget
              const step = recallStep(sessionId, e.key, text, el.selectionStart === 0 && el.selectionEnd === 0, recall)
              if (step) {
                e.preventDefault()
                setText(step.text)
                setRecall(step.recall)
              }
            } else if (
              // T-037: the key that makes a new line continues a list or closes a code block; Tab indents a list item.
              !e.nativeEvent.isComposing &&
              ((e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.altKey && (sendKey === "enter" ? e.shiftKey : !e.shiftKey)) || (e.key === "Tab" && !e.ctrlKey && !e.altKey)) &&
              (() => {
                const el = e.currentTarget
                const edit =
                  e.key === "Tab"
                    ? indentList(text, el.selectionStart, el.selectionEnd, e.shiftKey)
                    : newLine(text, el.selectionStart, el.selectionEnd)
                if (!edit) return false
                e.preventDefault()
                setText(edit.text)
                requestAnimationFrame(() => area.current?.setSelectionRange(edit.caret, edit.caret))
                return true
              })()
            ) {
              // handled above
            } else if (sends({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, isComposing: e.nativeEvent.isComposing }, sendKey)) {
              // T-053: Enter, or Ctrl+Enter when that is the choice (then Enter makes a new line).
              e.preventDefault()
              void submit(e.altKey)
            }
          }}
        />
        </div>
        <span className="composer-tools">
          {vimOn ? (
            <span className="composer-vim" aria-live="polite" title="Vim keys are on (/vim to turn them off)">
              {vim.mode === "normal" ? "NORMAL" : "INSERT"}
            </span>
          ) : null}
          {/* Owner, 29 Dec: a small note that Ctrl+Return sends from the keyboard (the desktop; CNW sends by the button). */}
          {sendKey === "mod-enter" && !disabled ? (
            <span className="composer-hint" title="Return adds a line">
              {onMac("Ctrl+Return", "Command+Return")} to send
            </span>
          ) : null}
          <VoiceButton target={area} disabled={disabled} />
          <button
            type="button"
            className="btn composer-icon composer-send"
            aria-label="Send"
            title={sendKey === "button" ? "Send" : sendKey === "enter" ? "Send (Enter)" : `Send (${onMac("Ctrl+Return", "Command+Return")})`}
            disabled={
              disabled ||
              (!text.trim() && pictures.length === 0 && files.length === 0 && pasted.length === 0)
            }
            onClick={() => void submit()}
          >
            <Icon name="send" />
          </button>
        </span>
      </div>
    </div>
  )
}

function TodoPanel({ todos }: { todos: Todo[] }) {
  return (
    <section aria-label="Todo list">
      <h2 className="m-0 mb-2 text-[15px]">Todo list</h2>
      {todos.length === 0 ? (
        <p className="m-0 text-mut">Claude has not made a list yet.</p>
      ) : (
        <StepList todos={todos} />
      )}
    </section>
  )
}

function SessionFacts({ sessionId }: { sessionId: string }) {
  const cost = useStore((s) => s.usage?.bySession?.[sessionId]?.costUsd)
  return cost === undefined ? null : (
    <p className="mt-6 text-mut">
      Spend this session: <strong>{money(cost)}</strong>
    </p>
  )
}

/**
 * A run of tool calls as one line, "Ran 2 commands, read schema.ts", that opens to each call and its output. It
 * says when one of them is waiting for you.
 */
export const ToolGroup = memo(function ToolGroup({
  tools,
  onOpenArtifact,
  onOpenFile,
}: {
  tools: Array<Extract<Item, { kind: "tool" }>>
  onOpenArtifact?: () => void
  /** Opens a file Claude made beside the chat (owner, 3 Nov). */
  onOpenFile?: (file: string) => void
}) {
  // Files Claude made here, once each, with the newest version: a card to open each (owner, 3 Nov).
  const made = [
    ...new Set(
      tools
        .filter((t) => t.name === "Write" && t.result && !t.result.isError)
        .map((t) => t.input.file_path)
        .filter((p): p is string => typeof p === "string"),
    ),
  ]
  // What a chat saved to show you, as cards under the line (Stitch, R8), not folded away in it.
  const artifacts = tools.filter(
    (t) => t.name === "mcp__companion__save_artifact" && t.result && !t.result.isError,
  )
  const [open, setOpen] = useState(useContext(DetailView) === "verbose")
  const waiting = useStore((st) =>
    tools.some(
      (t) =>
        !t.result && Object.values(st.pending).some((p) => p.request.toolUseId === t.toolUseId),
    ),
  )
  const blocked = useStore(
    (st) => tools.filter((t) => st.decisions[t.toolUseId]?.outcome === "deny").length,
  )
  // What the tools gave back as pictures (a page Claude captured, a picture it read), beside the line.
  const pictures = useMemo(() => tools.flatMap((t) => t.result?.images ?? []), [tools])
  const [viewing, setViewing] = useState<Shown>()
  return (
    <div className={clsx(tools[0]?.subagent && "ml-5")}>
      <div className="tool-group-row">
        <button
          type="button"
          className="tool-group-line"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          onKeyDown={(e) => {
            // The tool rows as a tree (W1-12): Right opens, Left closes, Up and Down move between rows.
            if (e.key === "ArrowRight" && !open) setOpen(true)
            else if (e.key === "ArrowLeft" && open) setOpen(false)
            else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              const rows = [
                ...(e.currentTarget
                  .closest(".pane-transcript")
                  ?.querySelectorAll<HTMLElement>(".tool-group-line") ?? []),
              ]
              const at = rows.indexOf(e.currentTarget)
              rows[at + (e.key === "ArrowDown" ? 1 : -1)]?.focus()
            } else return
            e.preventDefault()
          }}
        >
          <span>{summarise(tools)}</span>
          {waiting ? <span className="font-semibold text-tx">Waiting for you</span> : null}
          {blocked ? <span className="font-semibold text-sev">{blocked} blocked</span> : null}
          <span aria-hidden="true">{open ? "▾" : "▸"}</span>
        </button>
        {pictures.length ? (
          <span className="tool-pics">
            {pictures.slice(0, 3).map((p, i) => (
              <button
                key={i}
                type="button"
                className="pic-tool"
                aria-label={`Show ${p.name}`}
                onClick={() => setViewing(p)}
              >
                <img src={p.url} alt="" />
              </button>
            ))}
            {pictures.length > 3 ? (
              <span className="text-xs text-mut">and {pictures.length - 3} more</span>
            ) : null}
          </span>
        ) : null}
      </div>
      {onOpenFile
        ? made.map((file) => {
            const name = file.split(/[\\/]/).at(-1) ?? file
            return (
              <div key={file} className="made-file">
                <FileChip name={name} />
                <span className="min-w-0 truncate">{name}</span>
                <button
                  type="button"
                  className="btn !min-h-7 !px-2 text-[13px]"
                  aria-label={`Open ${name}`}
                  onClick={() => onOpenFile(file)}
                >
                  Open
                </button>
              </div>
            )
          })
        : null}
      {artifacts.map((t) => (
        <ArtifactCard
          key={t.id}
          title={typeof t.input.title === "string" ? t.input.title : "Artifact"}
          kind={t.input.kind === "svg" ? "svg" : t.input.kind === "mermaid" ? "mermaid" : "html"}
          onOpen={onOpenArtifact}
        />
      ))}
      {viewing?.url ? (
        <PictureViewer
          url={viewing.url}
          name={viewing.name}
          onClose={() => setViewing(undefined)}
        />
      ) : null}
      {open ? (
        <div className="grid gap-1.5 pt-1.5">
          {tools.map((t) => (
            <ToolCard key={t.id} item={t} />
          ))}
        </div>
      ) : null}
    </div>
  )
})

/** When a message arrived, small and quiet; the full date and time for a screen reader. */
function Stamp({ at, end }: { at?: number; end?: boolean }) {
  if (!at) return null
  return (
    <time
      dateTime={new Date(at).toISOString()}
      className={clsx("msg-time", end && "text-right")}
      aria-label={longStamp(at)}
    >
      {stamp(at)}
    </time>
  )
}

/**
 * What you sent, with the pictures you attached, each opening large. After a restart a picture comes back from the
 * session folder, where it was saved when you attached it.
 */
function UserMessage({
  text,
  images,
  sessionId,
  point,
  itemId,
  at,
}: {
  text: string
  /** When it was sent, for putting files back from Edit (T-042). */
  at?: number
  /** The item it is on screen, for its versions (CH-03). */
  itemId?: string
  images?: Shown[]
  sessionId?: string
  /** Where Retry and Edit carry on from. */
  point?: { before?: string; first?: boolean }
}) {
  const [viewing, setViewing] = useState<{ url: string; name: string }>()
  // Owner, 11 Dec: a file you sent, a large paste among them, opens to be read again.
  const [reading, setReading] = useState<{ rel: string; name: string }>()
  const [editing, setEditing] = useState<string>()
  // Owner, 14 Dec: Send is taken once; starting the fork takes a few seconds.
  const [starting, setStarting] = useState(false)
  const [revertRef, setRevertRef] = useState<string>()
  const canFork = Boolean(sessionId && point && (point.before || point.first))
  const { shown, retry } = usePictures(sessionId, images)
  const { words, files } = splitAttachments(text)
  return (
    <div className="ml-auto grid max-w-[80%] justify-items-end gap-1.5">
      {files.length ? (
        <div
          className="flex flex-wrap justify-end gap-1.5"
          aria-label="Files you sent"
          role="group"
        >
          {files.map((f) => (
            <FileChip key={f.rel} name={f.name} onOpen={sessionId ? () => setReading(f) : undefined} />
          ))}
        </div>
      ) : null}
      {shown.length ? (
        <div className="flex flex-wrap justify-end gap-1.5">
          {shown.map((im, i) =>
            im.url ? (
              <button
                key={i}
                type="button"
                className="pic-sent"
                aria-label={`Show ${im.name}`}
                onClick={() => setViewing({ url: im.url as string, name: im.name })}
              >
                <img src={im.url} alt={im.name} onError={retry} />
              </button>
            ) : (
              <span key={i} className="pic-sent pic-missing">
                {im.name}
              </span>
            ),
          )}
        </div>
      ) : null}
      {editing !== undefined && sessionId && point ? (
        <form
          className="grid w-full min-w-[min(520px,100%)] gap-1.5"
          aria-label="Edit your message"
          onSubmit={(e) => {
            e.preventDefault()
            const said = editing.trim()
            if (!said || starting) return
            setStarting(true)
            void carryOnFrom(sessionId, point, said, revertRef ? { revertRef } : {})
              .then((ok) => ok && setEditing(undefined))
              .finally(() => setStarting(false))
          }}
        >
          <textarea
            className="field"
            rows={Math.min(10, Math.max(2, editing.split("\n").length))}
            autoFocus
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(undefined)
              // Owner, 28 Dec: only the button sends; Return adds a line.
              if (sends({ key: e.key, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, isComposing: e.nativeEvent.isComposing }, getSendKey())) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          {at && point.before ? <EditRevert sessionId={sessionId} at={at} onRef={setRevertRef} /> : null}
          <span className="flex justify-end gap-2">
            <button type="button" className="btn !min-h-7" onClick={() => setEditing(undefined)}>
              Cancel
            </button>
            <button className="btn btn-primary !min-h-7" disabled={!editing.trim() || starting}>
              {starting ? "Starting…" : "Send"}
            </button>
          </span>
        </form>
      ) : words ? (
        <div dir="auto" className="msg-you whitespace-pre-wrap [overflow-wrap:anywhere]">
          <span className="sr-only">You: </span>
          {words}
        </div>
      ) : null}
      {text ? (
        <div className="msg-actions">
          {itemId ? <BranchNav itemId={itemId} /> : null}
          <CopyButton text={text} what="your message" />
          {sessionId && canFork && point ? (
            <button
              type="button"
              className="copy-btn"
              aria-label="Retry: carry on from just before this message, sending it again"
              onClick={() => void carryOnFrom(sessionId, point, text)}
            >
              <Icon name="auto" size={14} className="copy-icon" />
              Retry
            </button>
          ) : null}
          {sessionId ? (
            <button
              type="button"
              className="copy-btn"
              aria-label={
                canFork
                  ? "Edit your message and carry on from it"
                  : "Edit your message in the prompt box"
              }
              onClick={() => (canFork ? setEditing(text) : composeIn(sessionId, text))}
            >
              <Icon name="rename" size={14} className="copy-icon" />
              Edit
            </button>
          ) : null}
        </div>
      ) : null}
      {viewing ? (
        <PictureViewer
          url={viewing.url}
          name={viewing.name}
          onClose={() => setViewing(undefined)}
        />
      ) : null}
      {reading && sessionId ? (
        <SentFileViewer sessionId={sessionId} rel={reading.rel} name={reading.name} onClose={() => setReading(undefined)} />
      ) : null}
    </div>
  )
}

/**
 * A code block with its language and a Copy button, as in the ChatGPT and Claude apps (owner, 1 Nov). A review's
 * findings block (G16) shows as the review card instead, when it reads as findings.
 */
function CodeBlock({ children, ...rest }: ComponentProps<"pre">) {
  const pre = useRef<HTMLPreElement>(null)
  const code = isValidElement<{ className?: string; children?: unknown }>(children)
    ? children
    : undefined
  const language = /language-([\w+#.-]+)/.exec(code?.props.className ?? "")?.[1]
  const findings =
    language === REVIEW_FENCE && typeof code?.props.children === "string"
      ? parseFindings(code.props.children)
      : undefined
  if (findings) return <ReviewCard findings={findings} />
  // T-076: a review guide block shows as the guide card.
  const stops = language === GUIDE_FENCE && typeof code?.props.children === "string" ? parseGuide(code.props.children) : undefined
  if (stops) return <GuideCard stops={stops} />
  return (
    <div className="code-block">
      <div className="code-head">
        <span className="mono text-xs text-mut">{language ?? "code"}</span>
        <CopyButton text={() => pre.current?.textContent ?? ""} what="the code" />
      </div>
      <pre ref={pre} {...rest}>
        {children}
      </pre>
    </div>
  )
}
/**
 * A link in Claude's words. One to a page on this computer opens in the pane's viewer when Settings, Viewer says so;
 * every other link opens in a new window (your browser), never in Codehouse's own page (owner, 18 Nov).
 */
function TranscriptLink({ href, children, ...rest }: ComponentProps<"a">) {
  const openHere = useContext(OpenLocalPage)
  const local = typeof href === "string" && LOCAL_PAGE.test(href)
  return (
    <a
      {...rest}
      href={href}
      {...outward(href)}
      onClick={(e) => {
        if (!local || !openHere || !readViewerPrefs().localLinks) return
        e.preventDefault()
        openHere(href!)
      }}
    >
      {children}
    </a>
  )
}

/** Exported for apps/web/test/links.test.tsx. */
// T-052: maths in a reply is drawn with KaTeX; any other code is as before.
export const MARKDOWN_PARTS = { pre: mathPre(CodeBlock), code: mathCode, a: TranscriptLink }
/** remark-math with its single-dollar maths off, so a price stays a price (mathText turns plain maths into $). */
export const REPLY_PLUGINS = [remarkGfm, [remarkMath, { singleDollarTextMath: false }]] as NonNullable<ComponentProps<typeof Markdown>["remarkPlugins"]>

/**
 * What Claude said. Copy gives the Markdown to a plain editor and the formatted text to Word or Outlook, as the
 * ChatGPT and Claude apps do.
 */
function ClaudeText({ text, at, subagent }: { text: string; at?: number; subagent?: string }) {
  const body = useRef<HTMLDivElement>(null)
  return (
    <div
      dir="auto"
      className={clsx(
        "reply [overflow-wrap:anywhere] [&_code]:font-[var(--font-code)] [&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:bg-s2 [&_pre]:p-3 [&_table]:border-collapse [&_td]:border [&_td]:border-line [&_td]:px-2 [&_th]:border [&_th]:border-line [&_th]:px-2",
        subagent && "ml-5 border-l-2 border-line pl-3",
      )}
    >
      <div ref={body}>
        <Markdown remarkPlugins={REPLY_PLUGINS} components={MARKDOWN_PARTS}>
          {mathText(text)}
        </Markdown>
      </div>
      <div className="msg-actions justify-start">
        <CopyButton
          text={text}
          html={() => plainHtml(body.current)}
          what={subagent ? "the subagent's reply" : "Claude's reply"}
        />
        <ReadAloud text={text} what={subagent ? "the subagent's reply" : "Claude's reply"} />
        <Stamp at={at} />
      </div>
    </div>
  )
}

/** The rendered reply as html for pasting, without the code blocks' own Copy bars. */
function plainHtml(el: HTMLElement | null): string | undefined {
  if (!el) return undefined
  const copy = el.cloneNode(true) as HTMLElement
  for (const bar of copy.querySelectorAll(".code-head")) bar.remove()
  return copy.innerHTML
}

export const ItemView = memo(function ItemView({
  item,
  sessionId,
}: {
  item: Item
  sessionId?: string
}) {
  const verbose = useContext(DetailView) === "verbose"
  switch (item.kind) {
    case "user":
      return (
        <>
          <UserMessage
            text={item.text}
            images={item.images}
            sessionId={sessionId}
            itemId={item.id}
            {...(item.at ? { at: item.at } : {})}
            point={{
              ...(item.before ? { before: item.before } : {}),
              ...(item.first ? { first: true } : {}),
            }}
          />
          {item.queued ? (
            <p className="m-0 mt-1 flex flex-wrap items-center justify-end gap-2 text-[13px] text-mut">
              Queued: Claude reads it at its next step.
              {sessionId ? <InterruptNow sessionId={sessionId} /> : null}
            </p>
          ) : (
            <Stamp at={item.at} end />
          )}
        </>
      )
    case "text":
      return (
        <ReviewSession.Provider value={sessionId}>
          <ClaudeText text={item.text} at={item.at} subagent={item.subagent} />
        </ReviewSession.Provider>
      )
    case "thinking":
      return (
        <details className="text-mut" open={verbose || undefined}>
          <summary className="cursor-pointer">Thinking</summary>
          <p className="whitespace-pre-wrap">{item.text}</p>
        </details>
      )
    case "tool":
      return <ToolCard item={item} />
    case "result":
      return (
        <p className={clsx("m-0 text-xs", item.isError ? "font-semibold text-sev" : "text-mut")}>
          {item.stopped
            ? item.text
            : item.isError
              ? `Turn ended with an error: ${item.text}`
              : "Turn finished."}
          {item.costUsd !== undefined ? ` Session cost so far ${money(item.costUsd)}.` : ""}
          {item.isError && !item.stopped ? (
            <>
              {" "}
              <CopyButton text={item.text} what="the error" />
            </>
          ) : null}
        </p>
      )
    case "system":
      return <p className="m-0 text-xs text-mut">{item.text}</p>
  }
})

function ToolCard({ item }: { item: Extract<Item, { kind: "tool" }> }) {
  const input = item.input
  const s = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : undefined)
  const isShell = item.name === "Bash" || item.name === "PowerShell"
  const path = s("file_path") ?? s("path")
  // A file from a chat project's knowledge, which the chat's own folder holds a copy of (W1-07).
  const knowledge =
    item.name === "Read" && path !== undefined && /[\\/]knowledge[\\/][^\\/]+$/.test(path)
  const edit =
    item.name === "Edit" && s("old_string") !== undefined && s("new_string") !== undefined
  const waiting = useStore(
    (st) =>
      !item.result && Object.values(st.pending).some((p) => p.request.toolUseId === item.toolUseId),
  )
  // Why it was allowed, asked or stopped (F2). Your rules' allows stay quiet: most calls are those.
  const decision = useStore((st) => st.decisions[item.toolUseId])
  const said = decision ? describeDecision(decision) : undefined
  const [viewing, setViewing] = useState<Shown>()
  const setRoute = useStore((st) => st.setRoute)
  const changeable =
    decision !== undefined &&
    (decision.decidedBy === "rules" || decision.decidedBy === "judge") &&
    decision.ruleId !== "claude-code-auto" &&
    decision.ruleId !== "ask-user-question" &&
    decision.ruleId !== "exit-plan-mode"
  return (
    <details
      className={clsx("panel", item.subagent && "ml-5")}
      open={edit || useContext(DetailView) === "verbose" || undefined}
    >
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-2 px-3 py-1.5">
        <strong>{item.name}</strong>
        {knowledge ? (
          <span className="text-xs font-semibold text-acc">Project knowledge</span>
        ) : null}
        <span className="mono min-w-0 flex-1 truncate text-xs text-mut">
          {isShell
            ? s("command")?.split("\n")[0]
            : (path ?? s("pattern") ?? s("description") ?? "")}
        </span>
        {said?.mark ? (
          <span className={clsx("text-xs font-semibold", said.stopped ? "text-sev" : "text-tx")}>
            {said.mark}
          </span>
        ) : null}
        {item.result ? (
          <span
            className={clsx("text-xs", item.result.isError ? "font-semibold text-sev" : "text-mut")}
          >
            {item.result.isError ? "Failed" : "Done"}
          </span>
        ) : waiting ? (
          <span className="text-xs font-semibold">Waiting for you</span>
        ) : (
          <span className="text-xs text-mut">No result yet</span>
        )}
      </summary>
      <div className="grid gap-2 border-t border-line p-3">
        {said ? (
          <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-mut">
            <span className="[overflow-wrap:anywhere]">{said.line}</span>
            {changeable ? (
              <button
                type="button"
                className="btn !min-h-6 !text-[12px]"
                onClick={() => setRoute("policy")}
              >
                Change what Claude may do
              </button>
            ) : null}
          </p>
        ) : null}
        {isShell ? (
          <div className="copyable">
            <pre className="cmd">{s("command")}</pre>
            <CopyButton text={s("command") ?? ""} what="the command" />
          </div>
        ) : edit ? (
          <div className="copyable">
            <EditDiff oldText={s("old_string") as string} newText={s("new_string") as string} />
            <CopyButton
              text={s("new_string") as string}
              what="the new text"
              label="Copy new text"
            />
          </div>
        ) : (
          <div className="copyable">
            <pre className="cmd">{JSON.stringify(input, null, 2)}</pre>
            <CopyButton text={JSON.stringify(input, null, 2)} what="the input" />
          </div>
        )}
        {path ? (
          <p className="m-0 flex flex-wrap items-center gap-2">
            <span className="mono text-xs text-mut [overflow-wrap:anywhere]">{path}</span>
            <CopyButton text={path} what="the path" label="Copy path" />
          </p>
        ) : null}
        {item.result && (item.result.text || !item.result.images?.length) ? (
          <div className="copyable">
            <pre className={clsx("cmd max-h-72 overflow-auto", item.result.isError && "text-sev")}>
              {item.result.text.length > 20_000
                ? item.result.text.slice(0, 20_000) +
                  `\n[${item.result.text.length - 20_000} more characters not shown]`
                : item.result.text || "(no output)"}
            </pre>
            {item.result.text ? (
              <CopyButton text={item.result.text} what="the output" label="Copy output" />
            ) : null}
          </div>
        ) : null}
        {item.result?.images?.length ? (
          <span className="flex flex-wrap gap-1.5">
            {item.result.images.map((p, i) => (
              <button
                key={i}
                type="button"
                className="pic-sent"
                aria-label={`Open ${p.name}`}
                onClick={() => setViewing(p)}
              >
                <img src={p.url} alt={p.name} />
              </button>
            ))}
          </span>
        ) : null}
      </div>
      {viewing?.url ? (
        <PictureViewer
          url={viewing.url}
          name={viewing.name}
          onClose={() => setViewing(undefined)}
        />
      ) : null}
    </details>
  )
}


/** An artifact Claude saved, in the reply where it was made: its title and kind, and Open beside the chat. */
function ArtifactCard({
  title,
  kind,
  onOpen,
}: {
  title: string
  kind: "svg" | "html" | "mermaid"
  onOpen?: () => void
}) {
  return (
    <div className="artifact-card" role="group" aria-label={`Artifact: ${title}`}>
      <span aria-hidden="true" className="artifact-icon">
        {kind === "svg" ? "◇" : "▤"}
      </span>
      <span className="grid min-w-0">
        <span className="truncate font-semibold">{title}</span>
        <span className="text-[12px] text-mut">
          {kind === "svg" ? "A picture (SVG)" : kind === "mermaid" ? "A diagram (Mermaid)" : "A page (HTML)"}, shown in a sandbox
        </span>
      </span>
      {onOpen ? (
        <button type="button" className="btn ml-auto !min-h-7" onClick={onOpen}>
          Open
        </button>
      ) : null}
    </div>
  )
}
