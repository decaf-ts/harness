# AGENTS.md — `src/backend/core`

Framework-free harness runtime used by the server, the CLI and the SDK. Core
must not import `for-nest`, `for-angular`, `@angular/*`, any other `src/` folder
except `src/shared`, or anything under `upstream/`; server-only adapters are
loaded lazily. No front-end file imports core. Pure contracts live in
`src/shared/` so the Angular frontend can import them without the Node runtime.

## Module map

| Path | Responsibility |
|:--|:--|
| `events/EventBus.ts` | Decaf service `harness-event-bus`. Cordis-compatible `emit`, `parallel`, `serial`, `waterfall`, `bail` dispatch; reversible `register(...)` disposers; `observable(event)` live stream; `clear()` test/shutdown unwind. |
| `registry/HarnessRegistry.ts` | Decaf service `harness-registry`. Locates capabilities `tools`, `llm`, `sessions`, `skills`, `prompts`, `agents`, `services`, `events` via explicit reversible registrations, provider stacks, or the service-key convention; owns replaceable core seams; publishes `registry/capability-registered` and seam-change notifications, and exposes a `describe()`/inspection snapshot. |
| `registry/ReplaceableService.ts` | `ReplaceableService<T>` (reversible `replace`/`restore` proxy enforcing allowed seams) plus `REPLACEABLE_SEAM_KEYS` (`tools`, `prompts`, `llm`, `sessions`, `agents`), `PROTECTED_SEAM_KEYS` (guard/approval/secrets/credentials/evaluator/loader/config/audit/policy/creator-policy and aliases), `assertReplaceableSeamKey`, and `CoreSeamCapabilityError`. Protected seams can never be replaced by a plugin (D1). |
| `externals/` | `ExternalInstallerService` (`harness-external-installer`, given to plugins as `ctx.installer`): fixed plans registered in code and started by id, never a command. Downloads are `https` only, hashed, built in a sibling folder, marked `INSTALLED.json` and renamed into `<harness home>/externals`; system packages run through `pkexec` with an argument list, one at a time. |
| `gpu/` | `GpuDriverService` (`harness-gpu-driver`, given to plugins as `ctx.gpu`, capability `services`): the one place that detects the graphics card (`nvidia-smi`, then `lspci`, with a scrubbed environment) and orders CUDA/Vulkan. A consumer (`attach`) declares its packs as download plans whose `verify` is its load check, and where its switch is kept; the service installs them through `externals/`, falls back to the next driver and then the processor, and offers the plans of a missing system library as `<consumer>.libs.<name>`. It holds no consumer name. |
| `session/models.ts` | Decorated `Session` (`harness_sessions`) and `SessionEvent` (`harness_session_events`), the open `SessionEventTypeRegistry` (`sessionEventTypes`), and the `LlmMessage` projection helpers. |
| `config.ts` | `HarnessServerEnvironment`/`env` — immutable `Environment.accumulate` config (`harness`, `persistence`, `logging`, `plugins`), `resolveToolGuardMode()`, and the path/array helpers. Consumed by `src/backend/server`, `src/backend/plugins` and `src/backend/cli`; it owns the environment shape and the harness home/persistence path rules. |
| `updates/UpdateSourceService.ts` | Decaf service `harness-update-sources`, the server side of the updates entry. A plugin registers a source (`name`, `check(id)`, `open(id, changed)` of `src/shared/updates.ts`) while it is on. It accepts the topics a page may follow, opens each item once for all pages, closes it with the last one, and publishes `[name, "update", id]` through a RAM adapter of its own (`harness-updates`) that stores nothing, once also as soon as an item is watched, which is how a page that comes back (after a drop, or seen again after a hidden SSE page let go) is told each item once. `changed(data?)` carries one piece (`{ data }` before decaf's context, in order, never stored); with none it says "read the present state". The promise of `publish(item, piece?)` ends when `adapter.refresh` did, which by WebSocket is when the pages took the update or were dropped (`UPDATES_LIMITS.stalledMs`), and at once by SSE: decaf tells nothing of the reader. |
| `session/SessionLogService.ts` | Decaf service `harness-sessions`. Append-only log with monotonic per-session `seq` that never replaces an event, also with a second process on the data root (`persistence/fsStore.ts`), fs/RAM persistence switch, `createSession`/`getSession`/`history`/`deriveMessages`, live `session/event` broadcast; exposes `sessionData` plus state/projection registration and read methods, and drives registered folds before dispatch. A delegated conversation (`DELEGATED_SESSION_ORIGINS`) created without its own workspace inherits its parent's workspace id. `runInAppendQueue(sessionId, task)` holds the session's serialized append queue for atomic read/append work (goal changes and goal round input) and publishes the events it stored after the queued work settles. `deleteSession(id)` is the one exception to the append-only log: it closes the id, removes every event in bounded groups, then the row and the cached state (`SessionDeletionService` alone calls it). `closeSession(id)` stores a one-way hash of the id (`DeletedSession`, `session/deleted-session.ts`), so a write for it is `404` after a restart too; `assertDeviceMayWrite` checks it, so an owner that stores a row for a conversation calls that first. Only `createSession` (and explicit fork/child creation) persists a row; `append` never opens a missing conversation. |
| `session/SessionDeletionService.ts` | Decaf service `harness-session-deletion`, the one decider of deleting a conversation for good: checks the workspace setting (`conversationsDeletable()`), then runs one delete at a time. It first establishes the conversations of the delete, the one asked for and its delegated descendants by the parent their rows name: each is marked (`markDeleting`: no new turn, fork, child or look-alike folder; a running fork is waited for), archived with `WorkspaceRegistry.archiveSession` and waited for, up to 10 s. `WorkspaceRegistry.recordDeletion` stores exactly these ids, all archived and none to be unarchived, and `closeSession` refuses later writes. Only then it removes, leaves first: the core owners (attachments bytes before records, spill folder, interactions, permission, deliverables, schedules, secrets, caches, query), `workspace/session-deleted` for the plugin owners, the safe session folder (no link followed and never one shared with another conversation), the events and, last, the row. `WorkspaceRegistry.forgetSession` drops the marks and the record in one write, then `session-deleted` is announced. A retry goes on from the record and the rows, never from what looks orphan. At the start `finishCutDeletions` drops the marks of a recorded conversation whose row is confirmed not found; one with a row, or that cannot be read, stays. A doubt while reading who else cites an attachment stops the delete before any attachment goes. |
| `persistence/` | `HarnessFilesystemAdapter` (dates back to `Date`, table locks) and the lock of a table across the servers of one data root (`persistenceLock.ts`, `lockOwner.ts`). `<root>/<alias>/locks/<table>.lock` appears in one step with its owner inside: token, pid, process start time, host, boot id (on Windows a hash of the machine id), pid namespace, and on Linux a hash of the machine id. Without hard links, or for a delete on a full disk, it is written in place. It is removed only when that owner is proven dead, under an exclusive `.lock.claim` and after a second look; a release removes only its own token. A lock from an earlier boot counts as dead only on the same machine, outside containers and on a known local file system (`endedBeforeReboot`); on macOS that rule does not run, so a lock left before a reboot stays until deleted by hand. Another host, machine or pid namespace (a restarted container too), an unknown identity, or an empty or unreadable file, is a doubt: the write waits 5 s and fails with `PersistenceLockTimeoutError` (503), which names the file and says when it is safe to delete it by hand. Behind other servers that keep taking the lock a write waits at most 60 s; any other failure is a `PersistenceLockError` (500) with the file and the cause. Every fs adapter of the harness is a `HarnessFilesystemAdapter`; the library one never recovers a leftover lock. |
| `session/SessionAutoArchiveService.ts` | Decaf service `harness-session-auto-archive`, the one owner of archiving what nobody used: a check one minute after the start and then each hour, one owner for each data root (`SchedulerLease` with its own prefix), the setting read at each check and before the lease is taken (off leaves no lease file); stop waits for the check that runs, including one taking the lease. Old means no newer row and no newer event (`SessionLogService.idleSessions`), asked again for the row and the events before each archive (`SessionLogService.isIdleBefore`); `WorkspaceRegistry.archiveUnusedSession` leaves pinned, running and waiting ones, one a page follows is skipped. `useKeep(keep)` gives the rule that leaves a conversation out of the old ones: `archiveOld` passes over a conversation when it answers `true` (bootstrap gives the task flow, which keeps the conversation of a task still at work). |
| `session/liveState.ts` | What a session does now (`running`, `waiting`): the `session/live` channel, published with `notifySessionLive` by whoever holds a part of it once the change can be read, and `nextLiveRevision`, the order of the readings. `WorkspaceRegistry.liveState` reads it whole. |
| `session/stateMap.ts` | `SessionStateRegistry`, the incremental State Map. One cell per registered key and data view, lazily folded then advanced one event at a time; reference-counted key registration, stop-at-prefix `apply` failures with `meta.error`, `SESSION_STATE_VERSION_CONFLICT`/`SESSION_STATE_LOG_GAP`/`SESSION_STATE_INVALID_PERSISTED_FORM`, released-key frozen reads, and `stateVersion`+`stateSchema` checkpoint row decode/restore. |
| `session/projectionRegistry.ts` | `SessionProjectionRegistry`, the publication layer over the State Map. Wraps each fold with an optional client-facing wire and publishes one frame per driven event at the log watermark; first driven event publishes, host-only units never publish, stopped units publish nothing, `summaryKeys()` selects summary units. |
| `session/sessionData.ts` | Provider-owned `SessionDataService` seam: `SessionDataSource` load/fork, cached `SessionDataView` per session (sorting, watermark, tail include, `inheritedEventCount` fork seeding), registration, drive-before-dispatch, `getState`/`getStates`/`getProjections`, and `invalidate`. |
| `llm/LlmService.ts` | LLM seam. `BaseLlmService extends ClientBasedService<LlmClient, LlmServiceConfig>` owns the provider client and streams OpenAI-compatible chat/completions chunks; message/stream vocabulary, usage, finish reasons, tool calls, logprobs, FIM, and `LlmEnvironment` config resolution live here. Live frames publish on `llm/stream`. |
| `llm/public.ts` | The `@decaf-ts/harness/llm` contract: `BaseLlmService`, `ChatCompletionsClient`, `resolveLlmConfig`, the credential-reference helpers and the errors. Plugins import it with `import type` only and receive the module as `BundleContext.llmCore`. |
| `llm/MockLlmService.ts` | Decaf service `harness-llm-mock`. Deterministic offline provider (a product feature, not a test double) backed by a scripted client; `enqueue(...)` adds offline responses. |
| `llm/LlmSelector.ts` | Decaf service `harness-llm`. Holds the registered providers (contributions and the user's rows, registered by `@decaf-ts/harness-providers`), the provider named by `HARNESS__LLM__PROVIDER`+`BASE_URL`+`MODEL`, and the built-in `mock` and `custom`; lists only the configured ones. No vendor service, address or model lives in core: `registerAdapter(id \| "*", ctor)` receives the protocol adapter of `@decaf-ts/harness-providers` (`ChatCompletionsLlmService`, for any id), without listing anything. Service order: contribution `service`, `mock`, adapter of the id, adapter `"*"`, `UnboundLlmService` (the boot succeeds, the turn fails naming the plugin). `rebind()` binds the boot provider once its adapter arrives. The environment key goes only to the environment address, never to a saved one. |
| `prompt/SystemPromptService.ts` | Decaf service `harness-prompts`. Ordered prompt sections (a section provider may return a promise, awaited before rendering) and dynamic contexts with reversible registrations, tool-schema providers plus admission/ordering, `{{variable}}` interpolation, `system-prompt/assemble` waterfall and `system-prompt/change` notifications. |
| `agent/Agent.ts` | Non-persisted agent identity, status, inbox queue, and model-selection snapshot derived from the session log. |
| `agent/AgentLoopService.ts` | Decaf service `harness-agents`. Turn/step loop: `turn/start`, `step/start`, prompt assembly, `agent/pre-step` waterfall, input/prompt commit gate, `agent/request`, one `request/header` (via `buildRequestHeaderPayload`) before each actual provider call, `llm/stream`, assistant message, `tool/call` -> ToolRegistry pipeline with the turn signal in `ConcurrencyLimits.signal`, `step/end`, `agent/turn-stopping`, `turn/end`; every durable event appends through `harness-sessions`. Turns of one session run on one FIFO queue (route messages, goals, schedules, webhooks, recovery); `onInputCommitted` reports durable input acknowledgement, `inputGuard` (and a goal-sourced input) runs with the `user/message` append inside the session append queue, so a stale continuation never enters the log. A turn without an explicit `reasoningEffort` uses the session's stored effort; hitting `maxSteps` ends with `finishReason: max-steps`, distinct from provider `max-tokens`. `isBusy(sessionId)` reports a running or queued turn. Each `llm/stream` carries `piece`, numbered from 1 in each step; `partialText(sessionId)` gives the text written so far by the running step (`{ stepId, startSeq, pieces, blocks }`, gone when the step or the turn ends, in a `finally`), and `resetPartial` empties the blocks without resetting the count. A turn's `reserves` replace the routing role chain with the primary and each reserve in order, without repeats, each tried through its own `clientFor` client (never `selectProvider`, so other conversations keep their provider); an abort or a `noFallback` error ends the chain at once. `maxTokens` reaches every request of the turn, keeping a smaller limit already on the request; `wrapClient` wraps every client the turn uses. | `PROVIDER_CALL_CHANNEL` (`agent/provider-call`) is dispatched before each provider call, reserves included, with `{ sessionId, agentId, turnId, provider, model }`; what a listener throws ends the turn through `noFallbackError`, so no reserve is tried.
| `goal/GoalRoundDriverService.ts` | Decaf service `harness-goal-round-driver`. One serialized driver per session: `goal/changed`, turn events and `session/live` wake it at idle; it reserves each round through `GoalService.nextRound`, runs it on the agent loop with a fresh authority/revision guard, and stops on complete/pause/block, round cap (`round-limit`), max tokens or failure (disarm), Stop/cancel of its own round (pause), or a running human turn (yield); a `max-steps` ending continues to the next round. A cancelled or failed turn that is not its own disarms the goal, and `workspace/session-archived` pauses an active goal and blocks archived sessions from starting rounds. Explicit `run()` shares the queue. |
| `schedule/ScheduleService.ts` | Durable host-wide schedules over the core task engine; when given the agent loop, delivery skips a busy conversation without holding the worker (leaving the row due for a later pass), refuses archived targets, re-checks the row and permission boundary through the turn's `inputGuard`, starts the scheduled turn, and acknowledges once its `user/message` is durable; a failure before storage stores the message directly after the same checks, and a stored `messageId` is never started twice. It merges only the delivery fields into the latest row, so pause/edit/delete made meanwhile wins; without an agent loop it only appends the message. |
| `agent/requestSnapshot.ts` | Pure `buildRequestHeaderPayload` builder for durable `request/header` payloads: full scrubbed tool schemas and system prompt in `header`, redacted and bounded snapshot in `request` (4096-char string cap with sha256 marker, 32768-byte cap omitting/dropping oldest message contents), never mutating the input. |
| `agentic/` | Decaf service `harness-agentic-runs` (`AgenticRunService`): multi-agent team runs with persisted hierarchies and child delegation. A request with `taskId` is a task run: no hierarchy, no children, no team caps of steps/tokens/children and no `BudgetedLlm` wrapper; the root conversation is `origin: "agentic"` with `taskId` (and `parentSessionId` when asked), the run view carries `taskId`, `turn` and `content`, and `turn.usage` adds to the run usage. `continueRun(runId, { prompt, messageId, source: { kind: "task", taskId } })` continues a finished or cut run in the same conversation (a task run may name the id of its first user message in `start.messageId`) (one at a time: `BUSY` 409; no `taskId` in its start event → `INVALID_REQUEST`; an already stored message id answers the present view), appending `agentic/run-continue`; the end of a run is the last `agentic/run-end` after the last continue (`loadRun` and the `streamFrom` replay), and `onRunEnd` is called at the end of `finish` for every run after the active run left the map. `Session.taskId` names the task whose agent works in a conversation; `cancelDelegatedTurns` passes over a running conversation with `taskId` or below one that has it. `types.ts`, `errors.ts` (`BUSY`), `events.ts` (`AGENTIC_RUN_CONTINUE_EVENT`) beside it. |
| `task/` | Decaf service `harness-tasks` (`TaskService`), `TaskRoutingService`, `TaskFlowService` (`harness-task-flow`), `statusLine.ts`, `models.ts` (`Task`, `TaskDependency`, `TaskMessage`), `types.ts`, `errors.ts` and `graph.ts`. One owner of a task: every change runs one at a time and adds 1 to `revision` (`expectedRevision` mismatch is 409), an older row reads as kind `work`, revision 0 and empty lists without being written, `transition` obeys `ALLOWED_TRANSITIONS`, `settle` obeys `PROGRAM_TRANSITIONS` (backlog→in_progress, in_review→todo, in_progress→done only for `consult`, the same status again) and can also set `workflowId`, `claim`/`release` guard one holder, `blocked` always names who unblocks it, leaving `blocked`/`in_review` clears `waiting` unless the change sets it and `done`/`cancelled` clear `holder` and `waiting`; the thread of a task is `harness_task_messages` (`say`, `closeQuestion`, `thread`); a `report` row takes up to 200000 characters and a longer one is cut in the middle with a line naming how many were left out, any other row is at most 20000; `TaskRoutingService` runs one route at a time for each task and keeps the validation of the target; with `TaskFlowService` wired it calls `flow.assign` (an agent, a workflow with its check and start, a chat with its start, or `null` for Unroute/Unassign) and `setRoute` is called only by the flow; when `wait: true` the routing waits for the started run's end after flow stored it, outside the queue of the task (agentic `waitForRun`, workflow `waitForRun`); without a flow `wait: true` keeps the old path. `TaskFlowService.assign` is the only place that changes who has a task, in the queue of the task: read the task, closed (`done`/`cancelled`) refused; every check that may refuse (the agent exists, the open needs of an agent start, the human check of a wide agent, the check a workflow target gives: the approval of its wide agents through `WorkflowService.checkApproval`), so a refusal leaves the old route, run and holder; stop what the task had (an active run cancelled, remembered as the flow's own only when `cancel` answers `cancelled: true`; a claim not yet started lost); one write (new route, `runId` and `sessionId` clear, a new holder for an agent, `in_progress`/`blocked`/`in_review` → `todo`); then the start (an agent as `start` without waiting for its run, a workflow or chat by the given start with its run or session id stored, `null` nothing). `TaskFlowService` decides what happens next: two kinds of queue, never one inside the other — one queue per task for what changes that task and one choosing queue for the whole service (`next()` reads, counts, chooses and claims and nothing else; it is never awaited by a caller, and starts each claimed task afterwards, in its own queue, in parallel). Running counts tasks `in_progress` or held (`holder` set). Start (claim from `backlog`/`todo`/`blocked`/`in_review`; a preclaimed start goes on only from `todo`/`backlog` held by its holder, no agent → "Choose an agent first", open needs → "Waits for: …", before `runs.start`/`continueRun` reads the task again and goes on only while the holder is still its own and the task is not `done`/`cancelled`, a cancelled task cancels the new run and settles only its `runId`; continue a run or start a new one; `force` checks the agent, the needs and the approval of a wide mode before cancelling the old run or clearing `runId`/`sessionId`; a failed start/continuation leaves the task out of `in_progress` and free by one private method: a person goes back to the old status with the error up, the program/agent settles to `blocked` with `waiting.on = person`; a lost claim writes nothing), the prompt with the status-line block, the end of a run (report row `report-<runId>-<turn>`, a failed report store is logged and the ending goes on; only acts on a task `in_progress` with that run, on any other the report is stored and nothing changes; frees the holder, reads `readStatusLine` on `done`, asks once for a missing line then counts a failure, `error` retried up to 3 in the same conversation, a refused continuation settles to `blocked` waiting for the person, cancelled by the flow ignored, cancelled while closing ignored, cancelled from the conversation → blocked waiting for the person), `next()` starting `todo` tasks with an agent and all needs `done`, by priority then age, at most 3 per requester and blocking a task whose need was cancelled (`on: "task"`), `move` (leaving `in_progress` by hand to `todo`/`blocked` cancels the run first; to `in_review` lets the end store only its report), `cancel` (run, then each open decomposed subtask in its own queue deepest first, then `next()`), `retry` (from `blocked`/`in_review` without holder, attempts 0, takes the human check like a start), `approve` (`in_review` → `done`, refuses with `Still open: <titles>` while a child is open before it cancels anything, cancels a run still active first, `status` row, `next()`); start failure writes a `warning`; a program start of a task without `requesterSessionId` passes an `approve` that refuses a wider mode. `statusLine.ts` reads the last line of the report that is neither empty nor made only of marks (a code fence with or without a language, `---`, `***`, `>`), taking away `*`, `_`, backticks and `>` at both ends and around `STATUS:` and the word (marks inside the reason stay), against `STATUS: DONE`, `BLOCKED - <reason>` and `QUESTION - <reason>` (a reasonless BLOCKED/QUESTION is `missing`). Slice 5 adds `TaskService.plan` (one change inside the queue: re-reads the open main task and equal open titles under the parent, writes every dependency row before any subtask row, creates each subtask whole, and deletes in inverse order what it wrote when a write fails), `TaskFlowService.plan` (lead conversation or task with a team; checks agents under the caller by call name, needs, circle and count before storing; an agent above the caller or itself is refused with "It waits for you: the result returns by itself"; a title still open is answered as it is; a lead with no open main creates it from `main`), `below(sessionId)` (the task of the conversation and the tasks below it; tasks strictly below the caller for `task_read`, `task_message` and `task_cancel`), `configure`/`settings` (the agents plugin pushes the choices, `maxChildren`, `stallMinutes` and `checkMinutes`), `skillsOf` (skills of the phases of the position, `middle` when the position answers `lead`), `teamAtWork` (first open main task, lead and agents of open tasks), `rulesFor` (a 404 answers a lost team and `lostTeam` settles the task blocked waiting for the person with "The team of this task was deleted" on next/start/end), `next()` now starts a `todo` with no needs when it has `requesterSessionId`, takes `tasksAtOnce` from the rules of the team per requester and from the team defaults per workspace for requester-less tasks, does not count the main task of a lead nor a task `in_progress` whose run is not active (`runs.get` status `running`), and settles tasks of a lost team; `start`/`retry`/`move` to `in_progress` of the main task of a lead refuse `409` "The lead works on this task: write to it in its conversation"; `teamText` builds the text (instructions with known names filled, the phases of `TEAM_ROLE_PHASES`, place, rules, fixed lines per position, protected branches when any); `teamTurn.registerTeamTurn` is the one `agent/pre-step` waterfall listener registered in the base bundle (session read once per turn, task tools added only for a team conversation with `task_plan` only when agents are under it, delegation tools removed for a team conversation, phase skills filtered by the skill catalog with one warning per team and name, `harness:team` section and `request.agentInstructions`); the `task_*` tools in `tools/builtin/task.tools.ts` (`task_plan`, `task_list`, `task_read`, `task_message`, `task_cancel`) are registered by the base bundle with getter deps, hidden by the `task_` prefix of `AGENT_DELEGATION_TOOL_PREFIXES`, ask no approval, and `task_plan`/`task_message`/`task_cancel` refuse a limited device with "A device with limited access cannot divide or change the work of a team."; `AgentProfileService.useTeamSkills` adds the phase skills to `skillsForSession` for a conversation of a team; `AgentHierarchyService.useInUse` refuses `409` while a team is at work (`remove`, a change of the main agent, `removeNode`, and a reparenting of a node whose agent is at work in `updateNode`) and `defaults()` gives the team defaults; `AgentLoopService` copies `assembly.tools` to the request when `effective.request.tools === request.tools`. Slice 5W adds the wake: a subtask takes `notice: "due"` in the same settle when it reaches `done` or `cancelled`, goes to `blocked`, or asks (a third failure only when `onFailureOf` is `requester`; a task with no `requesterSessionId`, and one cancelled with its parent or conversation, gets none); `TaskFlowService.wake(requester)` runs one pass at a time in a queue by the conversation, as the program (`runWithDeviceOrigin(false)`), triggered by `session/live` for a lead and by `onRunEnd` after `ended` for an agent on a task, and starts nothing while the requester works, or while a subtask can still move by itself (`wake.ts` `canMoveByItself`), unless a due task is blocked or asks. Its message has one line for each due task in the order they ended (`- <title> [<id>]: DONE | CANCELLED | QUESTION - reason | BLOCKED - reason | FAILED - reason`), `{n} task(s) still work.` when some can, and `Full reports: task_read.`, never a report text; its id is `task-wake-` and the SHA-1 of the ids with their revisions, source `{ kind: "task", taskId }`; an id already in the log only settles its tasks; notices settle to `sent` with `expectedRevision` (on `onInputCommitted` for the lead, by `session/event` for an agent; a 409 leaves it due and wakes again); delivery to a lead is `agents.runTurn` in the form of `runScheduledTurn` with an `inputGuard` on the revisions and `due`, falling back to a stored message and a main task blocked with "The lead could not start: <reason>" when the model cannot start; to an agent on a task it is `runs.continueRun` (BUSY leaves it due) and the task takes a new `flow-` holder in progress. With nothing due, the lead does not work, its main task is `in_progress` with subtasks and none open or due, the last `turn/end` of its log ends it: `done` stores report row `report-<turnId>` and calls `finished`, `failed` blocks it "The lead stopped: <message>", `cancelled` blocks it "Stopped from its conversation" (not while closing); a person `user/message` without `source` lets a main task blocked for the person go on (not budget, deleted team or open question). `finished(task, report, { rowId })` is the one way on after a `done` of an agent or of the lead (`in_review` waiting for the person; a subtask whose team has `approveSubtasks: "reviewer"` is approved at once by `approveNow` and `next()` runs, so the tasks that waited go on; `approveNow` is the private approval without the task queue); `ended` tells waiting thread messages first (`tellNow`, no status line read), rests a `done` run with open subtasks (holder freed), asks a missing status line once, retries a failure, and a question of a requester task waits on the requester's agent (`who`). `tell(taskId, text, messageId)` is the one way the program speaks to who works on a task (agent run by `continueRun`, lead main by a turn naming the task; the task goes to the status asked, default `in_progress`, with a new `flow-` holder); `message(taskId, { author, text })` stores the row and tells at once only when the task ran before, is open and its agent does not work (or the lead, for the open main task with no lead turn running), answering `now`, `when its turn ends` or `when it starts`; `ended` tells all waiting rows in one message with id `task-message-<last row id>` and `promptOf` adds them for a task that never ran, the run's first user message taking that same id (`messageId` of `AgenticRunRequest`), so they are not told twice; `moveRequester(from, to)` moves open or due tasks of a rewound conversation and wakes `to`; `hasOpenTask(sessionId)` is the auto-archive keep rule; `workspace/session-deleted` cancels the open tasks of a deleted conversation and below, without a notice; `start`/`retry`/`move` to `in_progress` of the lead main task tell the lead "The person asks you to go on with this task." and make no run; `cancel` of it stops the lead turn (`cancelRunningTurns`); `task_plan` of a lead takes its main task not done nor cancelled and one `in_review` or `blocked` goes back to `in_progress`; `SessionLogService.isDeleting` tells a marked deletion; `archiveAdmission` stops at a conversation with `taskId` (no running descendant, no archived-ancestor refusal); `POST /tasks/:id/message` and `task_message` go through `message`. Slice 5B adds the stop: `Task.stoppedBy?: "person" | "agent"` (in `TaskView`, cleared when a task starts again and in `TaskSettlePatch`), `TaskView.held` filled by the board and task controllers with `TaskFlowService.heldOf(taskId)` (the waiting rows of a task `stoppedBy: "person"`); the waiting kinds are `message`, `verdict`, `check` and `answer`, and `tellNow` that does not deliver for a person-stopped task leaves a `status` row with `facts: { held: <row id> }`; `stop(taskId, { by, reason })` in the queue of the task refuses `409` "Nothing of this task is running" when the run of the agent is not active, cancels it, settles `blocked` with no notice, `stoppedBy` and the waiting (`messageId` kept), writes a `status` row, and when an agent stopped it and rows wait tells them all at once; a stop from its conversation settles `blocked` waiting for the person with `stoppedBy: "person"` and no notice; `tellNow` with `stoppedBy: "person"` and an order that is not the person's delivers nothing and answers `held`; `message` of the person, `retry` and `start`/`move` to `in_progress` of the person release it in one turn (the person's text first, then what waited with `From <agent>`, `From the reviewer`, `From the checks` or `Answer to your question`, each cut to its last 10,000 characters when the whole passes 200,000; a fresh message id when no row was told, and a route to an agent from `promptOf` carries the same release text; a non-running run view from `continueRun` is not delivered); a wake for a stopped agent on a task stays `due`, and a wake has one `STOPPED BY THE PERSON` line for each task the person stopped since the last wake (`facts: { told: true }` row); `task_stop` (`taskId`, `reason` 1 to 500, `{ stopped: true }`, only agents under the caller), `task_message` answers `held` with its note, `task_list` gives `stoppedBy` and `held`, `task_cancel` says to use `task_message` and `task_stop`; `teamText` lead line about a stopped agent; `POST /tasks/:id/stop` (`personCheck`, `403` to a limited device);  Slice 8 adds `delivery.ts` (`TaskDelivery`, the seam a plugin gives with `useDelivery`; the core names no git), `Task.finished`/`TaskView.finished`/`hasSummary`, `TaskService.plan` turning a task above of kind `work` into `code` up to the main one, and in `TaskFlowService` the folder of each code task (own folder opened from the branch of the task above, or the folder of the workspace one code task at a time with `folder` waits in a queue by workspace), `commitAll` and `delivery.start`/`changes` after a run, the merge up the tree at approval (conflict back to the agent, or to the lead with a `merge` row `facts.bringIn` taken by the first code subtask created after it; `dirty`/`wrong-branch`/`busy` keeping the task in review and answering `409`), the `finished` summary stored before the merge (a failure leaves a `warning`), `close` at the end or on `cancel`, `present` before a start or continuation, `retry` of a task whose folder is gone (new folder, new conversation, the last report in the prompt), the wake and tell waiting for the folder of another task (a `warning` row with `facts` holding the `files` list widened), and the prompt line on the branch and the no-commit rule. Slice 10 adds `review.ts` (`reviewPrompt`: criteria of the task and of the team, the last 20,000 characters of the report with the cut notice, the checks, the change whole up to 64 KiB in a `diff` fence no patch can close or as the list of files with `stat` and `git diff <since> -- <file>`, then the fixed lines asking for `VERDICT: APPROVE` or `VERDICT: CHANGES - <reason>`), `readVerdict` in `statusLine.ts` (same last-line reading as `readStatusLine`), `reviewGuard.ts` (`reviewVerdict`: the reading tools and `shell` only with no `sandbox_permissions`, no shell metacharacter or line break, a bare reading program (`git diff|show|log|status|blame`, `ls`, `cat`, `rg`) and none of the writing/abbreviated arguments; `REVIEW_DENIED_TEXT`), and in `TaskFlowService`: `settleReady` reviews with the reviewer of the agent (`rules.reviewerOf`, lead place for a main task) unless there is no team or no reviewer, the change is empty (`blocked`, 'No change was made') or the last non-failed `changes` verdict has the same `delivery.snapshot` ('Nothing changed since the last review'), both with a notice to a requester; `startReview` runs `runs.start({ role: "review", rootAgentId: reviewer, workspaceId: the folder of the task, parentSessionId: requesterSessionId, label: "Review: <title>" })` (a new conversation each round; the task keeps `runId`/`sessionId`; the review run id is the task holder; `AgenticRunService` selects the `read-only` preset for a `role: "review"` run before the first turn and keeps the role in the view and start event), `waiting: { on: "reviewer", who, why: "Review, round <n>" }`; `ended` sends a `role: "review"` view to `finishReview` when its runId is the holder (`readsOnly`/`isReview` read it by the session id, persisted for a restart); the `verdict` row (author reviewer, `facts: { verdict, round, since, content?, head?, sessionId }` for approve/changes, `{ verdict: "failed", round }` for failed or stopped) ends a review: `approve` → `reviewed` (attempts 0; a subtask with requester and `approveSubtasks: "reviewer"` approved by the program, also with no reviewer; a main task approved only with `approveMain: "reviewer"` and a reviewer that approved; else waits for the person 'Ready for approval'); `changes` → `rounds + 1` and `tell` with `The reviewer asks for changes (round <n> of <max>):` (no `of` with `Infinity`) and the text together with the messages that waited, id `task-message-<verdict row id>`, counted after the tell; past the limit (0 goes to the person at once) `in_review` waiting for the person 'The review ended after <n> rounds: <reason>'; a missing verdict asks once (`continueRun` 'Your review has no verdict. Repeat only the last line.'), then `reviewFailed` (`failed` row, holder cleared, another review at once without counting a round, three failed verdict rows in a row wait for the person 'The review failed 3 times'; a `runs.start` throw is a failed review too); a review ended `cancelled` that the flow did not cancel waits for the person 'The review was stopped' with no new review; `cancel`, `move` (out of `in_review` by hand) and `assign` stop the review holder too through `stopReviewHolder` and forget its pending review; `isReview` treats a missing run as not a review and lets any other read failure throw so the guard refuses; `approveNow` (program approval of a code task with a folder of its own whose last non-failed verdict is `approve`) compares `delivery.head` and `delivery.snapshot` with `facts.head` (newest `status` row `facts: { head }` after the verdict wins) and `facts.content`: a change writes the `status` row 'The branch changed after the review' `facts: { step: "moved" }`, puts the task back `in_progress` and runs `finished` with the last report again; a second one after the last report waits for the person 'The branch changed twice after the review'; a person's approval always passes and a task with no folder of its own or of kind `work` is never asked; the bring-in of the base branch during a conflict approval writes the new `status` row `facts: { head }`; `teamTurn` gives a review the reviewer text (instructions, `review` phase, place, rules, no `task_*`/`subagent_*`/`team_*` tool) and `skillsOf` answers the skills of the reviewer phase; the base bundle's `approvalPolicy` asks `reviewVerdict` when `flow.readsOnly(sessionId)` (after `authorize`, which still applies the sandbox); board drawer shows `board-drawer-rounds` above 0 rounds. Slice 11 adds `protectedBranches.ts` (`isProtected`: comma-separated names, trimmed, `*` matches any text, the whole name compared), `TaskDelivery.pullRequest`, `TaskFlowService.requestChanges`/`review`/`evidence`, person-approval guards in `approveNow` (`The program is still checking this task`, `It waits for an answer`, `Still open: <titles>`, protected base branch or pull-request delivery waiting for the person for a main task), no-folder rules (main task worktree at its first code subtask, in-review code task holds the workspace folder, approving merges nothing), `TaskService.thread(taskId, page)` (`{ rows, more }`) with `wholeThread`, the task routes `thread?before=&limit=`, `evidence`, `request-changes`, `review`, and the board drawer (task service, actions, reason, conversation slot). | Slice 12 adds `talk.ts` (`mayTalk(rules, talk, { agentId, requesterAgentId? }, to)`: `allowed` and the `targets` the caller may ask — `person`, the requester agent, the agents strictly under it and, when `talk` is `team`, every member of the team, the caller left out), `TaskService.redirectQuestion(messageId, to)` (a `question` row not yet answered changes its `to`; unknown row 404, answered 409), `TaskAskTool` (`task_ask`: question, 1 to 6 unique options with `consequence`/`estimate` each up to 500 characters, a `recommendation` that is a label and `followAfterMinutes` 5 to 1440 with a recommendation; a limited device is refused) and `TaskAnswerTool` (`task_answer`: `taskId`, `questionId`, `option` or `text`; a limited device is refused), offered by `teamTurn` to a team conversation (`task_answer` only when agents are under it or `talk === "team"`) and `task_ask` to a task with no team; `TaskFlowService.ask` (runs in the queue of the task; from the task of the conversation, else the lead's open main task: closed task 409, no open task, a second open question, an unknown agent or a `mayTalk` refusal 400; stores a `question` row `question-<uuid>`, settles `in_review` with `waiting: { on: person | agent, who: to, why, messageId }` keeping the holder, routes the question and arms the follow timer), `answer` and `POST /tasks/:id/questions/:messageId/answer` (person only route; unknown row 404, not a question 400, answered 409, only `to` or the person answers unless the program; `option` must be a label; `program` stores the recommendation or text and `facts: { question }` — `facts.option` unless followed — with the text `Nobody answered in time: the recommendation was followed.`; closes the question and stores the `answer` row, tells the agent `Answer to your question "<text>": <value>` or wakes it with the answer under `status: in_progress`) and the `plain` order for the lead conversation (the answer alone, no wrapper), `routeQuestion` (person nothing; the lead in an orchestration through `deliverQuestionToLead` when idle; an agent on a task of the same main root that is `in_progress` with a run `in progress` gets the question told at once or waits for its turn, the message id `<row>-asked`, and is asked at the end of its turn through `answerQuestionsAtEnd`; an agent not at work, with no task, that already saw the question without answering or cannot be told redirects the question to the requester agent else the person with a `status` row), `leadQuestions`/`answerQuestionsAtEnd` (questions to an idle or busy agent are delivered or passed to the person when already asked), `redirectQuestionTo` (moves `question.to`, settles `waiting` on the new target with the same row), the follow timer (`armFollow`/`runFollow`, one `setTimeout`, unref'd, re-armed after a restart and for every open question with `followAt` and a recommendation; due ones are answered by the program), `hasOpenQuestion` (a task with an open question keeps its holder, is not finished, planned or approved, and its lead does not settle it), `ended` (an open question keeps the task and stores the report; answers that came while the agent worked are told at the end of its turn; a `STATUS: QUESTION` line with no open question creates a `question` row with no options to the requester agent else the person, settles `in_review` and routes it), `message` refusing a non-person author while a question is open (`It waits for an answer: use task_answer.`) and answering `when its turn ends`, `cancel` closing every open question with `answer: "Cancelled"` and `answeredBy: "cancelled"`, `start`, `retry`, `move` to any target other than `cancelled`, `requestChanges` and `assign` refusing `409` "It waits for an answer" while a question is open (before any holder/release/cancel/transfer), `releaseText` the one helper for a release first line plus what waited, and the answer rules of `stoppedBy: "person"` (a person's answer releases the task in one turn with the answer first and the messages that waited after it; an agent's answer is held while the task waits for the person). Slice 13 adds `TaskFlowService.recover(...args)` (called once from `listen` of the server after `listen`, only when `ScheduleService.ownsData()` owns the data root: a retry after `leaseStaleMs + 1000` when the lease looks fresh, one `log.warn` and no recovery otherwise; tasks held by this start or with an active run are left alone; each open task, oldest first, takes the first of rules 0 to 12, reading the run view and the events after the last `agentic/run-start`/`run-continue`; a cut is `interrupted` or `cancelled` with no `turn/end` nor `agentic/cancel`; the cut message id is `task-cut-<conversation>-<seq of last turn/start or 0>` and its row `status` id `cut-<...>` with `facts: { cut: true }`; two cuts in a row block for the person "Stopped twice by a restart"; `wake.ts` keeps `CUT_TEXT`, `cutMessageId`, `cutRowId`, `cutText`, `lastTurnStart`; after the tasks the cut leads, the due wakes and `next()` per requester run; `SessionAutoResumeService` skips conversations with `orchestration` or `taskId`), the activity watch (`trackRun`, `noteActivity(sessionId, tool?)`, `activityOf(taskId)`, `TaskView.lastActivityAt`/`reserve` filled by `withApprovalWaiting`; timers `setTimeout` unref of `stallMinutes` re-armed by any session event, a different `partialText` piece count or `noteActivity`; a non-empty `InteractionService.answerable(sessionId)` or an open tool (three times at most) re-arms it; a stuck run is cancelled `"no activity"`, its end goes to `failed(task, "No activity for <n> minutes")` and a review to a failed review, and one minute later the task is blocked waiting for the person "The run did not stop"; a lead turn is watched too, stuck cancels its turn and sends the cut once, twice blocks "The lead did not answer for <n> minutes"), the `verdict` cut rule in `TaskService.say`, the merge step row `facts: { step: "merge", by }`, `TaskDelivery.merged(worktree)` and `ScheduleService.ownsData`/`leaseStaleMs`. Slice 13B: `task_note` (`did`, `next?`, `changed?`, 500 characters, one each 2 minutes) and a line `NOTE:` of the stream for an `ownTools` program store a `note` row on the thread (`TaskFlowService.note`) with no wake; `teamText` gives `notes: "tool" | "line"`; the one unref timer of `checkMinutes` (one for all runs, reading memory only) computes `activityState` (`src/shared/tasks/activity.ts`: `tool`, `silent`, `active`) and calls `TaskService.announce()` only when the shown text changes, `activityOf` answers the activity, last note and model, and `TaskView` carries `activity`, `note`, `noteAt`, `model`, `agentModel`, `notesToldAt`; `TaskFlowService.modelOf` reads the last `request/header` (memory, one history read per conversation) and `BoardView.lead` carries the model of the lead and of its agent; one unref timer per lead (`leadCheckMinutes`, off by default) wakes it through `wake.ts` `leadCheckText`/`leadCheckMessageId` (`task-check-<taskId>-<newestNoteAt>`) with one message for the new notes since `Task.notesToldAt`, only when it has open descendants, is not running and has no due notice, through the same wake queue; `announce()` notifies the `onChange` listeners synchronously and does not arm the lead scan. Cost and budget helpers: `cost.ts` (`sumCost`, `taskOfRow`, `rowsOfTree`, the pure rows of a task, its subtree and its lead) and `budget.ts` (`BudgetStop`, `budgetText`, `budgetReachedText`); `TaskFlowService.useBudget(ask)` asks the server-owned check before `next()` claims a task and before `startNow` claims, `stopped(taskId, stop)` blocks a task on the budget with a `status` row (a stopped review keeps `facts: { step: "checks" }`), `ended`/`finishReview`/`recover` leave a budget-waiting task and its review alone, `retry` takes a `todo` waiting on the budget, and `wake.ts` `canMoveByItself` is false for it. Slice 15B adds `cost.ts` `projectCost`/`sumProjections` over `CostProjection` (declared in `src/shared/tasks/cost.ts`): the mean of what each agent's tasks `done` in the last 30 days cost (own rows, prices known, one currency), each open task of the branch adds the mean less what it spent (never under 0), a branch with no open task is known with `left: 0`, a branch with no mean to compare with or two currencies is not known; `moveTask.ts` (`taskBegan`, `taskMovable`, `parentRefusal` with the refusal table in order, the cycle over every edge plus `parent -> task`); `TaskService.setParent(id, parentId, { revision, requesterSessionId }, check?)` one change inside `enqueue` (re-reads every task, `409` old revision, asks `check` again and `409` with its reason); `TaskFlowService.moveUnder(taskId, parentId, { by, revision })` (requester becomes the new parent's conversation, `status` row `facts: { step: "parent" }` `Moved under "<title>"`/`Moved to the top`, a `code` task promotes a parent of kind `work` up to the main, a main `in_review`/`blocked` without open question goes `in_progress`, `next()`, wake of the old requester, `finishMainIfEnded`) and `parentsOf(taskId)` (allowed parents, `{ id: "", title: "" }` first for a card with no team that has a task above); routes `GET /tasks/:id/parents` and `POST /tasks/:id/parent` (computer only, `400` malformed body, `409` refused); `board.controller.ts` `GET /graph` always fills each node's `projection`, `revision` and `movable` (false for a limited device) and the view `projection` as `sumProjections` of the nodes with no parent; `graph-layout.ts` `computeLayers(view, sort?)` `priority` orders inside a layer only. `Task.afterMerge` (task, else the main task's, else the settings `afterMerge`) is read at the merge: `remove` closes the folder and the branch, `keep-branch` closes the folder with `TaskDelivery.close(worktree, workspaceId, { keepBranch: true })` and stores `folderKept: "branch"`, `keep` closes nothing, stores `folderKept: "folder"` and says in a `status` row where the folder is; `afterMerge` is cleared by `null` in `PATCH /tasks/:id`, refused with `409` on an ended task and `403` to a limited device; `TaskFlowService.removeFolder(taskId, order)` removes a kept folder whole (only with `folderKept: "folder"`, else `409` "There is no folder to remove"; a refusal answers `409` with its reason and keeps it; success clears `folderKept`), route `DELETE /tasks/:id/folder` (computer only).
| `task/checks/` | `models.ts` (`WorkspaceChecks` on `harness_workspace_checks`, one row for each workspace with `setup?`, `setupMinutes?`, `checks` as a list of objects, `approvedFileHash?`, `updatedAt`), `parse.ts` (`object`, `keys`, `timeout`, `validateCi`: at most 10 checks, name `/^[a-z0-9-]{1,40}$/` unique, commands 1 to 2,000 characters, minutes 1 to 60 default 10, setupMinutes 1 to 120 default 30, unknown key refused, file version 1), `setup.ts` (`LOCKFILE_INSTALLS`, `detectLockfile`, `inferredSetup`: pnpm, yarn then npm beside a real `package.json`, links ignored) and `TaskChecksService` (`harness-task-checks`): `view`, `resolve`, `save`, `approveFile`, `setup`, `run`, `useSubprocess`. `.harness/checks.json` is read only when folder and file are real (no link) and at most 64 KiB; a wrong file carries `error` and runs nothing; the file runs only while its SHA-256 is the stored `approvedFileHash` or a hash approved for the request, else the stored row answers (`source`: `file`, `stored` or `none`); each command runs as `bash -lc` through the second `SubprocessService` (`timeoutMs: 7_200_000` in the base bundle) with the package manager caches under `/tmp/harness-checks` and `isolatedEnvironment(childEnvironment(...))`; refused or absent isolation, non-zero exit and `ProcessTimeoutError` are `fail`/`timeout` with the last 20 lines cut at 500 characters and scrubbed; the setup never runs in the folder of the person (workspace root). `TaskFlowService` (dependency `checks`, `approveChecks`, `taskChecks`) runs the setup before the agent (pass row not repeated; unapproved file with setup or wrong file blocks for the person) and the checks after `finished` outside the task queue under holder `checks-<uuid>` (aborted by `cancel`), one `check` row per result, failure back to the agent or lead via `tell` up to three attempts (`attempts` reset only when all pass), an unapproved or wrong file waits for the person with a `status` row `facts: { step: "checks" }` and `retry` runs the checks again without the agent; messages wait while a program holder holds the task and ride the same text as a failed result; `promptOf` names the checks. Routes: `WorkspaceChecksController` (`GET`/`PUT /workspaces/:id/checks`, `POST /workspaces/:id/checks/approve-file`) and `GET /tasks/:id/checks`, `POST /tasks/:id/checks/approve`; limited device `403`, writes ask `personCheck`; board drawer window `board-approve-checks`. |
| `workspace/` | `WorkspaceRegistry` (`harness-workspace-registry`) owns the registered workspaces, their allowed and forbidden roots, the order, the active and default workspace, pins, unread marks, archived sessions and deleting sessions; `WorkspaceRecord` gains `taskId?` for the worktree folder of a code task: such a record is in no list, order, default or baseline (`snapshot.workspaceIds` never holds it), is found by `get`, `requireRoot` and `resolveByPath`, carries `taskId` through `updateRecord`, and neither `create` nor `delete` (and no `upsert` frame) publishes it. |
| `studio/` | `AgentProfileService` (`harness-agent-profiles`), `AgentCallService` (`harness-agent-calls`), `models.ts` (`AgentProfileVersion`), `types.ts` (re-exports `src/shared/agents`) and `errors.ts`. The one `AgentProfile` record lives in `src/shared/agents/` (door 1 fields, limits table, pure `fillAgentProfile`, `composeAgentSystemPrompt`, `agentCallName(s)`). `runtimeOf(id, revision?, placeInstructions?)` is the one answer to what an agent is when it runs: asked revision, else published version, else draft; older rows are filled on read and an empty provider/model pair follows the default of the application at that moment (`LlmSelector.resolveSelection`), reserves cheap then fallback. `runtimeForRun` gives a run a revision it keeps, also a version below zero for an agent never published. `publish` compares the two contents after the fill (409 without changes, 422 without name/persona), `restore` copies a version onto the draft, `remove` refuses 409 with the team names while `harness-agent-hierarchies` lists the agent and deletes its versions, edits of one agent are serialized, `testBench` tests the draft with the whole system text through `LlmSelector.clientFor` of its own pair (effort and output limit sent; cost under the provider and model that answered). `AgentCallService` keeps the callable roster and turns `@agent:<call name>` in a person message into one durable mark. An agent also holds `instructionsFolder` (absolute, up to 4,096, outside the forbidden places) and `instructionsFile` (up to 255, default `AGENTS.md`), saved with `400` naming the field when unsafe and `403` to a limited device in the controller; `publish` accepts an empty persona when a folder is set. `instructionsFolder.ts` (`readInstructionsFolder`, `composeInstructions`, `AgentProfileError`): reads only `SOUL.md` and the named file, each a regular file whose real path stays inside the real folder and outside `isForbiddenWorkspaceRoot`, joins them with the persona of the form in that order and cuts the end at 50,000 characters without splitting a pair of code units; `runtimeOfSession` reads at each turn (a failure keeps the text of the form, with one `log.warn` for each conversation), `runtimeForRun` reads at the start (a failure refuses it), `runtimeOf` never reads files. |
| `tools/Tool.ts` | `Tool` base class plus `ToolDefinition`, `ToolCall`, `ToolResult`, `ToolOutput`, and `ConcurrencyLimits` (including optional `signal` for turn/batch cancellation). Tools return model-facing content; the registry owns result identity, timing, and persistence. |
| `tools/pipeline.ts` | Guarded pipeline vocabulary: `tools/pre-execute` (bail) and `tools/post-execute` (serial) payloads, guard modes `auto`/`ask`/`never`, approval handler contract, and denial results. |
| `tools/ToolRegistry.ts` | Decaf service `harness-tools`. Reversible `register(tool)` disposers, `configure(...)` guard/workspace settings, `execute(sessionId, batch, limits)` that runs pre-execute, tool body, post-execute, then appends `tool/result` to the session log. `limits.signal` cancels the batch: an unstarted call returns a failed `ToolCancelledError` (499) without invoking the tool body, and `ToolExecutionContext.signal` combines the timeout, deadline and batch signals with `AbortSignal.any`. |
| `tools/SandboxPolicy.ts` | `SandboxPolicyService` and the logical sandbox policy contract: modes `read-only`, `workspace-write`, `danger-full-access`; provider registration (`SandboxProviderLike`, `LOGICAL_ONLY_SANDBOX_PROVIDER`), confinement options, verdicts, and `sandbox/policy` / `sandbox/mode` session-event types. `enforcement` (`full\|partial\|none`) is reported honestly; logical-only providers do not provide OS isolation. |
| `tools/sandboxWrite.ts` | `assertSandboxWrite`/`assertSandboxMkdir`: the one sandbox decision of every core tool that changes files (`fs_write`, `fs_edit`, `str_replace`, `apply_patch`, a `cwd` a command tool would create, `harness_plugins` install/remove/update), taken before anything is written. A path is followed link by link, also to a place that does not exist yet; a loop is refused. When a link takes the one file of `fs_write`, `fs_edit` or `str_replace` out of the workspace, `judgeLinkedWrite` gives the real place, `PermissionPresetService.authorize` asks for it and the tool writes exactly there with `ToolExecutionContext.writeGrant`. Every write goes to the path that was checked (`FileSystemService.exactly`); `apply_patch` refuses. That data, and the places of `forbiddenPlaces` (`workspace/paths.ts`), are refused without a question; after the answer `authorize` runs again, for a parent that became narrower. Every path in a question or denial goes through `shownPath`. Command tools (`shell`, `bash_persistent`, `pty`, `job_create`) are confined by `SandboxPolicyService.confine`. The data of the server (`protectedRoots`, the harness home, and `persistenceRoot`, both set by the base bundle; the folder of the session stays writable in the home; a CLI with full access is held only by `persistenceRoot`) is not writable in a confined mode, by these tools or by a sandboxed command. |
| `tools/escalation.ts` | One call in a wider sandbox mode: the `sandbox_permissions`/`justification` arguments of `shell` and `job_create`, their judgement (`judgeEscalation`) and the grant check (`grantedMode`). `PermissionPresetService.authorize` asks, `ToolRegistry` stamps `ToolExecutionContext.sandboxGrant` only after that prompt is approved. Persistent shells and terminals never widen. |
| `tools/childEnvironment.ts` | The one environment builder of every command the model, a session or a workspace can start. `childEnvironment(overrides, options)` copies every source name except the internal names of the harness (`HARNESS_*`, `*__*` configuration groups, `ENCRYPTION_KEY`) and the names matching the editable filter (a piece of the name, ignoring case; default `KEY`, `PASSWORD`, `SECRET`, `TOKEN`; an empty list hides none), then applies the caller's explicit entries (the secret answers of the session, for example); an explicit `undefined` removes that entry, so the result never carries `undefined`. An explicit `allowlist` restricts the source names to that list. `configureCommandEnvironmentFilter(filter)` replaces the filter for the next command, without a restart; the core plugin settings service (`GeneralSettings.commandEnvFilter`) calls it through `BundleContext.commandEnvironment.configureFilter`. `configureCommandEnvironmentFilterRefresh(refresh)` connects the stored-filter source and `refreshCommandEnvironmentFilter()` runs it at the start of a tool batch or job (and before a hook command), so a filter saved by another server reaches the next command through one cheap read without a repository observer; a failed refresh keeps the previous filter. `environmentWithoutInternalNames(overrides, options)` copies the whole source environment minus only the internal names of the harness (the editable filter does not apply), then applies explicit entries; terminal tabs of the user use it through `BundleContext.commandEnvironment`. `isolatedEnvironment(overrides, options)` is for a runner that spreads what it receives over `process.env` (the packaged job runner and the packaged PTY): every source name the caller did not give is named `undefined`, and a caller that gives no environment gets the filtered environment. Node's `spawn`, and so the packaged job runner, drops a name whose value is `undefined`; the packaged PTY (`PtySessionService` of `@decaf-ts/integrations`) spreads the map over its own allowlist of `process.env`, so every name must reach it through the map (`isolatedEnvironment(childEnvironment(...))`), otherwise an allowlisted source name missing from the map is added back; `node-pty` turns an `undefined` value into the text `"undefined"`, so `node-pty` PTYs use `childEnvironment()`, never `isolatedEnvironment()`. Plugins receive the builders and the filter configuration as `BundleContext.commandEnvironment` (capability `services`). |
| `tools/processTree.ts` | What a command started, as one thing to end. `commandMark()` goes into the environment of every command (`shell`, jobs, PTY, persistent shell, `SubprocessService`), so a child that detached itself or lost its parent is still found. `ProcessTree.end(graceMs)` sends SIGTERM and, after the grace, SIGKILL to every process of the command, and never signals a number that is not known to be of it any more. A command that ends by itself keeps its background children while the server lives; `endCommands()` and an `exit` handler end them with the server. An embedding host keeps its own signal handlers (`commandMark()` installs only the synchronous `exit` handler); a program that owns its process calls `endCommandsOnSignal()`, which ends the commands and re-sends the signal so it still dies of it. |
| `tools/builtin/` | `fs_read`/`fs_write` (workspace-rooted path guard), `shell` (argv allowlist, no shell expansion, per-session cwd, environment from `childEnvironment()`), `todo_write`/`todo_read`, `web_fetch` (host allowlist), and the `skill` tool wiring. `registerBuiltinTools(registry, config)` installs the non-skill set. |
| `skills/SkillRegistryService.ts` | Decaf service `harness-skills`. Reversible provider registration, merged `snapshot()`/`catalog()` with `complete` and per-skill `invocation` policy, `load(name)`/`loadUnexcluded(name)`, and `save(name, content, layer)` self-update writes over the five ranked layers (`project` 100, `project-agents` 200, `custom` 300, `user` 400, `user-agents` 500); `excludedSkills` hides a name from catalog, load and `/name`, and `configure(preferences)` pushes live skills settings to providers. |
| `skills/SkillFsProvider.ts` | Filesystem provider over the five ranked roots (`.harness/skills` workspace then `.git` project root, `.agents/skills`, custom roots, `~/.decaf-harness/skills`, `~/.agents/skills`); parses `SKILL.md` frontmatter including `disable-model-invocation` and `user-invocable`, skips files over 256 KiB, escaping symlinks and non-kebab names with one warning, reports `complete: false` for unreadable roots, writes to any writable layer, and watches roots with `fs.watch` to invalidate the catalog. A not-yet-existing root is covered by a watcher on its nearest existing ancestor, promoted to a recursive root watcher once the root appears; `configure(preferences)` applies custom roots and watching live; `observeMutation(path)` lets the tool pipeline invalidate the catalog after a tool-actor `fs_write`/`fs_edit`. |
| `skills/SkillCatalogPublisher.ts` | Decaf service `harness-skill-catalog`. On `agent/pre-step` appends one initial `skills/catalog-update` (user-role message carrying the model-invocable catalog, capped descriptions and the incomplete-discovery warning) before the first request of a session when a model-invocable skill exists or discovery is incomplete; seeds one SHA-256 catalog digest per active agent session (`agent/created`) and, on `skills/change`, appends a durable replacement `skills/catalog-update` (`complete`, `initial`) to every session whose digest changed; no-op invalidations are suppressed by the digest. |
| `skills/SkillInvocationService.ts` | Decaf service `harness-skill-invocation`. Listens on `user/message`; a leading `/name` naming a user-invocable, non-excluded skill (and not a host command) appends one durable `developer/message` with a `user`-role `<skill_content>` block and `source: { kind: "skill", name }`. |
| `context.ts` | Shared `HarnessContext` alias and the synchronous `withHarnessContext(...)` helper used by service methods that must log without awaiting `logCtx`. |
| `../../shared/` | Pure contracts consumed by core: `HarnessError` (500), `SessionNotFoundError` (404), `ToolExecutionError`, `LlmServiceError` (503), `PluginLoadError`, `asHarnessError`, the `Session`/`SessionEvent` models and event-type registry, and the token/statistics projections. Shared imports no `node:*`, Nest or Angular. |
All capability services follow the same `@service`, `logCtx`, and `BaseError`
conventions.

