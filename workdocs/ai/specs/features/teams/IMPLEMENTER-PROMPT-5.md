# Implementer, slice 5: the lead divides the work

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 3 and 4B are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A conversation may belong to the lead of a team. The lead has tools to divide a request into tasks for the agents under it, and a text that says how; the program starts the tasks. Slice 5W wakes the lead when they end.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

0. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S5: read its "Rules for who copies" too.
1. `workdocs/ai/specs/features/teams/plan.md`: criteria 32, 33, 34, 38, 119 to 122, 124, 185 and 186, doors 7 and 9.
2. `src/backend/core/task/TaskFlowService.ts` and `src/backend/core/agentic/AgenticRunService.ts` (`continueRun`).
3. `src/backend/core/hierarchy/AgentHierarchyService.ts`, `rulesOf` (`positionOf` and `phasesOf` are of slice 4B); `src/backend/core/studio/AgentProfileService.ts`, `skillsForSession` (1487).
4. How a listener changes the prompt and the tools of a turn: `plugins/memory/src/backend/bundle.ts`, lines 270 to 310, and `src/backend/core/context/wiring.ts`, lines 270 to 305 (`agent/pre-step`, mode `waterfall`). The second is the form to copy (part 3). What the loop does with the answer: `src/backend/core/agent/AgentLoopService.ts`, lines 1205 to 1250.
5. (Slice 5W uses it, and this one does not.) How a message with a fixed id is delivered once: `src/backend/core/schedule/ScheduleService.ts`, `completeDelivery` (from 735) and `runScheduledTurn` (829). When a turn is really over: `src/backend/core/goal/GoalRoundDriverService.ts`, lines 125 to 165.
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

`SessionsApiService.createOrchestration(input: { sessionId?: string; workspaceId: string; teamId: string; worktrees?: boolean; title?: string }, approve, ...args): Promise<Session>`: read the team with `rulesOf` (unknown → `404`); the workspace with `resolveContext`; the agent with `AgentProfileService.runtimeForRun(leadAgentId)`; ask `PermissionPresetService.approveAgentStart(runtime.approvalMode, approve)` as `AgenticRunService.start` does; then `sessions.createSession({ sessionId, title, workspaceId, agentProfileId, agentRevision, provider, model, orchestration: { teamId, worktrees: worktrees ?? <the setting> }, status: "active" })` and `attachToWorkspace`. Two equal requests at once run one after the other, in a queue by `sessionId`: when the conversation exists with `orchestration.teamId` equal to the one asked, answer it and create nothing; when it is of another team, or has no `orchestration`, `409` "This conversation is already in use". The setting comes from `TaskFlowService.settings()`: new `configure(values: AgentsSettingsChoices & { maxChildren: number; stallMinutes: number; checkMinutes: number })` and `settings()` on the flow, with the defaults of slice 4 until somebody calls it; `AgentsSettingsService.push` in `plugins/agents/src/backend/settings.service.ts` calls it by `tryService("harness-task-flow")`, as it does for the team runs. The three instructions come in it already with their default (`effectiveAgentsChoices`). The core never reads the service of the plugin.
Route: new `src/backend/server/controllers/orchestrations.controller.ts`, `@Controller("orchestrations")`, `@Post()`, with `personCheck(headers)`, added to `harnessControllers` beside `TaskController`. A limited device gets `403`, as slice 3 does for its routes.

## Part 2: the tools (door 9)

**`src/backend/core/tools/builtin/task.tools.ts`** (new): five classes that extend `Tool` and `registerTaskTools(registry, { flow, tasks, sessions })`. Every answer is one short JSON text made with `JSON.stringify(plainJson(answer))`: `plainJson`, copied from the map, leaves out what has no value. A refusal is `{ content, isError: true }` with the reason; a tool never throws for it. None asks for approval. `task_plan`, `task_message` and `task_cancel` are refused in a turn that a limited device began (`currentRequestIsLimitedDevice()`): `A device with limited access cannot divide or change the work of a team.`: its routes are refused too.
Who calls is checked in each tool, not only by what is offered: a conversation with no agent has no list of offered tools at execution, and a model may write the name of a hidden one. One function of the flow, `below(sessionId)`, answers the task of the caller and the ones below it, by the test of item 1 of `plan`. `task_read`, `task_message` and `task_cancel` take only a `taskId` strictly below the task of the caller; any other, one that does not exist included, is refused with `This task is not under you.`.

