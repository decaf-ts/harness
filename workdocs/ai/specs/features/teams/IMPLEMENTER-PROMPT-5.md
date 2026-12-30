# Implementer, slice 5: the lead divides the work, rests, and is woken once

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 3 and 4 are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A conversation may belong to the lead of a team. The lead has tools to divide a request into tasks for the agents under it; the program starts them; the lead spends nothing while they work, and is woken once, with one line for each, when all of them ended.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 32 to 40, doors 7 and 9.
2. `src/backend/core/task/TaskFlowService.ts` and `src/backend/core/agentic/AgenticRunService.ts` (`continueRun`).
3. `src/backend/core/hierarchy/AgentHierarchyService.ts`, `rulesOf`.
4. How a listener changes the prompt and the tools of a turn: `plugins/memory/src/backend/bundle.ts`, lines 270 to 310, and `src/backend/core/context/wiring.ts`, lines 270 to 305 (`agent/pre-step`, mode `waterfall`). The second is the form to copy (part 3). What the loop does with the answer: `src/backend/core/agent/AgentLoopService.ts`, lines 1205 to 1250.
5. How a message with a fixed id is delivered once: `src/backend/core/schedule/ScheduleService.ts`, `completeDelivery` (from 735) and `runScheduledTurn` (829). When a turn is really over: `src/backend/core/goal/GoalRoundDriverService.ts`, lines 125 to 165.
6. How a tool is written: `src/backend/core/tools/builtin/team.tasks.tool.ts`; how a group is registered: `team.tools.ts`.
7. `src/backend/server/services/SessionsApiService.ts`, `create` (391).

## Part 1: the mark of an orchestration (door 7)

`src/shared/session/models.ts`:

```ts
/** What makes a conversation the one of the lead of a team. */
export interface SessionOrchestration {
  /** Team (`AgentHierarchy`) whose root is the agent of the conversation. */
  teamId: string;
  /** Whether each code task gets its own folder. */
  worktrees: boolean;
}
```
and on `Session`: `@prop() orchestration?: SessionOrchestration;`. `CreateSessionInput` and `persistSession` carry it; a fork does not copy it, a **rewind does** (it is the same conversation going on): `copyFork` (`SessionLogService.ts`, line 1306) copies it only when `input.origin` is `rewind`.

`SessionsApiService.createOrchestration(input: { sessionId?: string; workspaceId: string; teamId: string; worktrees?: boolean; title?: string }, approve, ...args): Promise<Session>`: read the team with `rulesOf` (unknown → `404`); the workspace with `resolveContext`; the agent with `AgentProfileService.runtimeForRun(leadAgentId)`; ask `PermissionPresetService.approveAgentStart(runtime.approvalMode, approve)` as `AgenticRunService.start` does; then `sessions.createSession({ sessionId, title, workspaceId, agentProfileId, agentRevision, provider, model, orchestration: { teamId, worktrees: worktrees ?? <the setting> }, status: "active" })` and `attachToWorkspace`. The setting comes from `TaskFlowService.settings()`: new `configure(values: AgentsSettingsChoices & { maxChildren: number; stallMinutes: number })` and `settings()` on the flow, with the defaults of slice 4 until somebody calls it; `AgentsSettingsService.push` in `plugins/agents/src/backend/settings.service.ts` calls it by `tryService("harness-task-flow")`, as it does for the team runs. The core never reads the service of the plugin.
Route: new `src/backend/server/controllers/orchestrations.controller.ts`, `@Controller("orchestrations")`, `@Post()`, with `personCheck(headers)`, added to `harnessControllers` beside `TaskController`. A limited device gets `403`, as slice 3 does for its routes.

## Part 2: the tools (door 9)

**`src/backend/core/tools/builtin/task.tools.ts`** (new): five classes that extend `Tool` and `registerTaskTools(registry, { flow, tasks, sessions })`. Every answer is one short JSON text made with `JSON.stringify`, and never `undefined` inside: a field with no value is left out. A refusal is `{ content, isError: true }` with the reason; a tool never throws for it. None asks for approval.
Who calls is checked in each tool, not only by what is offered: a conversation with no agent has no list of offered tools at execution, and a model may write the name of a hidden one. One function of the flow, `below(sessionId)`, answers the task of the caller and the ones below it, by the test of item 1 of `plan`. `task_read`, `task_message` and `task_cancel` take only a `taskId` strictly below the task of the caller; any other, one that does not exist included, is refused with `This task is not under you.`.