- Task delivery (slice 1 of spec `pull-request-follow`, door 2): `src/backend/core/task/delivery.ts` declares `TaskPullRequest`, `PullRequestCheck`, `PullRequestComment`, `PullRequestReview`, `PullRequestState` and `PullRequestProblem`, and `TaskDelivery` gains `pullRequestState?`, `pullRequestLog?`, `updatePullRequest?` and `bring?`; `close` takes `options?: { keepBranch?: true; pushed?: string }`. The core names no program: the git plugin answers them (`GitPullRequestService.state`/`jobLog`/`update` and `GitTaskDeliveryService.bring`).

## Service keys

| Capability | Service key |
|:--|:--|
| Event bus | `harness-event-bus` |
| Capability locator | `harness-registry` |
| Session log | `harness-sessions` |
| Tools | `harness-tools` |
| LLM | `harness-llm` |
| Skills | `harness-skills` |
| Skill catalog publisher | `harness-skill-catalog` |
| Prompts | `harness-prompts` |
| Agents | `harness-agents` |

Services are decorated with core `@service("<key>")`; dependencies are injected
with `@service("<key>")` properties. `@injectable`/`@inject` are for non-service
values only.

## Replaceable seams and scopes

- A plugin may replace only the allowed core seams (`tools`, `prompts`, `llm`,
  `sessions`, `agents`) through `BundleContext.services.replace(...)`; the
  replacement is reversible and restores the prior implementation on dispose.
  `ReplaceableService` proxies the live instance so injected consumers see the
  replacement without re-wiring.