| Tool | Arguments (JSON schema, `additionalProperties: false`) | Answer |
| --- | --- | --- |
| `task_plan` | `main?: { title, description, acceptance?: string[] }`, `tasks: [{ key, title, description, agent, kind?: "code" \| "work", acceptance?: string[], needs?: string[], writes?: string[], priority?: "low" \| "medium" \| "high" \| "critical" }]` | `{ main: { id }, tasks: [{ key, id, title, agent, status }] }` |
| `task_list` | - | `{ open: [...], ended: [...] }`, the tasks below the caller. `open`: `id`, `title`, `agent`, `status`, `waiting`, `line`, `lastActivityAt`. `ended` (`done` and `cancelled`, the newest 50 first): only `id`, `title`, `agent`, `status` |
| `task_read` | `taskId` | the last report of that task, whole |
| `task_message` | `taskId`, `text` | `{ delivered: "now" }`, `{ delivered: "when its turn ends" }`, or `{ delivered: "when it starts" }` |
| `task_cancel` | `taskId`, `reason` | `{ cancelled: [ids] }`: the task and the open ones below, read before `cancel` and kept when they are `cancelled` after it |
| `task_ask` | declared in slice 12 | - |
| `task_answer` | declared in slice 12 | - |

`agent` is the call name (`agentCallNames` of `src/shared/agents`), computed over **all** the profiles, or the suffix of two equal names changes. The registry has it as a plain string, one definition for everybody. The listener of part 3 copies the definition, puts the call names of `rulesOf(...).under(caller)` in the `enum` of that property, and adds "Agents under you: <call name> (<model>): <description>; ..." at the end of the description of the tool. `plan` refuses any other name.
Descriptions, literal:
- `task_plan`: "Divide the request into tasks for the agents under you. Give each task everything its agent needs: it sees only its own text. The program starts the tasks, in the order of their needs. After this call end your turn: you are woken when they end. Do not ask for their state in a loop."
- `task_list`: "The tasks under you, with the last activity of each. Use it to answer the person, never to wait: reports arrive by themselves."
- `task_read`: "The full report of one task. Use it only when its line is not enough."
- `task_message`: "Tell something to the agent of a task. It reads it when its present turn ends."
- `task_cancel`: "Stop a task and the ones below it. Silence is not a fault: look at its last activity first."

Add `"task_"` to `AGENT_DELEGATION_TOOL_PREFIXES` in `harness-plugin-sdk/src/shared/agents.ts`: then no agent has these tools by its own list, and the roster does not show them. The listener of part 3 is the only one that offers them.

**The size of a request.** `AgenticRunService` refuses a prompt above 20,000 characters (`MAX_PROMPT_CHARS`, 92), in `start` (584) and in `continueRun` (770): a card with the longest description, a review or a finding would not pass. New `const MAX_TASK_PROMPT_CHARS = 400_000`, used by `start` when the request has a `taskId`, and by `continueRun` always. Every other start keeps 20,000.