| Tool | Arguments (JSON schema, `additionalProperties: false`) | Answer |
| --- | --- | --- |
| `task_plan` | `main?: { title, description, acceptance?: string[] }`, `tasks: [{ key, title, description, agent, kind?: "code" \| "work", acceptance?: string[], needs?: string[], writes?: string[], priority?: "low" \| "medium" \| "high" \| "critical" }]` | `{ main: { id }, tasks: [{ key, id, title, agent, status }] }` |
| `task_list` | - | the tasks below the caller: `id`, `title`, `agent`, `status`, `waiting`, `line`, `lastActivityAt` |
| `task_read` | `taskId` | the last report of that task, whole |
| `task_message` | `taskId`, `text` | `{ delivered: "now" }`, `{ delivered: "when its turn ends" }`, or `{ delivered: "when it starts" }` |
| `task_cancel` | `taskId`, `reason` | `{ cancelled: [ids] }`: the task and the open ones below, read before `cancel` and kept when they are `cancelled` after it |
| `task_ask` | declared in slice 12 | - |
| `task_answer` | declared in slice 12 | - |

`agent` is the call name (`agentCallNames` of `src/shared/agents`), computed over **all** the profiles, or the suffix of two equal names changes. The registry has it as a plain string, one definition for everybody. The listener of part 3 copies the definition, puts the call names of `rulesOf(...).under(caller)` in the `enum` of that property, and adds "Agents under you: <call name>: <description>; ..." at the end of the description of the tool. `plan` refuses any other name.
Descriptions, literal:
- `task_plan`: "Divide the request into tasks for the agents under you. Give each task everything its agent needs: it sees only its own text. The program starts the tasks, in the order of their needs. After this call end your turn: you are woken when they end. Do not ask for their state in a loop."
- `task_list`: "The tasks under you, with the last activity of each. Use it to answer the person, never to wait: reports arrive by themselves."
- `task_read`: "The full report of one task. Use it only when its line is not enough."
- `task_message`: "Tell something to the agent of a task. It reads it when its present turn ends."
- `task_cancel`: "Stop a task and the ones below it. Silence is not a fault: look at its last activity first."

Add `"task_"` to `AGENT_DELEGATION_TOOL_PREFIXES` in `harness-plugin-sdk/src/shared/agents.ts`: then no agent has these tools by its own list, and the roster does not show them. The listener of part 3 is the only one that offers them.

**`TaskFlowService.plan(caller: { sessionId: string }, request, ...args)`**:
1. Who calls: the session has `orchestration` (the lead), or the `taskId` of a task with a `teamId` (an agent on a task of a team). Any other, a card started by a person with no team included → refused, "Only an agent of a team may divide work".
2. The task above: for the lead, its open main task (a task with no parent whose `sessionId` is this one); when there is none, `main` is required and creates it (`kind: "code"` when any subtask is `code`, else `work`), with `status: "in_progress"`, `sessionId`, `agentProfileId` of the lead, `teamId`, `worktrees` of the orchestration, `workspaceId`. For an agent on a task, that task.
3. Check all before storing anything: 1 to `maxChildren` tasks (the setting of the agents); unique keys and titles; `agent` in `under(caller agent)`, else the refusal names those who are; `needs` are keys of this call or ids of siblings; no circle (`findCycle` of `graph.ts`); an agent above the caller, or the caller itself, is refused with "It waits for you: the result returns by itself".
4. A task with the same title, open, under the same parent, is answered as it is; nothing is created for it.
5. Store them with the new **`TaskService.plan(input: { main?: ..., parentId?: string, items: [...], owner: { requesterSessionId, teamId, worktrees, workspaceId } }, ...args)`**, because `create` takes none of the fields of the program. It is one change inside `enqueue`: it looks for the open main task and the equal titles again there, so two calls at once make one. It writes the needs first and then each subtask whole, in one write, so nothing can start one before its needs are known. If a write fails it deletes what this call wrote, in the inverse order, and throws; it is the only place that deletes a task.
6. Then `next()`, which now also starts a task with no needs when it has a `requesterSessionId`, and takes the number at once from `rulesOf(teamId).tasksAtOnce`.
Nothing goes to `runs.start` as `placeInstructions`: a run that continues reads its agent again without them. The listener of part 3 adds the text of the place at every turn.