- Protected keys (`guard`, `approval`/`approval-broker`, `secrets`,
  `credentials`, `evaluator`, `loader`, `config`, `audit`, `policy`,
  `creator-policy`, and aliases) always raise `CoreSeamCapabilityError`; they
  are never editable by a plugin (D1).
- Per-plugin logical scopes (`ServiceScope.extend` / `isolate`) restrict which
  service keys are visible or overridable inside a plugin; isolation is logical
  within the process, not OS-level isolation.
- Sandbox modes gate tool execution through `SandboxPolicyService`; a
  `partial` or `none` enforcement provider is surfaced as such rather than
  claimed as full isolation.

## EventBus invariants

- One mode per event channel: registering a second mode throws `HarnessError`.
- Handlers are snapshotted per dispatch; registering/disposing during a dispatch
  never mutates the running chain.
- `serial` rewrites in order and keeps the previous payload when a handler
  returns `undefined`; `waterfall` continues through `next(value?)` and supports
  short-circuit; `bail` returns the first defined value that is not the payload
  reference.
- Disposers are idempotent and remove only their own handler; the channel is
  discarded when the last handler leaves, allowing a new mode later.
- Handler failures are logged via `logCtx` and re-thrown: decaf `BaseError`s
  unchanged, everything else wrapped in `HarnessError`.