**`TaskFlowService.plan(caller: { sessionId: string }, request, ...args)`**:
1. Who calls: the session has `orchestration` (the lead), or the `taskId` of a task with a `teamId` (an agent on a task of a team). Any other, a card started by a person with no team included → refused, "Only an agent of a team may divide work".
2. The task above: for the lead, its open main task (a task with no parent whose `sessionId` is this one); when there is none, `main` is required and creates it (`kind: "code"` when any subtask is `code`, else `work`), with `status: "in_progress"`, `sessionId`, `agentProfileId` of the lead, `teamId`, `worktrees` of the orchestration, `workspaceId`. For an agent on a task, that task.
3. Check all before storing anything: 1 to `maxChildren` tasks (the setting of the agents); unique keys and titles; `agent` in `under(caller agent)`, else the refusal names those who are; `needs` are keys of this call or ids of siblings; no circle (`findCycle` of `graph.ts`); an agent above the caller, or the caller itself, is refused with "It waits for you: the result returns by itself".
4. A task with the same title, open, under the same parent, is answered as it is; nothing is created for it.
5. Store them with the new **`TaskService.plan(input: { main?: ..., parentId?: string, items: [...], owner: { requesterSessionId, teamId, worktrees, workspaceId } }, ...args)`**, because `create` takes none of the fields of the program. It is one change inside `enqueue`: it looks for the open main task and the equal titles again there, so two calls at once make one. It writes the needs first and then each subtask whole, in one write, so nothing can start one before its needs are known. If a write fails it deletes what this call wrote, in the inverse order, and throws; it is the only place that deletes a task.
6. Then `next()`, which now also starts a task with no needs when it has a `requesterSessionId`, and takes the number at once from `rulesOf(teamId).tasksAtOnce`. **Not counted**: a main task of a lead (`sessionId` of a conversation with `orchestration`, no `runId`), and a task `in_progress` whose run is not active, at rest until its subtasks end: the activity is asked of `runs`, never read from the holder. The number for the tasks with no requester is `tasksAtOnce` of the settings, by workspace: three open orchestrations never hold the cards of a person.
Nothing goes to `runs.start` as `placeInstructions`: a run that continues reads its agent again without them. The listener of part 3 adds the text of the place at every turn.

## Part 3: what a turn of a team has

**`src/backend/core/task/teamTurn.ts`** (new): `registerTeamTurn(bus, { sessions, flow, hierarchies, profiles, tools })` registers one `agent/pre-step` listener, `waterfall`, and returns how to stop. For each step it reads the session once in a turn (keep it by `turnId`):
- **not a team conversation** (no `orchestration`, no `taskId`): remove from `assembly.tools` every tool whose name starts with `task_`; change nothing else.
- **a task with no team** (`taskId`, and its task has no `teamId`: a card a person started): remove the tools of the next item and every `task_*`, and add only the text of an agent on a task without its team, its rules and `task_plan`. Never call `rulesOf` for it.
- **a team conversation**: remove every `subagent_*`, `team_*` and `agent_delegate_*` (the goal has no tool: a command of the person starts it); add the definitions of the `task_*` tools, `task_plan` only when `under(agent)` is not empty; add the text below as a section of the prompt, and to `request.agentInstructions`.
The form is the one of `wiring.ts`, not the one of the memory plugin: the handler is `(payload, next)` and answers `next({ ...payload, assembly, request: { ...payload.request, agentInstructions } })`; on a failure, `log.warn` and `next()`. A `waterfall` handler that does not call `next` ends the chain, and the memory plugin does not: so ours is registered in the base bundle, which comes before every plugin. It leaves `request.tools` as it came, and `AgentLoopService` (line 1242) copies `assembly.tools` to the request when `effective.request.tools === request.tools`, in place of `effective.request === request`: a listener that comes later may still take a tool out. The text enters `assembly.sections` as `{ name: "harness:team", text, interpolate: false }` and `assembly.system` is made again with `renderPrompt`, as there: other listeners write `system` again from the sections.

**The text, `src/backend/core/task/teamText.ts`** (new), one pure function and the only place that makes it:

```ts
export interface TeamTextInput {
  position: TeamPosition;
  /** The instructions of the settings for this position; an agent `middle` or `worker` takes the ones of the worker. */
  instructions: string;
  phases: { name: TeamPhaseName; instructions?: string; skills: string[] }[];
  place?: string;
  rules?: string;
  /** Agents under it, as "<call name> (<model>): <description>". */
  under: string[];
  protectedBranches: string;
  values: { team?: string; title?: string; workspace?: string; baseBranch?: string };
}
export function teamText(input: TeamTextInput): string;
```
Its parts, in this order, with an empty line between them; a part with nothing is left out:
1. `instructions`, with the names in braces filled by `fillText(text, values)` (from the map: `renderPrompt`); a name with no value stays as written;
2. for each phase, `## Phase: <Interview | Plan | Research | Execute | Verify | Repair | Review>`, its instructions, and, with skills, `Load these skills with the tool "skill" before this part: <a>, <b>.`;
3. `place`; 4. `rules`;
5. `## Fixed rules of the program` and the lines of the position below. An edited text never takes one out: they come after it.

