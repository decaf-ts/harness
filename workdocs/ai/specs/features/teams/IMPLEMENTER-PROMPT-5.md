# Implementer, slice 5: the lead divides the work, rests, and is woken once

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 3 and 4 are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A conversation may belong to the lead of a team. The lead has tools to divide a request into tasks for the agents under it; the program starts them; the lead spends nothing while they work, and is woken once, with one line for each, when all of them ended.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 32 to 40, doors 7 and 9.
2. `src/backend/core/task/TaskFlowService.ts` and `src/backend/core/agentic/AgenticRunService.ts` (`continueRun`).
3. `src/backend/core/hierarchy/AgentHierarchyService.ts`, `rulesOf`.
4. How a listener changes the prompt and the tools of a turn: `plugins/memory/src/backend/bundle.ts`, lines 270 to 310, and `src/backend/core/context/wiring.ts`, lines 270 to 305 (`agent/pre-step`, mode `waterfall`). What the loop does with the answer: `src/backend/core/agent/AgentLoopService.ts`, lines 1205 to 1250.
5. How a message with a fixed id is delivered once: `src/backend/core/schedule/ScheduleService.ts`, `completeDelivery` (from 735) and `runScheduledTurn` (829).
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
and on `Session`: `@prop() orchestration?: SessionOrchestration;`. `CreateSessionInput` and `persistSession` carry it; `forkSession` and a rewind: a fork does not copy it, a **rewind does** (it is the same conversation going on).

`SessionsApiService.createOrchestration(input: { sessionId?: string; workspaceId: string; teamId: string; worktrees?: boolean; title?: string }, approve, ...args): Promise<Session>`: read the team with `rulesOf` (unknown → `404`); the workspace with `resolveContext`; the agent with `AgentProfileService.runtimeForRun(leadAgentId)`; ask `PermissionPresetService.approveAgentStart(runtime.approvalMode, approve)` as `AgenticRunService.start` does; then `sessions.createSession({ sessionId, title, workspaceId, agentProfileId, agentRevision, provider, model, orchestration: { teamId, worktrees: worktrees ?? <the setting> }, status: "active" })` and `attachToWorkspace`. The setting comes from `TaskFlowService.settings()`: new `configure(values: AgentsSettingsChoices & { maxChildren: number; stallMinutes: number })` and `settings()` on the flow, with the defaults of slice 4 until somebody calls it; `AgentsSettingsService.push` in `plugins/agents/src/backend/settings.service.ts` calls it by `tryService("harness-task-flow")`, as it does for the team runs. The core never reads the service of the plugin.
Route: new `src/backend/server/controllers/orchestrations.controller.ts`, `@Controller("orchestrations")`, `@Post()`, with `personCheck(headers)`, added to `harnessControllers` beside `TaskController`. A limited device gets `403`, as slice 3 does for its routes.

## Part 2: the tools (door 9)

**`src/backend/core/tools/builtin/task.tools.ts`** (new): five classes that extend `Tool` and `registerTaskTools(registry, { flow, tasks, sessions })`. Every answer is one short JSON text made with `JSON.stringify`, and never `undefined` inside: a field with no value is left out. A refusal is `{ content, isError: true }` with the reason; a tool never throws for it. None asks for approval.

| Tool | Arguments (JSON schema, `additionalProperties: false`) | Answer |
| --- | --- | --- |
| `task_plan` | `main?: { title, description, acceptance?: string[] }`, `tasks: [{ key, title, description, agent, kind?: "code" \| "work", acceptance?: string[], needs?: string[], writes?: string[], priority?: "low" \| "medium" \| "high" \| "critical" }]` | `{ main: { id }, tasks: [{ key, id, title, agent, status }] }` |
| `task_list` | - | the tasks below the caller: `id`, `title`, `agent`, `status`, `waiting`, `line`, `lastActivityAt` |
| `task_read` | `taskId` | the last report of that task, whole |
| `task_message` | `taskId`, `text` | `{ delivered: "now" }`, or `{ delivered: "when its turn ends" }` |
| `task_cancel` | `taskId`, `reason` | `{ cancelled: [ids] }` |
| `task_ask` | declared in slice 12 | - |
| `task_answer` | declared in slice 12 | - |