## Session log invariants

- Events are never updated or deleted; `id` is `${sessionId}:${seq}`. The one
  exception is a conversation deleted for good through
  `SessionDeletionService` -> `SessionLogService.deleteSession(id)`, which
  removes the whole conversation and closes the id against late appends,
  creates and `runInAppendQueue`, also after a restart (all raise
  `SessionNotFoundError`).
- `seq` starts at 0 and is monotonic per session; appends are serialized
  in-process per session.
- Signed reasoning (`providerReplay` of an assistant message) is stored and reaches only
  `deriveMessages` and forks. `history`, the value `append` returns, `session/event`, the folds, the
  live frames and the stored request header all go through `withoutProviderReplay`
  (`src/shared/session/models.ts`). A new way out of the harness must use one of them. The service
  keeps the `provider_replay` frame only from a client that declares `emitsReplay`.
- `append` and `runInAppendQueue` never open a missing conversation: an
  unknown id raises `SessionNotFoundError` (404), as do `getSession`, `history`
  and `deriveMessages`. Only `createSession` creates the row (fork and explicit
  child creators persist their own rows). From the first step of a deletion a
  turn or a fork of the conversation, a child it would delegate to and an id with the same
  folder name are refused with `409`.
- `deriveMessages` mirrors the upstream projection: `user/message` carries the
  message directly; `system`/`developer`/`assistant` read `payload.message` and
  skip empty content; `tool/result` reads `payload.message`; other types are
  trace-only unless registered as message-producing — the built-in registry
  marks `skills/catalog-update` as a user-role message, and plugins register
  their own types via `sessionEventTypes.register(...)`.