| Line, literal | lead | middle | worker | reviewer |
| --- | --- | --- | --- | --- |
| `- You coordinate. You do not edit files, commit, merge or push. Work that changes something goes to a task.` | x | | | |
| `- Do only this task. Do not push, do not open a pull request, do not merge, do not change the configuration of git or its remotes.` | | x | x | |
| `- The program chose the branch and the folder. Never create, change or name a branch, and never ask another agent to.` | x | x | x | |
| `- Two tasks at the same time never change the same files.` | x | x | | |
| `- After task_plan, say in one sentence what you started and end your turn. The program starts each task, checks it, reviews it and merges it. You are woken when all of them ended, or at once when one asks, fails or is blocked. Never ask for their state in a loop.` | x | x | | |
| `- When you are woken you receive one line for each task. Open a report with task_read only when the line is not enough. Then add tasks, or say what was done, how it was verified and what is left.` | x | x | | |
| `- Agents under you: <the list>.` | x | x | | |
| `- Never commit to, merge into, reset or push these branches: <protected branches>.` | x | x | x | |

The lines of the reviewer come in slice 10. Where `values.team` or `values.title` are not in the edited text, nothing is added: the request has the title.
`{team}` is `hierarchies.get(teamId).name`; `{title}` the title of the task, or of the main task for the lead; `{workspace}` the title of the workspace; `{baseBranch}` stays as written until slice 8 gives it. `position` is `lead` for a conversation with `orchestration`; for an agent on a task, `positionOf(agent)`, and `middle` when that answers `lead`. `place` is `instructionsOf(agent)`. The protected branches come from `settings()`; an empty list leaves the line out. The status line is asked by `promptOf`, as slice 3 does, and stays there.
A task with no team: `position: "worker"`, no phase, no place, no rules.

**The skills of the phases.**
- `TaskFlowService.skillsOf(sessionId, ...args): Promise<readonly string[]>`: for a conversation with `orchestration`, or of a task with a team, the skills of `phasesOf(position)`, each once; else `[]`. A failure answers `[]` with a `log.warn`.
- `AgentProfileService.useTeamSkills(source: (sessionId: string, ...args: MaybeContextualArg<any>) => Promise<readonly string[]>): () => void`, one at a time, given in `module.ts`. In `skillsForSession`, an agent with no list still answers `undefined`; one with a list answers its list and the ones of the source. Every reader (`chosenSkills.ts`: the catalogue, the tool `skill`, `/name`) goes on asking that method, and none changes.
- the listener: with `skillsOf` not empty and no tool named `skill` in `assembly.tools`, it adds the definition of the registry of tools, or an agent whose list of tools leaves `skill` out could not load them.
- a name that the registry `harness-skills` does not have (`catalog()`) is left out of the text, with one `log.warn` for each team and name: `The skill "<name>" of the team "<team>" is not installed`.

**A lost team.** `rulesOf` throws for a team that is gone. One private `rulesFor(task, ...args)` in the flow calls it; on its `404`, `next()`, the start and the end of a run settle the task to `blocked`, `waiting: { on: "person", who: "person", why: "The team of this task was deleted" }`, and the turn of the listener goes on with no text and no `task_*` tool. Nothing of a team is read by another way.

**A team at work.** `AgentHierarchyService.useInUse(check: (teamId: string, ...args: MaybeContextualArg<any>) => Promise<TeamAtWork | undefined>): () => void`, with `interface TeamAtWork { title: string; leadAgentId: string; agents: readonly string[] }`, given in `module.ts` from the flow: the title of the first open main task of the team, its lead, and the agents of its open tasks. `remove` (542), `update` (443) when it changes the main agent, and `removeNode` (759) and `updateNode` (643) when the agent of the place is in `agents` and leaves it, throw `HierarchyError` `409`: `The team is at work on "<title>". Finish or cancel it first.`. Every other change of the team is allowed: the next step reads the new rules.

## What waits for slice 5W