`agent` is the call name (`agentCallNames` of `src/shared/agents`), and its `enum` in the description comes from `rulesOf(...).under(caller)`: the text of the tool says "Agents under you: <call name>: <description>; ...", made in the listener of part 3, since the registry has one definition for everybody.
Descriptions, literal:
- `task_plan`: "Divide the request into tasks for the agents under you. Give each task everything its agent needs: it sees only its own text. The program starts the tasks, in the order of their needs. After this call end your turn: you are woken when they end. Do not ask for their state in a loop."
- `task_list`: "The tasks under you, with the last activity of each. Use it to answer the person, never to wait: reports arrive by themselves."
- `task_read`: "The full report of one task. Use it only when its line is not enough."
- `task_message`: "Tell something to the agent of a task. It reads it when its present turn ends."
- `task_cancel`: "Stop a task and the ones below it. Silence is not a fault: look at its last activity first."

Add `"task_"` to `AGENT_DELEGATION_TOOL_PREFIXES` in `harness-plugin-sdk/src/shared/agents.ts`: then no agent has these tools by its own list, and the roster does not show them. The listener of part 3 is the only one that offers them.

**`TaskFlowService.plan(caller: { sessionId: string }, request, ...args)`**:
1. Who calls: the session has `orchestration` (the lead), or `taskId` (an agent on a task). Any other → refused, "Only an agent of a team may divide work".
2. The task above: for the lead, its open main task (a task with no parent whose `sessionId` is this one); when there is none, `main` is required and creates it (`kind: "code"` when any subtask is `code`, else `work`), with `status: "in_progress"`, `sessionId`, `agentProfileId` of the lead, `teamId`, `worktrees` of the orchestration, `workspaceId`. For an agent on a task, that task.
3. Check all before storing anything: 1 to `maxChildren` tasks (the setting of the agents); unique keys and titles; `agent` in `under(caller agent)`, else the refusal names those who are; `needs` are keys of this call or ids of siblings; no circle (`findCycle` of `graph.ts`); an agent above the caller, or the caller itself, is refused with "It waits for you: the result returns by itself".
4. A task with the same title, open, under the same parent, is answered as it is; nothing is created for it.
5. Store them in one go, `requesterSessionId` = the session that calls; if one write fails, delete the ones of this call and throw.
6. Then `next()`, which now also starts a task with no needs when it has a `requesterSessionId`, and takes the number at once from `rulesOf(teamId).tasksAtOnce`.
A person's session never gets these tools. The place text of an agent (`instructionsOf`) goes to `runs.start` as `placeInstructions`, with the rules of the team after it.

## Part 3: what a turn of a team has

**`src/backend/core/task/teamTurn.ts`** (new): `registerTeamTurn(bus, { sessions, flow, hierarchies, tools })` registers one `agent/pre-step` listener, `waterfall`, and returns how to stop. For each step it reads the session once in a turn (keep it by `turnId`):
- **not a team conversation** (no `orchestration`, no `taskId`): remove from `assembly.tools` every tool whose name starts with `task_`; change nothing else.
- **a team conversation**: remove every `subagent_*`, `team_*` and `agent_delegate_*` (the goal has no tool: a command of the person starts it); add the definitions of the `task_*` tools, `task_plan` only when `under(agent)` is not empty; add to `assembly.system`, and to `request.agentInstructions`, the text below.
Answer `{ ...payload, assembly, request: { ...payload.request, tools: assembly.tools, agentInstructions } }`. Copy the exact form of the two examples. A failure of the listener answers the payload as it came, with `log.warn`.