## Part 3: what a turn of a team has

**`src/backend/core/task/teamTurn.ts`** (new): `registerTeamTurn(bus, { sessions, flow, hierarchies, profiles, tools })` registers one `agent/pre-step` listener, `waterfall`, and returns how to stop. For each step it reads the session once in a turn (keep it by `turnId`):
- **not a team conversation** (no `orchestration`, no `taskId`): remove from `assembly.tools` every tool whose name starts with `task_`; change nothing else.
- **a task with no team** (`taskId`, and its task has no `teamId`: a card a person started): remove the tools of the next item and every `task_*`, and add only the text of an agent on a task without its team, its rules and `task_plan`. Never call `rulesOf` for it.
- **a team conversation**: remove every `subagent_*`, `team_*` and `agent_delegate_*` (the goal has no tool: a command of the person starts it); add the definitions of the `task_*` tools, `task_plan` only when `under(agent)` is not empty; add the text below as a section of the prompt, and to `request.agentInstructions`.
The form is the one of `wiring.ts`, not the one of the memory plugin: the handler is `(payload, next)` and answers `next({ ...payload, assembly, request: { ...payload.request, agentInstructions } })`; on a failure, `log.warn` and `next()`. A `waterfall` handler that does not call `next` ends the chain, and the memory plugin does not: so ours is registered in the base bundle, which comes before every plugin. It leaves `request.tools` as it came, and `AgentLoopService` (line 1242) copies `assembly.tools` to the request when `effective.request.tools === request.tools`, in place of `effective.request === request`: a listener that comes later may still take a tool out. The text enters `assembly.sections` as `{ name: "harness:team", text, interpolate: false }` and `assembly.system` is made again with `renderPrompt`, as there: other listeners write `system` again from the sections.

Text for the lead, literal, with the values in braces:
```
You lead the team "{team}". The person talks to you.
- You coordinate. You do not edit files, commit, merge or push. Work that changes something goes to a task.
- Look at the repository only as much as you need to divide the work. Give each task its goal, its limits, how it will be verified, and what it must not touch. Two tasks at the same time never change the same files.
- After task_plan, say in one sentence what you started and end your turn. The program starts each task, checks it, reviews it and merges it. You are woken when all of them ended, or at once when one asks, fails or is blocked.
- When you are woken you receive one line for each task. Open a report with task_read only when the line is not enough. Then add tasks, or tell the person what was done, how it was verified and what is left.
Agents under you: {roster}
{text of the place of the agent}
{rules of the team}
{notice of protected branches}
```
Text for an agent on a task: the first two lines become `You work on the task "{title}" of the team "{team}".` and `- Do only this task. Do not push, do not open a pull request, do not merge, do not change the configuration of git or its remotes.`; when it has agents under it, the three lines about `task_plan` and waking follow; the text of the place, the rules of the team and the notice are the same.
`{team}` is `hierarchies.get(teamId).name`; the text of the place is `instructionsOf(agent)`, and the line is left out when there is none; `{protectedBranches}` comes from `settings()`.
Notice: `Never commit to, merge into, reset or push these branches: {protectedBranches}.`

## Part 4: the wake

In `TaskFlowService`, with the delivery in **`src/backend/core/task/wake.ts`** (new).