- fs is the default adapter (`./harness/.harness/data`); `initialize({ adapter:
  "ram", alias })` gives tests isolated in-memory persistence.
- State registration/fold contract: a registered fold is a pure `init` plus a
  pure `apply` that returns the same reference when nothing changes. The State
  Map holds one cell per key and data view, builds it lazily from the log, then
  advances it one event at a time; registration is reference-counted, and keys
  sharing a key share the first definition. `stateVersion` and `stateSchema`
  describe the optional checkpoint row and must be declared together.
- Stop-at-prefix: an `apply` that throws stops only that key at the accepted
  prefix and reports `meta.error` (with the thrown value as `error`); the other
  keys keep folding. A missing intermediate seq raises
  `SESSION_STATE_LOG_GAP` instead of skipping the hole. A released key keeps its
  last cell readable with `meta.registered: false` until it registers again and
  refolds from `init`.
- Publication watermark: projections publish only for the event at the view's
  tail (`event.seq === view.seq - 1`), so one frame is emitted per driven event
  and a batch publishes once at its last member with the batch's final values;
  the frame `seq` is that log watermark. A client-visible unit publishes on its
  first driven event, host-only units (no wire) never publish, and stopped units
  publish nothing.
- Append drives before dispatch: `append` persists the event, then drives every
  registered state/projection through `sessionData` when any registration
  exists, and only then dispatches `session/event`. A drive failure is logged and
  does not prevent the broadcast or lose the durable event.