Text for the lead, literal, with the values in braces:
```
You lead the team "{team}". The person talks to you.
- You coordinate. You do not edit files, commit, merge or push. Work that changes something goes to a task.
- Look at the repository only as much as you need to divide the work. Give each task its goal, its limits, how it will be verified, and what it must not touch. Two tasks at the same time never change the same files.
- After task_plan, say in one sentence what you started and end your turn. The program starts each task, checks it, reviews it and merges it. You are woken when all of them ended, or at once when one asks, fails or is blocked.
- When you are woken you receive one line for each task. Open a report with task_read only when the line is not enough. Then add tasks, or tell the person what was done, how it was verified and what is left.
Agents under you: {roster}
{rules of the team}
{notice of protected branches}
```
Text for an agent on a task: the first two lines become `You work on the task "{title}" of the team "{team}".` and `- Do only this task. Do not push, do not open a pull request, do not merge, do not change the configuration of git or its remotes.`; when it has agents under it, the three lines about `task_plan` and waking follow; the rules of the team and the notice are the same.
Notice: `Never commit to, merge into, reset or push these branches: {protectedBranches}.`

## Part 4: the wake

In `TaskFlowService`, with the delivery in **`src/backend/core/task/wake.ts`** (new):
1. When a subtask reaches `done`, `cancelled` or `blocked`, or fails for the third time, `settle` it with `notice: "due"` (not for a task with no `requesterSessionId`).
2. `wake(requester)` runs when there is a notice `due` **and** one of these holds: every subtask that this requester waits for ended (`done` or `cancelled`); or a task **whose own notice is `due`** is `blocked`, failed or asks. A subtask that only finished while others still work wakes nobody, also when another one is blocked and was already told (its notice is `sent`).
3. The message has one line for each task whose notice is `due`, in the order they ended: `- <title> [<id>]: <DONE | CANCELLED | BLOCKED - reason | FAILED - reason>`, then, `{n} task(s) still work.` when it is so, then `Full reports: task_read.`. Never the text of a report.
4. Its id is `task-wake-` and the SHA-1 of the ids of those tasks with their revisions. `source: { kind: "task", taskId: <the task above> }`.
5. If the requester has a turn running (`sessions.isTurnRunning`), do nothing: a listener of the session event `turn/end` calls `wake` again. What ended meanwhile goes in the same message.
6. Delivery: to an agent on a task, `runs.continueRun` of its run; to the lead, `agents.runTurn(sessionId, { content, id, message }, { onInputCommitted, inputGuard })`, exactly as `runScheduledTurn` does, with the fallback that stores the message when the model cannot start. `onInputCommitted` settles those tasks to `notice: "sent"`. A message id already in the log only settles them.
7. After a wake, when the turn of the requester ends and it has no open subtask: a lead → its main task goes through `ended` with the text of that turn as the report and `done` as the status, whatever its last line; an agent on a task → its own status line decides, as in slice 3.
8. **`tell(task, text, messageId)`**, in the flow: the one way the program says something to who works on a task; every later slice uses it.
   - the task has a run (`runId`): `runs.continueRun`;
   - it is the main task of a lead (`sessionId`, no `runId`): a turn of the lead by this file, with `The task "<title>" needs more work:`, the text, and `Add a subtask that solves it with task_plan.`. The lead changes no file: the correction is a new subtask.

   In both the task goes to `in_progress`, unless the caller says another status.
   `task_plan` of a lead takes its main task that is not `done` nor `cancelled`; one that is `in_review` or `blocked` goes back to `in_progress`.

`task_message`, and `POST /tasks/:id/message`: store the row; when the agent has no turn running and the task is open, `tell` with the text; else it is delivered at the end of the turn, all the waiting ones in one message. A cancelled task delivers nothing.
`failed` at the third failure: `onFailureOf(agent)` says who is told: `requester` → notice `due`; `person` → only the card.

`src/backend/server/module.ts` and `bootstrap.ts`: give the flow `agents`, `hierarchies`; register the tools in `src/backend/plugins/builtin/base.bundle.ts` beside `registerTeamTools`, and the listener where the flow is initialized.