**The end of a run, changed** (`ended`, slice 3). After the row `report` is stored and the holder is free, and before the status line, in this order:
1. messages of the thread wait for the agent (below) → `tell` them, and read no status line;
2. the run ended with `done` and the task has a subtask that is not `done` nor `cancelled` → the task stays `in_progress` and its agent rests until its wake; read no status line;
3. else the status line, as in slice 3, and `done` calls the private **`finished(task, report)`**, the one way on after a `done`, of an agent or of the lead: `in_review`, waiting for the person, as slice 3 writes it. Then, for a task with a `requesterSessionId` whose team has `approveSubtasks: "reviewer"`, the program approves it at once, because this slice has no checks and no reviewer (slices 9 and 10 put them before this step). With `person` it waits.
   `approve` becomes a public method that enters the queue of the task and a private `approveNow` that does not; `finished` calls the private one.
4. `question`, for a task with a `requesterSessionId`: `in_review`, `waiting: { on: "agent", who: <agent of the requester>, why: reason }`, and a notice. The requester answers with `task_message`.

**The notice and the wake**
1. A subtask gets `notice: "due"`, in the same `settle` as its change, when it reaches `done` or `cancelled`, when it goes to `blocked`, and when it asks. The third failure in a row is the exception: `failed` gives the notice only when `onFailureOf(agent)` is `requester`; with `person` there is only the card. A task with no `requesterSessionId` gets none. A task cancelled because the one above it, or its conversation, is cancelled or deleted gets none either: `cancel` passes `silent: true` to the ones below.
2. `wake(requester)` runs when there is a notice `due` **and** one of these holds: no subtask of this requester can still move by itself; or a task whose own notice is `due` is blocked, failed or asks. A subtask **can still move by itself** when it is `in_progress`, is `in_review` with the program, the checks or a reviewer at work, or is `todo` and none of its needs, followed to the end, is stopped. It is stopped when it is `cancelled`, `blocked`, or waits for a person or an agent. So a subtask that only finished while others still work wakes nobody, and one that was already told as blocked holds nobody back.
3. The message has one line for each task whose notice is `due`, in the order they ended: `- <title> [<id>]: <DONE | CANCELLED | QUESTION - reason | BLOCKED - reason | FAILED - reason>` (`FAILED` when `attempts` is 3), then, `{n} task(s) still work.` when some can still move by themselves, then `Full reports: task_read.`. Never the text of a report.
4. Its id is `task-wake-` and the SHA-1 of the ids of those tasks with their revisions. `source: { kind: "task", taskId: <the task above> }`.
5. If the requester works, do nothing: the lead works while `sessions.isTurnRunning`, an agent on a task while its run is active. What ended meanwhile goes in the same message. `wake` is called again: for the lead, by a listener of `SESSION_LIVE_CHANNEL` (`src/backend/core/session/liveState.ts`) when `isTurnRunning(sessionId)` is false, as `GoalRoundDriverService` listens (line 149), and never by `turn/end`, which comes while the turn is still registered; for an agent on a task, by the listener of `onRunEnd`, after `ended`.
6. One wake at a time for each requester: a queue by its session id, held until the message is stored, not until the turn ends. Inside it: read the notices, make the id, look for it in the log. An id already in the log only settles its tasks.
7. Delivery: to an agent on a task, `runs.continueRun` of its run (a `BUSY` leaves the notices `due`); to the lead, `agents.runTurn(sessionId, { content, id, message }, { onInputCommitted, inputGuard })`, in the form of `runScheduledTurn`. `inputGuard` answers whether each task of the message still has the revision that was read and `notice: "due"`; when not, the wake is made again.
   The notices become `sent` when the message is in the log: for the lead in `onInputCommitted`, for an agent by a listener of `SESSION_EVENT_CHANNEL` for the `user/message` with that id. Each one is settled with `expectedRevision`; a `409` leaves that task `due`, and `wake` runs again.
   When the model of the lead cannot start, the message is stored as `runScheduledTurn` does, and the main task goes to `blocked`, `waiting: { on: "person", who: "person", why: "The lead could not start: <reason>" }`.
