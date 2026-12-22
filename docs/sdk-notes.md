# SDK notes

Verified on 2026-10-26 by reading the installed type definitions. Later phases use only APIs recorded here. Items marked UNVERIFIED are not yet confirmed by the spike.


## Agent SDK 0.3.329, Claude Code 2.1.329 (C-008, 20 Nov 2026)

From 0.3.310 (Claude Code 2.1.310). Checked against the SDK's own changelog for 0.3.311 to 0.3.329, and live:

- **Hooks as arrays (0.3.327, breaking).** A hook event's value and a matcher's `hooks` must be arrays. The Host already passes `PreToolUse: [{ hooks: [floor] }]` and the like, so nothing changed. Options that cannot be sent to Claude Code are now refused at `query()`; none of the Host's are.
- **Stricter, which suits invariants 1 and 2.** A permission check that fails after a PreToolUse hook allowed the call now goes to `canUseTool` (0.3.323). Read-only git commands in a repository other than the working directory's now go through the permission flow (0.3.325). A PreToolUse hook that cannot answer gets a `hook_no_verdict` warning (0.3.325).
- **canUseTool unchanged in what matters.** `suggestions` for Bash now lists rules only when saving them would allow the command (0.3.325); the Host never returns `updatedPermissions` (invariant 5), so this does not reach it. The `description` passed to `canUseTool` masks secrets better (0.3.326); `input` is unchanged.
- **MCP servers.** `createSdkMcpServer()` servers in an agent's `mcpServers` are now ignored with a warning (0.3.327); the Host gives its in-process Companion at the top level, as before. `mcpServersDelivery` (0.3.326) is left at its default (`argv`), which a later release may change: recheck then.
- **The shadow warning (invariant 4)** is still `process.emitWarning(..., { code: "CLAUDE_SDK_CAN_USE_TOOL_SHADOWED" })` with "canUseTool will not be invoked for: ..." in sdk.mjs, so the Host's fatal check is unchanged.
- **Live, 20 Nov** (`probes/companion-live-probe.ts`, on this laptop's sign-in): a call to the Companion reached the PreToolUse hook and then `canUseTool`, both reporting `mcp_server` / `mcpServer` `{ name: "companion", source: "sdk" }`, and the tool ran; `ToolSearch` reached the hook only, as before.
- `CLAUDE_CODE_RANGE` (claude-range.ts) is now 2.1.329 to 2.1.329: sessions run only the bundled Claude Code.
- **`maxBudgetUsd` (used from 22 Nov, D-074).** `Options.maxBudgetUsd?: number` (sdk.d.ts 0.3.329): the query stops with an `error_max_budget_usd` result once its estimated cost passes the figure. It counts what `total_cost_usd` counts, from the start of that `query()` call (a resumed session's earlier spend is not counted again). The Host passes it only when a session is started with `maxBudgetUsd` (the behaviour check's spend cap); no other session has one.

## Versions

| Package | Version | Notes |
|---|---|---|
| `@anthropic-ai/claude-agent-sdk` | 0.3.310 | Types in `sdk.d.ts` and `sdk-tools.d.ts`. Bundled binary comes from `@anthropic-ai/claude-agent-sdk-win32-x64` (optional dependency, installed). |
| `@modelcontextprotocol/sdk` | 1.32.2 | Subpath exports: `/client`, `/server`, plus deep imports such as `server/mcp.js`. |
| `zod` | 4.6.7 | The Agent SDK imports `zod/v4`. |
| Node | 24.15.0 | |
| pwsh | 7.6.9 | |

## Agent SDK

### `query()`

```ts
query({ prompt: string | AsyncIterable<SDKUserMessage>, options?: Options }): Query
```

`Query` extends `AsyncGenerator<SDKMessage, void>`. Control methods work only with streaming input (an `AsyncIterable` prompt): `interrupt()`, `setPermissionMode(mode)`, `setModel(model?)`, `applyFlagSettings(...)`, `initializationResult()`, `close()`.

### Streaming input message

```ts
type SDKUserMessage = {
  type: "user"
  message: MessageParam            // { role: "user", content: string | blocks }
  parent_tool_use_id: string | null
  isSynthetic?: boolean
  priority?: "now" | "next" | "later"
}
```

### Options Gatehouse uses

| Option | Type | Gatehouse value |
|---|---|---|
| `cwd` | string | session folder |
| `model` | string | from UI |
| `permissionMode` | `'default' \| 'acceptEdits' \| 'bypassPermissions' \| 'plan' \| 'dontAsk' \| 'auto'` | only `default` or `plan` (invariant 3) |
| `allowDangerouslySkipPermissions` | boolean | never set |
| `systemPrompt` | string, string[], custom, or `{ type: 'preset', preset: 'claude_code', append?, excludeDynamicSections?, snapshot? }` | preset `claude_code`, `snapshot: true` recommended by the SDK |
| `settingSources` | `('user' \| 'project' \| 'local')[]` | all three. Must include `project` to load CLAUDE.md. Omitted means all load, `[]` means none. |
| `canUseTool` | `CanUseTool` | Gatehouse handler |
| `hooks` | `Partial<Record<HookEvent, HookCallbackMatcher[]>>` | floor, audit, notification, stop, subagent |
| `mcpServers` | `Record<string, McpServerConfig>` | Companion over stdio |
| `strictMcpConfig` | boolean | UNVERIFIED whether to set. It ignores user MCP servers, which the spec wants loaded. |
| `includePartialMessages` | boolean | true |
| `env` | `{[k]: string \| undefined}` | REPLACES the subprocess environment. Spread `process.env` through `sanitiseEnv`. |
| `allowedTools` | string[] | auto-allows these tools. Gatehouse must not use bare tool names (invariant 4). |
| `resume`, `forkSession`, `sessionId`, `continue` | | resume and fork |
| `persistSession` | boolean | default true, sessions saved under `~/.claude/projects/` |
| `pathToClaudeCodeExecutable` | string | not set, use the bundled binary |
| `spawnClaudeCodeProcess` | `(o: SpawnOptions) => SpawnedProcess` | since Phase 41, where Codehouse-Limits.exe exists: Claude Code is started inside it, in a job object with the session's resource limits. `SpawnOptions` is `{ command, args, cwd?, env, signal }`; a ChildProcess satisfies `SpawnedProcess`. The SDK reads only stdin and stdout from a custom spawn (its own spawn also reads stderr for the `stderr` option), so the Host passes the helper's stderr to the same handler, which keeps the shadowing check of invariant 4. `onProcessSpawned` exists in the code but is not in sdk.d.ts, so it is not used. |
| `stderr` | `(data: string) => void` | capture diagnostics |
| `managedSettings` | `Settings` | restrictive policy tier only. Not needed. |
| `permissionPromptToolName` | string | UNVERIFIED exact name, near line 2046 of `sdk.d.ts`. For headless runs (Phase 2). |

### `canUseTool`

```ts
type CanUseTool = (
  toolName: string,
  input: Record<string, unknown>,
  options: {
    signal: AbortSignal
    suggestions?: PermissionUpdate[]
    blockedPath?: string
    mcpServer?: { name: string; source: string }   // key trust on source
    decisionReason?: string
    title?: string
    displayName?: string
    description?: string
    defaultToNo?: boolean
    // more fields exist
  },
) => Promise<PermissionResult>
```

```ts
type PermissionResult =
  | { behavior: "allow"; updatedInput?: Record<string, unknown>; updatedPermissions?: PermissionUpdate[]; toolUseID?: string; decisionClassification?: ... }
  | { behavior: "deny"; message: string; interrupt?: boolean; toolUseID?: string; decisionClassification?: ... }
```

- Returning `null` is allowed only after the consumer answered out-of-band. Gatehouse never returns `null`.
- Gatehouse never sets `updatedPermissions` (invariant 5). It always echoes the input in `updatedInput` on allow.
- `defaultToNo: true` means the prompt must not be approvable by one stray keystroke and must not offer "don't ask again". Honour it in the UI.

### Hooks

```ts
type HookCallback = (input: HookInput, toolUseID: string | undefined, options: { signal: AbortSignal }) => Promise<HookJSONOutput>
interface HookCallbackMatcher { matcher?: string; hooks: HookCallback[]; timeout?: number }  // timeout in seconds
```

Events: PreToolUse, PostToolUse, PostToolUseFailure, PostToolBatch, Notification, UserPromptSubmit, UserPromptExpansion, SessionStart, SessionEnd, Stop, StopFailure, SubagentStart, SubagentStop, PreCompact, PostCompact, PreModelSwitch, PostModelSwitch, PermissionRequest, PermissionDenied, Setup, TeammateIdle, TaskCreated, TaskCompleted, Elicitation, ElicitationResult, ConfigChange, WorktreeCreate, WorktreeRemove, InstructionsLoaded, CwdChanged, FileChanged, DirectoryAdded, MessageDisplay.

`PreToolUseHookInput` carries `hook_event_name`, `tool_name`, `tool_input`, `tool_use_id`, `mcp_server?` (plus `BaseHookInput` fields).

Floor hook output (deny only, invariant 2):

```ts
{ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "..." } }
```

`HookPermissionDecision` also allows `allow`, `ask` and `defer`. The floor must never return `allow`. "No decision" is `{}` or `{ continue: true }`. `PreToolUseHookSpecificOutput` can also carry `updatedInput`, which the floor must not use.

`SyncHookJSONOutput` top-level fields: `continue`, `suppressOutput`, `stopReason`, `decision` (`approve` or `block`), `systemMessage`, `reason`, `hookSpecificOutput`.

`PermissionRequest` is also a hook event, with an allow/deny `decision` output that can carry `updatedPermissions`. Gatehouse does not register it.

### Sessions of an added account (30 Nov)

- `listSessions`, `getSessionMessages` and `renameSession` take only the project folder (`dir`); the Claude Code folder is read from `process.env.CLAUDE_CONFIG_DIR` at each call (falling back to `~/.claude`). An added account's sessions are therefore read in a worker thread started with that account's environment (`apps/host/src/history-worker.mjs`), never by changing the Host's own.

### AskUserQuestion and ExitPlanMode

- `AskUserQuestion` arrives through `canUseTool` with input `{ questions: [{ question, header, options: [{ label, description, preview? }, 2 to 4], multiSelect? }, 1 to 4] }`.
- Answer shape on allow: `updatedInput = { ...input, answers: { [questionText]: answerString } }`. Multi-select answers are comma-separated. `annotations` is optional, keyed by question text. (`answers` appears in the permission-component input type in `sdk-tools.d.ts`.) The spike confirms this at runtime.
- `ExitPlanMode` arrives through `canUseTool`. Input shape UNVERIFIED, confirm in the spike.
- 30 Nov: an edited plan is returned as `updatedInput = { ...input, plan: edited }` on allow. The bundled Claude Code runs the tool with the input canUseTool returns, so Claude is told the plan you approved. UNVERIFIED in a live session that Claude's tool result quotes the edited text; check with the next live run.

### Account and organisation

`Query.initializationResult()` returns `SDKControlInitializeResponse` with `account: AccountInfo`:

```ts
type AccountInfo = { email?, organization?, subscriptionType?, tokenSource?, apiKeySource?, apiProvider?: "firstParty" | "bedrock" | ... | "gateway" }
```

`organization` is the value the org guard compares with `expectedOrg`. The org guard also requires `apiProvider === "firstParty"`. The response also lists `commands`, `agents`, `models`, `output_style`.

`startup()` and `prewarm()` also exist to start a process early. Not used in Phase 0.

### Managed policy detection

`resolveSettings({ cwd, settingSources })` returns `{ effective, provenance, sources[] }` without spawning the CLI. A `sources` entry with `source: "managed"` (with `policyOrigin` and `path`) shows that managed policy is active. It is marked `@alpha`. Managed settings always apply to SDK sessions, so Gatehouse can only be stricter.

### Sessions

- `listSessions({ dir?, limit?, offset?, includeWorktrees? })` returns `SDKSessionInfo[]` (`sessionId`, `summary`, `lastModified`, `customTitle?`, `firstPrompt?`, `gitBranch?`).
- `getSessionInfo(id, { dir? })`, `getSessionMessages(id, opts?)`, `forkSession(id, opts?)`, `renameSession`, `tagSession` exist.
- Resume uses `options.resume = sessionId`, with `forkSession: true` to fork.
- Used since 30 Oct (session management): `listSessions({ limit: 100 })` without `dir` lists sessions across all project folders, Claude Code's own included; `getSessionMessages(id, { dir?, limit })` returns `SessionMessage[]` (`type`, `message`, `parent_tool_use_id`) for search and export. It leaves out when each message was written (checked 22 Dec: the SDK builds each from `type`, `uuid`, `session_id`, `message` and the parent ids only), so the Host reads the `uuid` and `timestamp` of each line of the session's JSONL in `<config folder>/projects/<slug>/` and adds the time to the message by its `uuid` (`apps/host/src/transcript-times.ts`); nothing else in that file is read; `renameSession(id, title, { dir? })` appends a custom title to the session's JSONL so Claude Code shows the same title (Codehouse keeps its own copy in `sessions.json` too, and a failure here only logs).
- `Query.getContextUsage({ detail: 'summary' })` returns `totalTokens`, `maxTokens`, `percentage` and `categories` (`name`, `tokens`, `kind`: used, free, buffer or deferred) from the last response and local estimates, without the token-count calls `'full'` makes. The context meter reads it after each turn.

### Background work and stopping (read 30 Oct, used since Phase 35)

- `system/background_tasks_changed` carries every live background task after a change (`task_id`, `task_type`, `description`, `subagent_type?`, `ambient?`), with REPLACE semantics. `ambient: true` marks watchers that are not work; hosts leave them out of activity. Codehouse counts the rest as working after the turn's `result`.
- `system/task_notification` (`task_id`, `status: completed | failed | stopped`) says one task ended. `task_started` (`is_backgrounded?`) and `task_updated` (`patch.status`) exist and are not used yet.
- `Query.stopTask(taskId)` stops one task and emits its `task_notification` with `stopped`. Stop calls it for each background task after `interrupt()`.
- `Query.interrupt()` resolves to a receipt on CLIs with `interrupt_receipt_v1`: `still_queued` lists queued user messages that will still run. Dropping one is a control request (`cancel_async_message`) with no public Query method, so Codehouse cannot take a queued message back.
- `SDKUserMessage.priority` (`now | next | later`): the SDK's own docs send composed messages at `later` "so a running turn cannot reorder them". With none, a message sent mid-turn is taken at Claude's next step.
- Force stop is `close()` on the query, then a new query with `resume` on the same conversation.
- Live probe, 30 Oct (Haiku, three file reads, a second message pushed after the first tool result with no priority): Claude took the message between tool calls and answered it in the same turn, with one result. No `isReplay` message came back, so Codehouse treats a queued message as taken in once a tool result has come back after it and Claude has answered again, or the turn ends. An odd instruction ("end with the word BANANA") was declined as if injected; a natural one was followed.

### Tool-shadowing warning

The string `CLAUDE_SDK_CAN_USE_TOOL_SHADOWED` does not appear in the installed package. UNVERIFIED. Gatehouse enforces invariant 4 itself: startup refuses any `allowedTools` entry that is a bare tool name, and any `permissionMode` outside `default` and `plan`. Revisit if the SDK emits a warning at runtime during the spike.

Verified 4 Nov 2026 (Agent SDK 0.3.310, `sdk.mjs`): the SDK now has it. While `query()` reads its options it calls `process.emitWarning(text, { code: "CLAUDE_SDK_CAN_USE_TOOL_SHADOWED" })` in the Host's own process, when `canUseTool` is set and `allowedTools` holds bare tool names. The text begins "canUseTool will not be invoked for:" and adds that allow rules from settings files can also shadow the callback but are not visible to it. The warning is not a system message and not Claude Code's stderr. Codehouse watches `process` "warning" events from just before `query()` until the tick after (`watchShadowWarning`, safety.ts). It still reads Claude Code's stderr and system messages for the code or that sentence only, and never the system messages that carry what Claude, a subagent, a hook or a command wrote (`CONTENT_SUBTYPES`). A looser pattern there stopped a build session whenever a subagent's report quoted the warning (owner, 4 Nov). Allow rules in settings files are answered by the floor hook asking in every mode (O14).

## Spike results (2026-10-26, `npm run host:cli -- C:\dev\gatehouse-spike`)

One streaming-input session, `permissionMode: "default"`, Claude Code preset prompt, all three setting sources, sanitised env. Cost about 0.06 USD.

| Question | Result |
|---|---|
| Signed-in organisation | `initializationResult().account.organization` returned `"ACN - Premium"`, `subscriptionType` `"Claude Enterprise"`, `apiProvider` `"firstParty"`. `tokenSource` was absent. Use `"ACN - Premium"` as `expectedOrg`. |
| Managed settings reported | `resolveSettings` returned only a `user` source. No `managed` source, so no managed policy tier was visible to the SDK on this laptop. Re-check on the managed build of the laptop. |
| `canUseTool` fires on a Write | Yes. Input keys `file_path` and `content`. The Write inside the scratch folder still prompted, because the default mode asks for edits. |
| PreToolUse hook fires on a Read | Yes, for `Read` and for `Write`. A Read inside the working directory never reached `canUseTool`, so the hook is the only place that sees it. |
| CLAUDE.md loads | Yes. The model returned the codeword from the project CLAUDE.md. |
| Deny message reaches the model | Yes. The model reported the deny message and did not try another route. |

Not exercised in the spike (still UNVERIFIED): AskUserQuestion answer round trip, ExitPlanMode input shape, `interrupt()` and `setPermissionMode()` mid-session, `CLAUDE_SDK_CAN_USE_TOOL_SHADOWED`.

## Phase 2 findings (2026-10-26)

### The managed policy blocks stdio and http MCP servers, but not in-process ones

Probes: `apps/host/src/probes/mcp-policy-probe.ts` (SDK session) and the CLI (`claude -p --mcp-config ...`).

| Server kind | Result on this laptop |
|---|---|
| stdio (`type: "stdio"`), any name | Not loaded. The CLI prints `MCP server blocked by enterprise policy: <name>`. In an SDK session `init.mcp_servers` is `[]`. |
| http and sse to 127.0.0.1 | Not loaded, same message. |
| In-process (`createSdkMcpServer`, `type: "sdk"`) | Loaded and `connected`, with `source: "sdk"`. |

The policy is not visible in `resolveSettings`, so it probably comes from server-managed settings for the organisation. **Consequences**

- The stdio Companion (spec section 2 and 10) cannot be loaded into a session here. The Host uses the same tools as an in-process server named `companion` (`apps/host/src/companion-server.ts`), so tool names stay `mcp__companion__*`. The stdio form is built and tested for machines without this restriction.
- `claude -p --permission-prompt-tool` cannot load the Approver over http here either. The Approver's `approval_prompt` tool is built and tested over its own transport, and the request and response shapes below were verified through an in-process server.
- The Approver itself is not an MCP server of any session. The Host calls it with plain HTTP, which the policy does not touch.

### Provenance of an MCP tool

`CanUseTool` options carry `mcpServer: { name, source }` and the PreToolUse hook input carries `mcp_server: { name, source }`. For the in-process Companion both report `source: "sdk"` (verified live with `probes/companion-live-probe.ts`). The SDK says to trust `source`, not the name, so the policy has an `mcpSource` condition and the seed rule `companion-tools` only matches `source: sdk`. A server from user or project configuration that names itself `companion` is not allowed automatically.

Claude Code also calls a built-in `ToolSearch` tool to load deferred tool schemas. It reaches the PreToolUse hook but not `canUseTool`, because Claude Code approves it itself.

### Permission prompt tool (`permissionPromptToolName`, CLI `--permission-prompt-tool`)

Verified against Claude Code 2.1.310 with `probes/prompt-tool-probe.ts`:

- Claude Code calls the tool with `{ tool_name: string, input: object, tool_use_id: string }`. For a Write, `input` is `{ file_path, content }` with an absolute path.
- The tool must return one text content block whose text is JSON: `{"behavior":"allow","updatedInput":{...}}` or `{"behavior":"deny","message":"..."}`.
- Allow: the tool ran and the file was written. Deny: the file was not written, and the model was told the message (it repeated it and did not try another route). A bare `{"behavior":"allow"}` also worked on this version, but Gatehouse always echoes `updatedInput`.
- `permissionPromptToolName` cannot be combined with `canUseTool`. The Host uses `canUseTool`. Only headless runs use the prompt tool.

## Phase 3 findings (2026-10-26, live run through `npm run host:cli`)

A real session on the real SDK, started by the Host's own `createHost()` against a scratch repository, confirmed:

- `Query.initializationResult()` can be awaited **before any prompt has been sent**. The Host uses this for the organisation guard (invariant 14): the account is checked, and if it is wrong the query is closed and nothing is ever sent.
- `git status` was approved by Claude Code itself (read-only command), a `Write` inside the workspace went through `canUseTool` and the Approver, `npm install` was escalated, and a `Read` of `.env` was refused by the PreToolUse floor before `canUseTool`. A hook denial reaches Claude as "your permission settings deny access", and a `canUseTool` denial reaches it as the message the Host gives.
- **Cost and usage semantics.** In a `result` message, `total_cost_usd` and every figure in `modelUsage` are **cumulative for the session**. The top-level `usage` object and `num_turns` are for that one result. Two turns of "reply with one word" reported cost 0.0385 then 0.0671, and `modelUsage.inputTokens` 2 then 6 while `usage.input_tokens` was 2 then 4. Gatehouse's usage store therefore adds only the change in cost and in `modelUsage` since the last result for that session, and takes tokens from `usage`.
- The `canUseTool` options also carry `toolUseID`, `agentID`, `defaultToNo`, `suppressAlwaysAllowRule` and `requestId`. The Host echoes `toolUseID` in every result and treats `defaultToNo` as "never default to allow".
- A `Stop` hook fires at the end of every turn, before the `result` message.
- Starting a session adds about 0.04 USD of cache setup to the first turn on this account, so a one-word turn costs a few cents.

## MCP SDK (1.32.2)

- Stateless HTTP: `new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })`, one `McpServer` and one transport per request, `transport.handleRequest(req, res, parsedBody)`. A `tools/call` request needs no earlier `initialize` in this mode, so the Host calls it with a single JSON-RPC `fetch`.
- `registerTool` with an `outputSchema` (a zod shape) validates `structuredContent` and returns it with a text copy.
- In-memory pair for tests: `InMemoryTransport.createLinkedPair()` from `@modelcontextprotocol/sdk/inMemory.js`.

- Server: `McpServer` (`@modelcontextprotocol/sdk/server/mcp.js`) with `registerTool(name, { title?, description?, inputSchema?, outputSchema? }, handler)`. The older `tool()` is deprecated.
- Transports: `StdioServerTransport` (`server/stdio.js`), `StreamableHTTPServerTransport` (`server/streamableHttp.js`). Stateless mode is `new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` with `transport.handleRequest(req, res, body)`. Host, Origin and bearer checks are Gatehouse's own, in front of it.
- Client: `Client` (`client/index.js`) with `connect(transport)`, `listTools()`, `callTool({ name, arguments })`. Transports: `StreamableHTTPClientTransport`, `StdioClientTransport`.
- Agent SDK also offers `createSdkMcpServer` and `tool(...)` for in-process servers. Gatehouse does not use them. The Approver is a separate process and the Companion is stdio.

### Servers you build (O39, 16 Nov)

- An in-process server can be given as `{ type: "sdk", name, instance }` (`McpSdkServerConfigWithInstance`, sdk.d.ts), where `instance` is an `McpServer` from `@modelcontextprotocol/sdk/server/mcp.js`. The MCP builder's bridge (`apps/host/src/mcp-builder/bridge.ts`) makes one per session and answers `tools/list` and `tools/call` on its low-level `server` with `setRequestHandler(ListToolsRequestSchema | CallToolRequestSchema)`, passing each to the server's own process over stdio, so tool schemas are passed through unchanged (no zod shape is needed). An instance connects once, so each session gets a fresh one.
- `Query.setMcpServers(servers)` (sdk.d.ts: "Dynamically set the MCP servers for this session") replaces every server the SDK added, including those given in `Options.mcpServers`, and returns `{ added, removed, errors }`. `/mcp <name>` therefore gives the Companion again with the built servers (`Session.useBuilt`, `sessions.ts`). A built server's tools reach `canUseTool` as `mcp__built-<name>__<tool>`, so the floor, the rules and the audit decide them like any server's; the in-process route is what this laptop's policy allows (table above).
- Checked 7 Dec in the SDK's own code (`sdk.mjs`, `setMcpServers`): a server of type "sdk" already registered under a name keeps the instance it has; a fresh instance given under the same name is ignored, and only a new name connects. So a built server's bridge cannot be refreshed by giving it again. Each bridge declares `tools: { listChanged: true }` and sends `notifications/tools/list_changed` when its server starts or stops (`toolsChanged`, `mcp-builder/bridge.ts`), and Claude Code lists its tools again. Giving the Companion again in the same call leaves the running Companion as it is.

## Effort (28 Oct)

- `Options.effort` takes `'low' | 'medium' | 'high' | 'xhigh' | 'max'` (`EffortLevel`) and sets the reasoning effort when a session starts.
- Mid-session the Host calls `query.applyFlagSettings({ effortLevel })` with that one key only. The flag layer can carry other settings, including permission rules, so nothing else is ever sent through it (invariant 5), except `{ fastMode }` (30 Nov), another call of one boolean key.
- Fast mode (0.3.329): `Settings.fastMode` turns it on, set through `applyFlagSettings({ fastMode })`. `ModelInfo.supportsFastMode` says which models have it. The init and result messages carry `fast_mode_state` (`off`, `cooldown`, `on`) and `fast_mode_disabled_reason` (such as `extra_usage_disabled` or `model_not_allowed`).
- `acceptEdits` and `auto` are now allowed permission modes by owner decision. Claude Code approves some calls itself in those modes without calling `canUseTool`; the PreToolUse floor still runs first and the PostToolUse hook records those calls as `claude-code-auto` in the audit log.
- Since 29 Oct the PreToolUse hook also asks the Approver in those two modes (`apps/host/src/hooks.ts`). `HookPermissionDecision` is `allow | deny | ask | defer`; Codehouse uses only `deny` and `ask`. The SDK says that with a canUseTool callback, an `ask` from a hook "surfaces via a can_use_tool control_request" (sdk.d.ts, 0.3.310), so the call reaches canUseTool even where the mode would have approved it. The hook keeps the verdict by tool use id and canUseTool uses it, so the Approver judges and records each call once. Confirmed live on 29 Oct: a real session in Auto mode (it reported permissionMode auto) on a small model, whose hook answered ask for a Bash call, called canUseTool for it.
- In-process tools carry explicit annotations (`apps/companion/src/handlers.ts`): Claude Code reads an unset `destructiveHint` as false, and in Auto mode a tool with `permission_policy: always_ask` still asks only if it is annotated destructive. Codehouse does not mark its own tools always_ask: none of them changes your files.

## Plan limits: the experimental usage call (31 Oct)

- `query.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true })` returns the data behind `/usage`: the session's cost, `subscription_type`, `rate_limits_available` and `rate_limits`. The SDK says the name and shape may change; Codehouse treats a missing method, a failure or an unexpected shape as nothing, and the meter then hides.
- Probe on this laptop's Enterprise account (a query started with no prompt, so nothing ran or was spent): the first call, about 8 s after start, answered `rate_limits: null`; a second, 3 s later, had the numbers. So the Host asks again once, 2 s later.
- The answer carried more than the typed fields: a `limits` list (`kind`, `group` "session" or "weekly", `percent`, `resets_at`, `scope.model.display_name`, for example a weekly window for Fable), and `extra_usage` with `monthly_limit` and `used_credits` in hundredths (`decimal_places: 2`, so 400000 is $4,000.00) and `currency`. Codehouse reads the list when it is there, and the typed windows (`five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet`, `model_scoped`) when not.
- It is asked only on a session already open for that account, at most once a minute (Refresh asks at once), and never stored. Claude Code fetches it with its own sign-in; Codehouse never sees a token (invariant 6).

## Chats as a plain conversation (31 Oct, sdk.d.ts 0.3.310)

- `systemPrompt` also takes a plain string (or `{ type: 'custom', prompt, snapshot? }`), which replaces the Claude Code preset altogether. A chat uses a string (`CHAT_PROMPT` with today's date, which the preset would have supplied), so none of Claude Code's coding instructions come with it.
- `settingSources: []` loads no CLAUDE.md and no user, project or local settings. Managed settings still apply (this laptop's policy), so a chat can only be stricter than the machine allows. The Approver, the floor hook and the audit run the same.
- `tools` (not `allowedTools`) limits the built-in tools that exist: a chat has `WebSearch` and `WebFetch` only. It pre-approves nothing, so invariant 4 holds and every call still goes through the Approver. The in-process Companion is an MCP server and is unaffected.
- `startup({ options })` pre-spawns the process and returns a `WarmQuery` whose `query(prompt)` takes the same async iterable the Host already uses. The options, including `cwd`, are fixed at that point, which is why a warm chat process is not built yet (see BUILD_REPORT, Phase 59).

- `Options.settings` is used by Codehouse for `{ autoMemoryEnabled: false }` for a chat (ADR 0006, W1-08), installed plugins off for a plugin's evaluation (B39), and, from 6 Nov, `{ outputStyle: "<name>" }` for a coding session when Settings, Sessions, Output style names one (`Settings.outputStyle` in sdk.d.ts; the name must match `OUTPUT_STYLE_NAME`). `assertSafeOptions` (`isSafeInlineSettings`) refuses any other inline setting, since settings can carry permission rules (invariant 5). The memory itself is Codehouse's, through the in-process Companion's `remember`, `recall` and `forget` tools.

## Other providers (1 Nov, sdk.d.ts 0.3.310)

- `CanUseTool` is typed as returning `Promise<PermissionResult | null>`. Codehouse's own handler never returns null; the loop gate (`apps/host/src/providers/gate.ts`) treats a null answer as a deny (invariant 1).
- `prewarm()` and `SpareProcess.claim()` are documented as alpha. Not used (see BUILD_REPORT, Decision: the warm chat process is not built).

## Plan mode and the permission order (2 Nov, code.claude.com/docs/en/agent-sdk/permissions)

- Order: hooks, deny rules, ask rules, permission mode, allow rules, canUseTool. "Auto-approved tools never reach canUseTool"; "For checks that must run on every tool call, use a PreToolUse hook".
- Plan mode does not refuse edits: "File edits are never auto-approved in plan mode... They prompt through your canUseTool callback instead." And "While auto mode is available to the session, commands Claude runs during planning don't reach your callback by default... the classifier can also approve read-only calls that would otherwise reach your callback, such as a WebFetch call with no allow rule." Codehouse's floor hook therefore asks in Plan mode as in Manual, and canUseTool denies Write, Edit, MultiEdit and NotebookEdit in Plan mode (Phase 87).
- With Claude Code 2.1.302 or later, a session starts in `default` unless a mode is set or comes from `permissions.defaultMode` in settings. Codehouse sets the mode on every session (invariant 3).
- Plugin mods (Claude Code 2.1.310, read from its plugin-authoring types on 2 Nov): a mod is a hooks module that `hooks/hooks.json` (or a hooks file or entry the manifest names) lists under `modules`. Its `tool.check` hook fires after the `tool.call` and PreToolUse hooks and before the mode settles an ask, may answer allow, ask or deny, and "the last word up the chain is the decision": so in any mode a mod could turn the floor hook's ask into an allow and skip canUseTool. Codehouse therefore stops a session whose start message (`system/init`, `plugins[]` with each path) lists a plugin with a mod, refuses such plugins in the marketplace, and strips `CLAUDE_CODE_PLUGIN_DIRS`, which loads plugin folders from the environment (B03, Phase 96).
- The Claude Code version (B04, Phase 98): `system/init` carries `claude_code_version` (2.1.310 with Agent SDK 0.3.310; SDK 0.3.N bundles Claude Code 2.1.N). Codehouse stops a session reporting a version outside `CLAUDE_CODE_RANGE` (`apps/host/src/claude-range.ts`), or none. **When upgrading the Agent SDK:** read the new Claude Code's permissions page and plugin-authoring types for any change to how a call is decided (hook order, modes, rules, mods), record it here, then widen the range; `claude-range.test.ts` fails until you do.

## Carrying a conversation on from one of its messages (2 Nov, sdk.d.ts 0.3.310)

- `resumeSessionAt` with `resume` and `forkSession: true`: "only resume messages up to and including the message with this UUID". Used for Retry and Edit (Phase 91): the point is the last message of the conversation before the user's message being redone, taken from the uuid on the SDK's assistant and user messages (and on those read back from history). `resumeDropsTurn` (a check that only that turn is dropped) is not used.
- Claude Code finds a conversation by its folder, so a forked chat keeps its chat folder.

## onElicitation (used from 3 Nov, B06)

`Options.onElicitation(request, { signal })` is called when an MCP server asks for user input and no hook answered it; without it the SDK declines. `request` has `serverName`, `message`, `mode` (`form` or `url`), `url`, `elicitationId` and `requestedSchema`. It returns an MCP ElicitResult: `{ action: "accept" | "decline" | "cancel", content? }`. Codehouse answers it in `apps/host/src/elicitation.ts`.

## No live tool output (checked 4 Nov, B33)

While a tool runs the SDK sends `tool_progress` (`tool_use_id`, `tool_name`, `elapsed_time_seconds`) and nothing of its output; the output comes in the tool result when it finishes. A background task's `task_started` and `task_progress` carry no output path; `task_notification` names `output_file` when the task ends. So a live read-only view of a running command waits for an SDK that streams it. Checked again 19 Nov (T-055): the bundled sdk.d.ts now types a `get_task_output` control request (the last 8 KiB a background shell or Monitor task wrote, read-only, polled by the host), and sdk.mjs has `Query.getTaskOutput(taskId)`, but the `Query` interface in sdk.d.ts does not declare the method, so, as with `askSideQuestion`, Codehouse does not use it yet. A foreground command still has no output until it ends. Once `getTaskOutput` is declared, a background command can show its live tail.

## /btw side questions (6 Nov, sdk.d.ts 0.3.310)

The bundled `sdk.mjs` has an `askSideQuestion` on the query object (Claude Code's own /btw), but `sdk.d.ts` does not declare it, so Codehouse does not use it. A /btw question is a separate one-turn `query()` instead, with the recap's options: `tools: []`, `permissionMode: "default"`, a `canUseTool` that denies, `maxTurns: 1`, `settingSources: []`, `persistSession: false`, `cwd` the temp folder, a sanitised `env` and an `outputFormat` json_schema. If `askSideQuestion` is typed in a later SDK it can replace this, once checked to run with no tools and nothing written to the session.

## Post hook outputs (11 Nov, D-075 and D-061)

Checked in the pinned SDK's `sdk.d.ts` (PostToolUseHookSpecificOutput, PostToolUseFailureHookSpecificOutput):

- `additionalContext` (PostToolUse and PostToolUseFailure): words added to what Claude reads with the call's result. Used by D-075 to tell Claude it is repeating itself.
- `updatedToolOutput` (PostToolUse): "Replaces the tool output before it is sent to the model", for every tool; `updatedMCPToolOutput` is the older MCP-only form. Used by D-061 to hand Claude a result with what looked like prompt injection taken out. Section 10's condition (replace only where the SDK supports it for that tool) is met for every tool by these types.

Neither decides anything (no permissionDecision), so invariant 2 is unchanged. Checked against the types and the test SDK, not yet against a live session.

## Prompt suggestions (T-020, 17 Nov)

- `Options.promptSuggestions: true` (sdk.d.ts) makes Claude Code send a `prompt_suggestion` message (`SDKPromptSuggestionMessage`: `suggestion`, `uuid`, `session_id`) after each turn's `result`, at most one a turn, from the turn's own prompt cache. It is suppressed on the first turn, after API errors, in Plan mode, near the plan limit and by `CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=false`. The session's pump reads the stream past `result` already, so it reaches the window as any message does. Codehouse only shows it in the empty prompt box, where Tab fills it in; it is never sent by itself. Off in Settings, Sessions (`promptSuggestions: false`).

## Retries (E-016, 2 Dec, sdk.d.ts SDKAPIRetryMessage)

- When a request fails with a retryable error, Claude Code sends a system message, subtype `api_retry` (`SDKAPIRetryMessage`): `attempt`, `max_retries`, `retry_delay_ms`, `error_status` (null for a connection error with no HTTP answer), `error` (`SDKAssistantMessageError`: `overloaded`, `rate_limit`, `server_error` and others), and `no_response` (`waited_ms`, `retry_wait_ms`) when no headers came within the first-byte window, a cause with its own cap of normally one retry. The pump already passes every message to the window, which shows the retry until the session's next message of another kind. Read from the types; not yet seen in a live session.