Slice 5W makes the wake. Between the two:
- the subtasks start by their needs, and a `done` one waits for the person, as slice 3 left it, also with `approveSubtasks: "reviewer"`;
- the main task stays `in_progress`, and nobody wakes the lead;
- `task_message` and `POST /tasks/:id/message` store the row, as slice 3 does, and the answer is `when it starts` for a task that never ran and `when its turn ends` for any other; 5W delivers it;
- `start` (with or without `force`), `retry` and `move` to `in_progress` of the main task of a lead (the `sessionId` of a conversation with `orchestration`, no `runId`) are refused with `409` "The lead works on this task: write to it in its conversation": `start` would open a second lead. 5W puts a message to the lead in the place of this refusal.

## Decisions already taken

- `next()` still chooses in one queue for everybody; the number at once is counted by requester, or by workspace for the tasks with none.
- The person may edit the instructions of the three positions; the fixed lines are not on the screen, and its help says what they do.
- The lead has no folder of its own and writes nothing: a small change is one subtask.
- One orchestration has one open main task at a time; a new request after it is done makes another.
- `lastActivityAt` of `task_list` is the `ts` of the last event of the conversation of the task.

## Tests first

`tests/integration/core/task/task-plan.test.ts`: "stores the main task and its subtasks, or nothing"; "refuses an agent that is not under the caller and names who is"; "refuses to give work to who waits for it"; "refuses a circle"; "a title still open is answered, not created again"; "a session with no team is refused"; "two calls at once make one main task"; "three open orchestrations do not hold the cards of a person"; "a task is not started before its needs are stored"; "a conversation with no team, or of another team, cannot read, tell or cancel a task".
`task-plan.test.ts` (add): "a team at work is not deleted, and a lost one is said" (delete, change of the main agent, place taken out: `409` with the title; another change passes; then the row taken out by hand).
`tests/unit/core/task/team-text.test.ts` (new): "each position hears its own phases" (table of the four positions, by the headings); "the parts come in their order, and an empty one is left out"; "fills the known names and leaves the others"; "no protected branch, no line".
`tests/integration/server/orchestration-lead.test.ts` (boot as `agentic-run.test.ts`, mock model): "the route makes an ordinary conversation whose agent is the root", and `GET /sessions` answers it with `orchestration` (`SessionsApiService.list`, line 632, gives the stored rows by `shown`: if `shown` drops the field, add it there); "the lead gets the task tools, and no subagent or team tool"; "an ordinary conversation gets none of them"; "a fork of the conversation is not an orchestration, and a rewind is"; "with the memory plugin on, the lead still gets its tools and its text"; "an edited text keeps the fixed rules after it" (the three instructions replaced by one word: read `system` of the first request to the mock); "a skill of a phase is loaded in the conversation of the team, and only there"; "a skill that is not installed is left out and said once"; "the same request twice makes one orchestration"; "a task with a description of 20,000 characters starts, and a run with no task keeps its limit"; "a turn of a limited device cannot plan"; "every route of the orchestration asks who calls": one table over the routes of tasks that exist and `POST /orchestrations`, with `401` (a credential configured, none sent), `403` (a limited device), `404` (an id that does not exist) and `400` (a wrong body, where there is one).

## Checks

```bash
npm run build:plugins
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/server/agents-plugin.test.ts tests/unit/core/skills tests/integration/core/studio tests/integration/server/agent-call.test.ts tests/unit/core/session tests/unit/core/agent   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/session-owners.test.ts   # all pass
grep -rln 'runTurn(' src/backend/core/task   # prints nothing: the wake is of slice 5W
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`, the tools, the listener, the text and the skills of the phases); doors 7 and 9 to `STATE.md`; `PARITY.md`.

## Refused

- Any part of the wake: slice 5W.
- Letting the lead use `subagent_*`, `team_*` or a goal: a goal opens a new turn each time one ends, and the lead never rests.
- Any screen of the page: slice 6.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S5), or a block it marks as of a third party. Faults of a real run to avoid: the lead asked for the state dozens of times; it stopped agents that were working because they were silent; a tool answered an error after it had created the task.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. This slice touches the path of the first one (`AgentLoopService`, the later turns of an agent or `session-auto-resume`): run that file alone three times at the end; three passes are due.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-5.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