## Credential invariants

- A rotated key keeps its secret name. `HarnessSecretStore.store` and `delete` count each write
  (`credentials/secretWrites.ts`), and the resolvers of `ScopedCredentialResolver.ts` drop their
  cache after one. A new way to write a secret must count it.
- A request of a saved provider whose host moved, or whose key reference is being replaced, since
  its service was made is refused (`LlmServiceConfig.addressCurrent`).

## Secret answer invariants

- The answer of a question with `secret: true` goes from `submit` to `SessionSecretService`
  (`harness-session-secrets`, `interaction/SessionSecretService.ts`), in memory only, before anything is
  persisted. The row, the events, the tool result and its `meta` hold `{ selected: [], secret: true,
  variable }`. `ask_user` (with the hidden alias `ask_user_question`) uses this one store. A new way to answer a question
  must call `capture` first.
- The value leaves only as the environment variable `HARNESS_SECRET_<n>` of a command the agent starts in
  the same session (`shell`, `job_create`, `bash_persistent`, `pty`, `terminal_create`), passed as an
  explicit entry of `childEnvironment()`. Never in an
  argument, a prompt or a log. Not a child session, a user terminal, a plugin process, a hook or an MCP
  server. A new command tool of the agent adds `environment(sessionId)` and scrubs each output stream with
  `scrubber(sessionId)`.