8. `wake` and `tell` start nobody when the task above is `done` or `cancelled`, or when the conversation of the requester does not exist any more or is being deleted: the notices are settled to `sent`.
9. **The end of the main task.** The lead does not work (item 5), its main task is `in_progress`, has at least one subtask, none is open and no notice is `due`: read the last `turn/end` of its log. `status: "done"` → `finished(task, <text of the last assistant message>)`, whatever its last line, with the id of the row `report-<turnId>`, so that it counts once. `failed` → `blocked`, waiting for the person, "The lead stopped: <message>". `cancelled` → `blocked`, waiting for the person, "Stopped from its conversation"; while the server closes (`sessions.isClosing()`), nothing. All of it is read from what is stored, so it holds after a restart.
10. **`tell(task, text, messageId)`**, in the flow: the one way the program says something to who works on a task; every later slice uses it. It enters the queue of the task; a rule that is already in that queue calls the private `tellNow`.
   - the task has a run (`runId`): `runs.continueRun`;
   - it is the main task of a lead (`sessionId`, no `runId`): a turn of the lead by this file, with `The task "<title>" needs more work:`, the text, and `Add a subtask that solves it with task_plan.`. The lead changes no file: the correction is a new subtask.

   In both the task goes to `in_progress`, unless the caller says another status.
   `task_plan` of a lead takes its main task that is not `done` nor `cancelled`; one that is `in_review` or `blocked` goes back to `in_progress`.

**The main task never gets a second lead.** It has no `runId`, so `start` would open a new conversation for it. For a task with the `sessionId` of a conversation with `orchestration` and no `runId`, `start` (with or without `force`), `retry` and `move` to `in_progress` never call `runs.start`: they call `tell` with `The person asks you to go on with this task.`. `cancel` of it also stops the turn of the lead: `sessions.cancelRunningTurns(sessionId, "task cancelled")`.

**A message to a task**, `task_message` and `POST /tasks/:id/message`: store the row, then `tell` with the text when the task ran before, is open and its agent does not work. Else the row waits: `ended` tells all the waiting ones in one message, and `promptOf` adds them for a task that never ran. The id of the message is `task-message-<id of its last row>`: the rows after the last such id in the log are the ones that wait, also after a restart. A `BUSY` leaves the row waiting. A cancelled task delivers nothing.

`src/backend/server/module.ts` and `bootstrap.ts`: give the flow `agents`, `hierarchies`, `profiles` and `bus`. In `src/backend/plugins/builtin/base.bundle.ts`, beside `registerTeamTools`, register the tools and the listener of part 3; they get the flow with `Service.get("harness-task-flow")` at each call, because it is initialized later.

## Part 5: the notice in the chat

`plugins/chat/src/ui/services/turn-trigger.controller.ts`: `triggerTitleKey("task")` → `message.trigger.task`; `triggerIcon("task")` → `sitemap`, added to the names and to `chatIconGlyphs` in `plugins/chat/src/ui/components/icon/theme.ts` as `target` is, or the icon drawn is `info`. Texts in `src/frontend/src/assets/i18n`, beside `message.trigger.goal`: en "Report of the team", pt "Relatório da equipe". Nothing else of the chat changes: `source.kind` already makes it a notice.

## Part 6: the conversation is rewound or deleted

- **Rewind**: it makes a new session and archives the old one (`SessionLogService`, about lines 1493 to 1560). After the new one exists, `TaskFlowService.moveRequester(from, to)`: every task with `sessionId` or `requesterSessionId` equal to `from` that is not ended, **or whose notice is `due`**, takes `to`; then `wake(to)`. It runs in the queue of the wake of `from`. The caller is `plugins/rewind/src/backend/services/RewindService.ts` (`forkBeforeMessage`, line 238): right after it, get the flow with `Service.get("harness-task-flow")` inside a `try`, never from the session service.
- **Delete for good**: the bus event `workspace/session-deleted` (`WORKSPACE_SESSION_DELETED_CHANNEL`, `src/backend/core/workspace/WorkspaceRegistry.ts`, line 121; the example of a listener is `plugins/session-auto-resume/src/bundle.ts`, line 88): the open tasks of that conversation, and the ones below, are cancelled by the flow; the cards and their threads stay.
- **Archive**: the tasks go on. Today they would not: the conversation of a task is a delegated one, so with one at work the archive is refused or stops it, and under an archived parent each later step is rejected. A rewind archives too. In `src/backend/core/session/archiveAdmission.ts`, `buildDescendantIndex` and `archivedAncestor` stop at a conversation with `taskId`: it is no running descendant, and an archived ancestor does not reject its steps. A wake is delivered to an archived lead also; a schedule refuses one (`assertNotArchived`): do not copy that.