## Part 5: the notice in the chat

`plugins/chat/src/ui/services/turn-trigger.controller.ts`: `triggerTitleKey("task")` → `message.trigger.task`; `triggerIcon("task")` → `sitemap`. Texts in `src/frontend/src/assets/i18n`, beside `message.trigger.goal`: en "Report of the team", pt "Relatório da equipe". Nothing else of the chat changes: `source.kind` already makes it a notice.

## Part 6: the conversation is rewound or deleted

- **Rewind**: it makes a new session and archives the old one (`SessionLogService`, about lines 1493 to 1560). After the new one exists, `TaskFlowService.moveRequester(from, to)`: every task with `sessionId` or `requesterSessionId` equal to `from` that is not ended takes `to`. The caller is `plugins/rewind/src/backend/services/RewindService.ts` (`forkBeforeMessage`, line 238): right after it, get the flow with `Service.get("harness-task-flow")` inside a `try`, never from the session service.
- **Delete for good**: the bus event `workspace/session-deleted` (`WORKSPACE_SESSION_DELETED_CHANNEL`, `src/backend/core/workspace/WorkspaceRegistry.ts`, line 121; the example of a listener is `plugins/session-auto-resume/src/bundle.ts`, line 88): the open tasks of that conversation, and the ones below, are cancelled by the flow; the cards and their threads stay.
- **Archive**: changes nothing; the tasks go on, and a wake is delivered to an archived conversation as a schedule is today.

## Decisions already taken

- The lead has no folder of its own and writes nothing: a small change is one subtask.
- One orchestration has one open main task at a time; a new request after it is done makes another.
- `lastActivityAt` of `task_list` is the `ts` of the last event of the conversation of the task.

## Tests first

`tests/integration/core/task/task-plan.test.ts`: "stores the main task and its subtasks, or nothing"; "refuses an agent that is not under the caller and names who is"; "refuses to give work to who waits for it"; "refuses a circle"; "a title still open is answered, not created again"; "a session with no team is refused"; "two calls at once make one main task".
`tests/integration/core/task/task-wake.test.ts` (fake `runs` and `agents` that record what they receive): "three tasks that end one after the other make one wake with three lines"; "a blocked one wakes at once and says how many still work"; "a turn that runs holds the wake, and what ends meanwhile goes in it"; "the same wake is delivered once, also when the service starts again"; "the text of a report is never in the wake"; "with nothing open, the main task waits for the person"; "a failure tells who the place says"; "one blocked and already told, two that finish after it: one more wake, when the last ends"; "a start that fails tells the requester"; "tell reaches the lead by a turn and an agent by its run".
`tests/integration/server/orchestration-lead.test.ts` (boot as `agentic-run.test.ts`, mock model): "the route makes an ordinary conversation whose agent is the root", and `GET /sessions` answers it with `orchestration` (`SessionsApiService.list`, line 632, gives the stored rows by `shown`: if `shown` drops the field, add it there); "the lead gets the task tools, and no subagent or team tool"; "an ordinary conversation gets none of them"; "a full turn: plan, two agents work, one wake, and the main task waits for the person", with the number of model calls of the lead equal to 3 (plan, its answer after the tool, the wake); "a fork of the conversation is not an orchestration, a rewind is, and the tasks at work wake the new one"; "deleting the conversation cancels its open tasks and keeps the cards"; "every route of the orchestration asks who calls": one table over the routes of tasks that exist and `POST /orchestrations`, with `401` (a credential configured, none sent), `403` (a limited device), `404` (an id that does not exist) and `400` (a wrong body, where there is one).
`plugins/chat/src/ui/services/turn-trigger.controller.spec.ts` (exists; add): "names the report of the team".

## Checks

```bash
npm run build:plugins
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/core/studio tests/integration/server/agent-call.test.ts   # all pass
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