- Output is scrubbed at the process (`secretScrubber.ts`, also across chunks) and again in
  `ToolRegistry`, before `tools/post-execute`, with the secrets of the whole family of the session (the
  sessions with the same first `parentSessionId`). It hides the value and its common encodings. It protects
  against accidents, not against a command that transforms the value.
- A tool that changes a file from text of the model calls `assertUnmasked` before it writes, or `***` would
  replace the secret the file holds.
- The variable is dropped when the session is archived and when the server stops; at most 20 per session, the
  oldest first. The value stays hidden for the family until the server stops, at most 100 per family. A
  number is never reused in a session. A value of fewer than 4 characters is not kept, and a secret question
  has no options.

## Interaction invariants

- A pending row records the server that waits for it (`waiter`), with the owner
  identity of the persistence locks (`persistence/lockOwner.ts`) and the token of
  this run of the service. Never judge it another way.
- `listPending` gives only the rows this server waits for, so an answer always
  wakes somebody and a row that cannot be answered never hides one that can. It
  first reads from disk what other servers stored (names, then only the rows not
  yet known as settled) and settles the rows that are over: waiter proven dead
  (`stopped`), or limit passed (`timed_out`). A row alive in another server is
  left to it, also past its limit. A row nobody can judge (no waiter record,
  another host, boot or pid namespace) stays stored and unlisted until its limit.
- A new row is listed, and its session waits, from the moment its pending event is in the log
  (`openCreated`): the log publishes the event right after storing it, so the row can be answered
  before a page reads the list, whatever the listeners of the event take. While the event cannot be
  stored, it is tried again for 5 s. A log that cannot be read is read again, never appended to: the
  event is never stored twice. The end of the 5 s (`cancelled`, and the agent is told that nobody
  answered), a cancel or a stop ends the opening at once, also with an append running; an event that is
  or may be in the log is then closed there with `interaction/cancelled`, which nobody waits for.
- `submit` and `cancel` of a row without a waiter here fail with `409` before any
  secret is captured. The first one to claim a row ends it; when the waiter left
  during `capture`, the answer is refused and `release` drops its variables.
- `stop` ends every open row as `stopped` and refuses new ones. `HarnessServer.close()`
  calls it first, so no plugin waits for a person while it unloads.
- `askQuestions` needs a surface that can answer (`attachSurface`), or it fails at
  once with `QuestionUnavailableError`: `ask_user` returns `NO_PROVIDER` and tells
  the agent to go on and say what it assumed; `exit_plan_mode` returns
  `PLAN_REVIEW_UNAVAILABLE` and plan mode stays on. The bootstrap attaches it: a web
  profile from the start, any other from `listen()`, never with `listens: false`
  (CLI commands, SDK, ACP). An open page is not needed.
- Questions and plan reviews have no default wait limit (`questionTimeoutMs` is
  `0`); an approval waits 5 minutes (`approvalTimeoutMs`). An explicit `timeoutMs`
  closes the wait. Cancellation carries a structured end reason (`cancelled`,
  `timed_out`, `stopped`, `aborted`), never a message search: `ask_user` reports
  `ASK_CANCELLED`/`ASK_TIMED_OUT`/`ASK_STOPPED` and `exit_plan_mode` reports
  `PLAN_REVIEW_INTERRUPTED` with its own timeout or stopped text.
- A live sub-agent (`origin` `subagent`, `agentic` or `workflow`) cannot ask the
  user: the question tool returns `DELEGATED_CALLER` telling it to include the
  question in its result to the parent. Child approvals are unchanged.

## Stop invariants

- `AgentLoopService.runTurn` registers every turn with the session log (`beginTurn`), whoever starts it, with
  the id of its input. A caller never registers its own turn. So a stop, a rewind and an archive with
  `stopActivity` reach a goal, a schedule, a webhook, a recovery and a sub-agent too.
- `SessionsApiService.cancelTurn` stops the turn it names, or every running one. It then stops the running
  sub-agents of the session (`cancelDelegatedTurns`: origins `DELEGATED_SESSION_ORIGINS`, at any depth) and pauses
  its goal. A stop of a sub-agent stops only it and what it started. Background jobs go on.
- The answer of `cancelTurn` says that the stop was given, not that the turn ended: its `turn/end` says that.
- What waits for a person inside a turn gets the signal of the turn and ends with it. A new approval handler
  listens to `ToolApprovalRequest.signal`; a call whose turn was stopped never runs, also when it was just approved.
- A stopped tool answers only when all it started is gone. A new kind of command puts `commandMark()` in its environment.
- When the server closes, `AgentLoopService.closeTurns` runs before anything else stops: it aborts every turn with
  `SERVER_CLOSING`, lets none begin and waits for what they still store. Their `turn/end` is not written, so the log
  looks as after a crash and auto-resume goes on. Nothing pauses a goal for it, and a schedule is delivered after the restart.
- A message whose turn never began is stored with `stopped: true`; an answer with only reasoning stays in the log and
  is left out of the request (`buildOpenAiRequestBody`, and `buildPrompt` of the providers plugin).

## Tool pipeline invariants

- A call that arrives under a hidden tool alias is rewritten to the canonical
  tool name before `tools/pre-execute`, so every guard, hook and observer sees
  the canonical name; the definition carries `aliases` so hook matchers written
  for the old name keep matching. `toolNames` in prompt assembly resolves
  aliases through the provider alias map, and the workflow read-only deny list
  resolves configured aliases through the registry. `tools/pre-execute` is a
  `bail` channel; the guard listener is the first
  registration and decides only tools whose definition sets
  `requiresApproval`. `auto` allows, `never` denies (`APPROVAL_REJECTED`), `ask`
  delegates to the configured approval handler and fails closed
  (`APPROVAL_UNAVAILABLE`) when none exists. A tool may instead implement
  `requiresApprovalFor(args)` to gate per call (for example `harness_plugins`:
  `list` free, mutations approved).
- Before the guard mode, `ToolRegistry`'s `approvalPolicy` (installed by the
  base bundle) asks `PermissionPresetService.authorize`: `allow` skips the
  prompt under `ask` without deciding for later listeners, `ask` forces one (the
  model widening its own preset, one call in a wider mode, one write a link
  takes out of the workspace), a throw denies. `bash_persistent` and `pty`
  shells end when the sandbox mode of their session changed.
- The guard mode defaults to `ask` in both the core tool environment and the
  server environment, so `shell` and `fs_write` fail closed until an approval
  handler exists; `HARNESS__GUARD__MODE=auto` (core) or `HARNESS__GUARD=auto`
  (server) is the explicit opt-in. A value outside `auto`/`ask`/`never` raises
  `ConfigurationError` at configuration time instead of falling back.
- A denial skips the tool body but still traverses `tools/post-execute` and is
  appended as a failed `tool/result`.
- `tools/post-execute` is a `serial` channel and may replace the result object;
  the persisted payload is `{ call, result, message }`, where `message` makes the
  result visible to `deriveMessages` as a `tool` message.