## Decisions already taken

- The lead has no folder of its own and writes nothing: a small change is one subtask.
- One orchestration has one open main task at a time; a new request after it is done makes another.
- `lastActivityAt` of `task_list` is the `ts` of the last event of the conversation of the task.

## Tests first

`tests/integration/core/task/task-plan.test.ts`: "stores the main task and its subtasks, or nothing"; "refuses an agent that is not under the caller and names who is"; "refuses to give work to who waits for it"; "refuses a circle"; "a title still open is answered, not created again"; "a session with no team is refused"; "two calls at once make one main task"; "a task is not started before its needs are stored"; "a conversation with no team, or of another team, cannot read, tell or cancel a task".
`tests/integration/core/task/task-wake.test.ts` (fake `runs` and `agents` that record what they receive): "three tasks that end one after the other make one wake with three lines"; "a blocked one wakes at once and says how many still work"; "a turn that runs holds the wake, and what ends meanwhile goes in it"; "the same wake is delivered once, also when the service starts again"; "the text of a report is never in the wake"; "with nothing open, the main task waits for the person"; "a failure tells who the place says"; "one blocked and already told, two that finish after it: one more wake, when the last ends"; "a start that fails tells the requester"; "tell reaches the lead by a turn and an agent by its run"; "an agent that divided its work rests, with no status line asked"; "a question wakes at once"; "cancelling the task above wakes nobody"; "a turn of the lead that failed does not finish the main task"; "starting the main task tells the lead and makes no run"; "two messages at once reach the agent once each"; "a message to a task that never ran is in its first request".
`tests/integration/server/orchestration-lead.test.ts` (boot as `agentic-run.test.ts`, mock model): "the route makes an ordinary conversation whose agent is the root", and `GET /sessions` answers it with `orchestration` (`SessionsApiService.list`, line 632, gives the stored rows by `shown`: if `shown` drops the field, add it there); "the lead gets the task tools, and no subagent or team tool"; "an ordinary conversation gets none of them"; "a full turn: plan, two agents work, one wake, and the main task waits for the person", with the number of model calls of the lead equal to 3 (plan, its answer after the tool, the wake); "a fork of the conversation is not an orchestration, a rewind is, and the tasks at work wake the new one"; "deleting the conversation cancels its open tasks and keeps the cards"; "archiving the lead leaves the agents of its tasks at work"; "with the memory plugin on, the lead still gets its tools and its text"; "every route of the orchestration asks who calls": one table over the routes of tasks that exist and `POST /orchestrations`, with `401` (a credential configured, none sent), `403` (a limited device), `404` (an id that does not exist) and `400` (a wrong body, where there is one).
`plugins/chat/src/ui/services/turn-trigger.controller.spec.ts` (exists; add): "names the report of the team".

## Checks

```bash
npm run build:plugins
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/core/studio tests/integration/server/agent-call.test.ts tests/unit/core/session tests/unit/core/subagent/archive-admission.test.ts tests/unit/core/schedule/archive-admission.test.ts tests/unit/core/agent   # all pass
npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/session-owners.test.ts   # all pass
grep -rnE "setInterval|while \(true\)" src/backend/core/task   # prints nothing
grep -rln "runTurn(" src/backend/core/task   # prints only src/backend/core/task/wake.ts
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`, the tools, the listener); doors 7 and 9 to `STATE.md`; `PARITY.md`.

## Refused

- Sending the text of a report to the lead by itself.
- One wake for each task that ends.
- Letting the lead use `subagent_*`, `team_*` or a goal: a goal opens a new turn each time one ends, and the lead never rests.
- Any screen of the page: slice 6.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. Faults of a real run to avoid: the lead asked for the state dozens of times; it stopped agents that were working because they were silent; a tool answered an error after it had created the task.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. This slice touches the path of the first one (`AgentLoopService`, the later turns of an agent or `session-auto-resume`): run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-5.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