- `execute(...)` keeps results in batch order. Calls run one at a time by
  default; only consecutive calls of one tool that declares `runsAlongside`
  (`subagent_spawn`) run together, up to the small limit of four, and any other
  call waits for what came before it. `maxConcurrent` above one caps that
  alongside group; normal calls stay one at a time.
- Built-in guards are defensive, not a sandbox: `fs_*` rejects paths escaping the
  workspace root and shell rejects non-allowlisted executables, absolute-path
  arguments outside the root, and parent-directory escapes.
- Every command the model, a session or a workspace can start (`shell`,
  `bash_persistent`, `pty`, `job_create`, `POST /jobs`, a job started without an
  environment, and any command a plugin starts through `ctx.commandEnvironment`)
  builds its environment with `childEnvironment()`: every server variable except
  the internal names (`HARNESS_*`, `*__*` configuration groups,
  `ENCRYPTION_KEY`) and the names matching the editable filter
  (`DEFAULT_COMMAND_ENV_FILTER`, `KEY`, `PASSWORD`, `SECRET`, `TOKEN` by
  default, edited in Settings > General as `GeneralSettings.commandEnvFilter`;
  an empty list hides none), then the explicit entries of the caller (the
  secret answers of the session survive the filter). The filter holds in every
  preset because every mode starts commands through this one builder.
  `ShellToolConfig.envAllowlist` still restricts `shell` to an explicit list.
  The packaged job runner and the packaged PTY (`bash_persistent`, `pty`) spread
  what they receive over `process.env`, so they get
  `isolatedEnvironment(childEnvironment(...))`, built after the awaits of
  `HarnessJobService.createCommandJob` right before the start: every server name
  the caller did not give is `undefined` (which `spawn` drops, even a name set
  on the server meanwhile), and a caller with no environment gets the filtered
  environment. Names are compared case-insensitively only on Windows for
  overrides and an explicit allowlist; the filter ignores case everywhere, so
  another-case name of a secret stays withheld on POSIX. Terminal tabs of the
  right panel, the user's and the agent's (`terminal_create`), receive every
  server variable minus the internal names, as the reference does, and keep
  `-l`; `node-pty` PTYs use `childEnvironment()` with the empty filter. Configured
  secrets never reach command output, the session log, or SSE frames by
  accident; explicit session secret answers are scrubbed from output.

## Skills invariants

- Providers are reversible registrations; removing the last provider empties the
  catalog and closes its watcher.
- One skill name resolves once: project (100) beats project-agents (200), custom
  (300), user (400) and user-agents (500); bundled providers keep their own
  rank and equal ranks keep the first registered provider. A skill carries an
  `invocation` policy (`modelInvocable`, `userInvocable`, omitted keys default
  to `true`); `excludedSkills` treats a name as unknown in the catalog, the
  `skill` tool, `/name` and the source endpoint. `save(...)` writes to the
  requested layer and invalidates the cache, but a higher-priority skill of the
  same name still wins the catalog.
- Catalog invalidation is mutation-triggered, not only `save()`-driven:
  `SkillFsProvider` watches each root and covers a not-yet-existing root with a
  watcher on its nearest existing ancestor (promoted to a root watcher once the
  root appears), and the base bundle feeds `tools/post-execute` results for
  `fs_write`/`fs_edit` into `observeMutation(path)`, so a first-time `SKILL.md`
  created by a tool refreshes the catalog without a restart.
- `SkillCatalogPublisher` (`harness-skill-catalog`) republishes catalog changes
  into active conversations: it appends one initial `skills/catalog-update`
  before the first request of a session (when a model-invocable skill exists
  or discovery is incomplete), seeds one SHA-256 digest per active agent
  session on `agent/created`, and on `skills/change` appends one durable
  `skills/catalog-update` event per session whose digest changed. The event's
  user-role message is a `<system-reminder>` carrying the complete catalog with
  `complete` and `initial` in the payload; identical catalogs (same
  name/description/source/invocation set) are not republished.
- `SkillInvocationService` (`harness-skill-invocation`) turns a leading `/name`
  user message into durable skill instructions: a user-invocable, non-excluded
  skill with no host-command match appends one `developer/message` carrying a
  `user`-role `<skill_content>` block with `source: { kind: "skill", name }`;
  the chat does not render it as a bubble.
- `BundledSkillProvider` is owned by `@decaf-ts/harness-plugin-sdk` (it serves
  read-only bundled skills at rank 50, custom layer, no `save`, no watcher);
  core's `SkillRegistryService` accepts it through the provider contract.
- `SkillFsProvider` roots are `<workspace>/.harness/skills` then
  `<projectRoot>/.harness/skills` (project), `<projectRoot>/.agents/skills`
  (project-agents), configured custom roots, `~/.decaf-harness/skills` (user)
  and `~/.agents/skills` (user-agents). `SKILL.md` frontmatter supplies `name`,
  `description`, `disable-model-invocation` and `user-invocable`; the
  directory name is the fallback name and the first body paragraph the
  fallback description.
- `skill` with no name returns `<available_skills>` and slash-command data for
  model-invocable skills only; with a name it returns `<skill_content>` and
  rejects a skill whose `modelInvocable` is false. `/name` resolution is
  `parseSkillInvocation(...)`.

## Agent runtime invariants

- `Session.agentProfileId` and `Session.agentRevision` are written by
  `createSession` (and carried by a fork) and never changed; `POST /sessions`
  reads neither, nor the parent or the origin. A conversation with an agent asks
  `AgentProfileService.runtimeOfSession` at the start of every turn for
  its text, model, reserves, effort, output limit, tools, skills, approval
  mode and memory switch; an agent that is gone refuses the turn with its
  reason.
- Agent tools are worked out once per turn: `toolsMode` `all`/`except`/`only`
  over registered canonical names, without delegation tools except the run's
  own, plus the `skill` tool when skills were chosen. The same list filters the
  prompt and travels as `ConcurrencyLimits.toolNames`; `ToolRegistry.runOne`
  refuses a call outside it after alias resolution and before the guards with
  a failed `tool/result`. A listener of `tools/not-offered` may only change the
  reason the model reads, as the read-only mode of the workflow plugin does.
- Every way to a skill asks `chosenSkills` (`skills/chosenSkills.ts`, over
  `AgentProfileService.skillsForSession`): the catalogue, the `skill` tool and a
  message that starts with `/name`; the memory plugin asks the same service
  before it shows a stored skill. A chosen skill that is missing is left out,
  another is refused, and an agent that cannot be read has none.
- The approval mode is stored once by `PermissionPresetService.startAgent`, before
  the first turn of the conversation born for the agent (the call also stores it as
  the child is created). A mode stored at birth is narrowed to the effective mode
  of its parent and to the ceiling of a device that opened it, instead of being
  refused. A fork or a rewind starts from the effective mode of its source;
  `PermissionPresetService.effective` keeps a child never wider than its parent.
  `PermissionPresetService` also answers a preset with no conversation: device
  ceiling and wider-than-default. A call that fails while establishing the child
  removes the child conversation. A person changes a mode only through
  `selectForPerson`, with the device ceiling and the human check. A person who
  starts an agent wider than the default (team run, workflow, task) takes the
  same check through `approveAgentStart`, before anything is created, when an
  operator credential or the PIN is configured; what the server starts by itself
  asks nobody.
- A turn carries the text of the agent apart from the harness prompt as
  `LlmRequest.agentInstructions` and the project-instructions switch as
  `LlmRequest.projectInstructions`; a provider with its own prompt (a CLI)
  appends the agent text and leaves project instruction files out when the switch
  is false.
- A provider whose descriptor carries `ownTools: true` (a CLI program of this
  computer) runs its own tools: the turn is refused when the agent narrowed its
  tools or skills, and such a reserve is skipped and recorded.
- `agent/pre-step` carries `useMemory`; when false the memory plugin adds no
  section and offers no memory tool.
- A run keeps one version of each agent to its end. Team runs, task routes and
  called agents start with `runtimeForRun`, whose revision their conversations
  store; the content of an agent never published is kept as a version numbered
  below zero, which is not listed, read or restored. A workflow run stores what
  its agents were (`WorkflowRun.agents`) while it waits; an agent that is gone
  fails the run with its reason. A conversation with no revision is of the draft.
- Provider and model of an agent go in pairs: a turn that names a model alone
  keeps the pair of the agent. The text a failed model wrote never stays beside
  the answer of its reserve: `request/header` starts the text again, and
  `workflow/chunk` says `restart`. The output limit follows the
  agent, the settings value and the server ceiling read by
  `agentOutputLimit`/`agentOutputTokensCeiling`.
- `AgentCallService` (`harness-agent-calls`) keeps the callable roster from the
  shared call-name helpers and renews it from `AgentProfileService.onChange`. A
  person message naming `@agent:<call name>` gets one `developer/message` with
  `source: { kind: "agent", name, agentProfileId }` pointing at
  `subagent_spawn` with that `agent`; delegated conversations are ignored and
  a repeated turn input adds no second mark.
- `subagent_spawn` derives its optional `agent` argument from the in-memory
  roster at each `definition()`: at most 50 described agents, call-name order,
  one line per agent and no template braces. With `agent`, `model`,
  `systemPrompt` and `maxDepth` are refused, an explicit `maxSteps` is the
  per-turn limit of a normal conversation, and an unknown agent refusal names the
  agents that exist. A called agent cannot call another, and `subagent_fork`
  takes no agent.
- `SubagentStartRequest.agentProfileId` resolves `runtimeForRun` once, marks the
  child session with the profile id and revision, titles it with the agent
  name and then lets the loop supply text, model, reserves, effort, limits,
  tools, skills, mode, memory and instructions; continuation
  keeps the stored agent and revision. A conversation with an agent runs until
  it ends unless a turn names `maxSteps`; the normal conversation limit does not
  cap it.

## Model decorator rules

- Primary keys: `@pk()` alone — no `@id()`, no `@column()` on the key.
- `@column()` only with stacked validation/persistence semantics; otherwise
  `@prop()` from `@decaf-ts/decoration`.
- UI metadata (`@uimodel`, `@uielement`) is allowed alongside either.
- The fs-adapter round-trip is the arbiter for a field that fails to persist.

## Tests

`tests/unit/core/**` and `tests/integration/**`, `.test.ts` suffixes, real RAM
and fs adapters rather than internal mocks. Reporting uses
`@decaf-ts/utils/tests` (`itReportsOnFailure`/`ReportExpect`). Tool and skill
suites use real fixture workspaces, real subprocesses, and real `fs.watch`; no
`vi.mock` of internal units.
