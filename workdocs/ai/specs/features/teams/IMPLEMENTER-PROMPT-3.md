# Implementer, slice 3: a task runs on its agent, reports and goes on

> Delivered. This page is the record of what was asked then, and it is not run again. What holds today about the screens, the code to take and the numbers of the slices is in `plan.md` and `SCREENS.md`. One slip of it is corrected by slice 4B.

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 2 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person drags a card with an agent to "In progress": the agent works in a conversation of its own; its last line says how it ended; the program moves the card and starts the tasks that were waiting. No model is called to decide any of this.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: "Shape", "States of a task", doors 2, 3, 7 and 8.
2. `src/backend/core/agentic/AgenticRunService.ts`: `start` (562), `cancel` (746), `streamFrom` (898), `execute` (972), `runAgent` (1030), `finish` (1561), `viewOfState` (1614), `loadRun` (1633). `types.ts`, `errors.ts` and `events.ts` beside it.
3. `src/backend/core/schedule/ScheduleService.ts`, `runScheduledTurn` (829): how a message with a fixed id is delivered once.
4. `src/backend/server/bootstrap.ts`, the block that starts with `const updateSources`.

## Part 1: a run that belongs to a task (door 3)

**`src/backend/core/agentic/types.ts`**, `AgenticRunRequest` gains:

```ts
  /** Task the run works on. Such a run takes no limit of steps, tokens or children of the team run, and offers no child agent. */
  taskId?: string;
  /** Conversation that asked: the new one is its child, never wider than it, and never listed. */
  parentSessionId?: string;
  /** Text of the place of the agent in its team. */
  placeInstructions?: string;
```

`AgenticRunView` gains `content?: string` (the last text of the root agent), `taskId?: string` and `turn: number`: 1 for the start, plus 1 for each `agentic/run-continue`. `turn` says which end a view speaks of, because every turn of a run has the same `runId`.

**`AgenticRunService.start`**, only when `taskId` is given:
- skip `loadHierarchy`; `rootRuntime = await this.profiles.runtimeForRun(rootAgentId, request.placeInstructions, ...args)`;
- `createSession` gets also `origin: "agentic"`, `taskId`, and `parentSessionId` when there is one;
- the state keeps `taskId`, and the data of the event `agentic/run-start` has it too; `loadRun` reads it from there. `resolveChildren` answers `[]`;
- in `runAgent` the options are `{ agentId, runId, taskId, signal, projectId?, systemPrompt }` and **not** `maxSteps`, `toolLimits`, `maxTokens` or `wrapClient`. The model of the agent goes as today. The usage of the turn (`turn.usage`) is added to `state.usage` with `addUsage`.

Without `taskId` nothing changes: the tests that exist prove it.

**`continueRun`**, new:

```ts
/** Another turn in the conversation of a run of a task that ended or was cut. */
continueRun(runId: string, input: { prompt: string; messageId: string; source: { kind: "task"; taskId: string } }, ...args): Promise<AgenticRunView>
```
- one continuation of a run at a time: a private `Set<string>` of the run ids being continued. The test of the set and of the active map, and the entry in the set, are done before the first `await`; the id leaves the set when the turn is in the active map or the call failed. The message id is read from the log after that;
- a run that is active, or in that set → `AgenticRunError("...", "BUSY")`; add the code `BUSY` with status `409` in `errors.ts`;
- a run without `taskId` in its start event → `INVALID_REQUEST`;
- rebuild the state from the session: `AgentProfileService.runtimeOfSession(session)`; append the durable event `agentic/run-continue` (`{ runId, startedAt }`), a new constant `AGENTIC_RUN_CONTINUE_EVENT` registered in `events.ts`; then run the turn with `{ content: prompt, id: messageId, message: { id: messageId, role: "user", content: prompt, source } }`; it returns at once, as `start` without `wait`;
- when the message id is already in the log, run nothing and answer the present view.

**`loadRun` and `streamFrom`:** the end of a run is the last `agentic/run-end` after the last `agentic/run-continue`. In `streamFrom`, an end that has a later continue in the replay does not finish the stream.

**`onRunEnd(listener: (view: AgenticRunView) => void): () => void`**, called at the end of `finish` for every run, after the active run left the map.

**`src/shared/session/models.ts`**, `Session`: `@prop() @column() taskId?: string;` with the comment "Task whose agent works in this conversation". `CreateSessionInput` and `persistSession` in `src/backend/core/session/SessionLogService.ts` carry it. `forkSession` does not copy it.

**The Stop of the conversation that asked does not stop the tasks**: in `cancelDelegatedTurns` of the same service (line 1740) a running conversation with `taskId`, or below one that has it, is passed over. A task stops by Cancel, on its card. The other delegated conversations stop as today.

## Part 2: the status line (door 8)

**`src/backend/core/task/statusLine.ts`** (new):

```ts
export type TaskEnding =
  | { status: "done"; report: string }
  | { status: "blocked" | "question"; reason: string; report: string }
  | { status: "missing"; report: string };
export function readStatusLine(text: string): TaskEnding
```
It takes the last line that is not empty, without `*`, backticks and `>` around it, and matches `/^STATUS:\s*(DONE|BLOCKED|QUESTION)\b\s*(?:[-–—:]\s*(.*))?$/i`. `BLOCKED` or `QUESTION` with no reason is `missing`. `report` is the whole text.

## Part 3: `TaskFlowService` (door 2)

**`src/backend/core/task/TaskFlowService.ts`** (new), `@service("harness-task-flow")`, `extends Service`:

```ts
export interface TaskFlowDependencies {
  tasks: TaskService;
  runs: Pick<AgenticRunService, "start" | "continueRun" | "cancel" | "get" | "onRunEnd">;
  profiles: Pick<AgentProfileService, "getStored">;
  sessions: SessionLogService;
}
/** `by` is `person`, `program`, or the id of an agent profile. */
export interface TaskOrder { by: string; approve?: () => Promise<unknown> }

initialize(deps: TaskFlowDependencies, ...args): () => void
start(taskId: string, order: TaskOrder & { force?: boolean }, ...args): Promise<TaskView>
move(taskId: string, status: TaskStatus, order: TaskOrder, ...args): Promise<TaskView>
cancel(taskId: string, order: TaskOrder & { reason?: string }, ...args): Promise<TaskView>
retry(taskId: string, order: TaskOrder, ...args): Promise<TaskView>
approve(taskId: string, order: TaskOrder & { note?: string }, ...args): Promise<TaskView>
```

**One queue for each task.** `start`, `ended`, `failed`, `cancel`, `retry` and `approve` of the same task run one after the other: a private `Map<string, Promise<void>>` by task id, removed when it is empty. The reason: a short run can end before `start` stored its `runId`; its end waits in the queue, finds the `runId` stored, and is never taken for the end of an old run. So that nothing waits for itself:
- the listener given to `onRunEnd` returns at once (`void this.follow(...)`), and `ended` enters the queue there;
- `runs.start` and `runs.continueRun` are called without `wait`;
- `next()` runs outside the queue of the task that ended, and each task it starts enters its own queue;
- a rule that starts the same task from inside the queue (`retry`, and `move` to `in_progress`) calls the private `startNow`, which has no queue. Only the public methods enter the queue, and none awaits another public one of the same task;
- `next()` has a queue of its own for each requester (the key is `requesterSessionId`, or an empty text): counting what runs, choosing, and waiting for the `claim` of each chosen task are one step in it, so two tasks that end together never start more than three.
A server that stops between `claim` and the storing of `runId` leaves a task with a `holder` and no new run: slice 13 finds it. Do nothing for it here.

Rules. Each one is one private method with that name:

1. **`start`**: no `agentProfileId` → `TaskTransitionError` "Choose an agent first". Open needs → `TaskTransitionError` "Waits for: <titles>". It takes the task with `tasks.claim(id, { holder: <new id>, from: ["backlog", "todo", "blocked", "in_review"] })`; who loses gets the `409` and does nothing more. With no run yet: `runs.start({ taskId, rootAgentId, prompt, label: title, workspaceId, parentSessionId: requesterSessionId, projectId, approve })`. With a run: `runs.continueRun`. With `force`: first cancel the run if it is active, `settle` with `holder`, `runId` and `sessionId` `null` (and `status: "todo"` when it was `in_progress`), and then start as with no run; the end of the old run is ignored, for it is not the present one. Then `settle` with `runId`, `sessionId`, `status: "in_progress"`. If the start throws: a `warning` in the thread with the reason, then
   - ordered by a person (`by: "person"`): `settle` back to the status it had, and throw, so that he sees it;
   - ordered by the program or by an agent: `settle` to `blocked`, `waiting: { on: "person", who: "person", why: "It could not start: <reason>" }`, and do not throw. A task that was in `backlog` is settled to `todo` first, because the table of transitions has no step from `backlog` to `blocked`. A task that failed to start never stays `todo` in silence.

   **The mode of the agent.** `AgenticRunService.start` already asks `approveAgentStart(mode, approve)`, which asks nothing without `approve`. A start by the program for a task **with** a `requesterSessionId` gives no `approve`: the conversation is a child, never wider than the one that asked. A start by the program for a task **without** one (its card was made by a person) gives `approve: async () => { throw new TaskTransitionError("This agent has a wider mode: start it yourself") }`, so an agent wider than the default waits for the person, by the rule above.
2. **`promptOf`**: title, description, criteria as a list, needs that are done with their last status line, and then exactly:
   ```
   Work only on this task. When you stop, write a full report: what you did, how you verified it, what is left. End with one line, the last one:
   STATUS: DONE
   STATUS: BLOCKED - <who or what unblocks it, and why>
   STATUS: QUESTION - <what you need to know>
   ```
3. **`ended(view)`** (from `onRunEnd`; ignores a run without `taskId`, and one that is not the present run of its task). An end counts once: when the thread already has the row `report-<runId>-<view.turn>`, or `view.turn` is lower than the `turn` that `runs.get(runId)` answers now, do nothing. Else store the text as `report` in the thread with that id, free the holder, and read the status line only when `view.status` is `done`:
   - `done` → `in_review`, `waiting: { on: "person", who: "person", why: "Ready for approval" }`, `attempts: 0`;
   - `blocked` → `blocked`, `waiting: { on: "external", who: "person", why: reason }`;
   - `question` → `in_review`, `waiting: { on: "person", who: "person", why: reason }` (slice 12 makes it a real question);
   - `missing` → once for each run, `continueRun` with "Your report has no status line. Do no more work. Repeat only the last line: STATUS: DONE, STATUS: BLOCKED - <reason> or STATUS: QUESTION - <reason>."; the second time it counts as a failure;
   - `error` → `failed`;
   - `cancelled` by the flow itself → nothing more;
   - `cancelled` while the server closes (`sessions.isClosing()`) → nothing: the task stays `in_progress` with its run, and slice 13 continues it;
   - any other `cancelled` (somebody stopped that conversation) → `blocked`, `waiting: { on: "person", who: "person", why: "Stopped from its conversation" }`. It is not a failure and is not tried again by itself.
4. **`failed(task, why)`**: `attempts + 1`; below 3, `continueRun` with "The last run stopped: <why>. Check what is already done, do not repeat it, and go on."; at 3, `blocked` with `waiting: { on: "person", who: "person", why: "Failed 3 times: <why>" }`.
5. **`next()`**: after a task became `done` or was cancelled: every task `todo`, with an agent, with at least one need and all of them `done`, is started by the program, by priority (critical first) and then the oldest, while less than 3 tasks of the same requester run (slice 5 reads the number from the team). A cancelled need: `settle` to `blocked`, `waiting: { on: "task", who: <id of the need>, why: "<title> was cancelled" }`. Never use `graph().order`: its edges point from the task to its need.
   A task **with no need** is started only by a person or by the lead (slice 5), never by `next()`.
6. **`move`**: to `in_progress` → `start`; to `done` from `in_review` → `approve`; to `cancelled` → `cancel`; any other → `tasks.transition`.
7. **`cancel`**: cancels the run (`runs.cancel`), then the open tasks below it, the deepest first, and then `next()`, so that each task that needed a cancelled one becomes `blocked` as rule 5 says. Nothing queued starts it again: a cancelled task is never claimed.
8. **`retry`**: only from `blocked` or `in_review` with no holder; `attempts: 0`, then `start`.
9. **`approve`**: only from `in_review`; `tasks.transition(id, "done")`, a `status` row in the thread with who approved, then `next()`.

Work that follows a run is started with `void this.follow(...)`, which logs a failure with `log.error` and never rejects unhandled.

Wire it in `src/backend/server/bootstrap.ts` right after the update sources: `Service.get<TaskFlowService>("harness-task-flow").initialize({...})`, undone with the others at close.

**`TaskRoutingService`**: `TaskRoutingDependencies` gains `flow?: Pick<TaskFlowService, "start">`; `routeToAgent` with a flow: validate the agent as today, `tasks.setRoute` with the agent, then `flow.start`; answer the same `TaskRouteView`. When the task had a workflow, another agent, or `force` was asked, `setRoute` gives `workflowId: null` and the start is made with `force: true`, so that the run of the old route is never continued as one of the agent. The same agent without `force` answers `linked`, as today. `wait: true` keeps the old path. `src/backend/server/module.ts` (line 408) gives it `tryService("harness-task-flow")`.

**Routes**, `tasks.controller.ts`: `POST :id/start` `{ force? }`, `POST :id/cancel` `{ reason? }`, `POST :id/retry`, `POST :id/approve` `{ note? }`, each with `approve: personCheck(headers)` as `route` has; `POST :id/transition` calls `flow.move`. `PATCH :id` with a `status` different from the present one does the same: the controller calls `flow.move` for the status (with the test of the limited device below) and never gives `status` to `tasks.update`. None in `device-routes.ts`; `transition` there stays, and a limited device that asks for `in_progress`, `done` or `cancelled`, by `transition` or by `PATCH`, gets `403`: use `assertAgentsComputerOnly` of `plugins/agents/src/backend/contracts.ts` as the example of the test of the visitor, written in the controller with the same helpers (`remoteVisitorOf`, `remoteVisitorIsLimited` of `@decaf-ts/harness-plugin-sdk/shared`).

## Part 4: the board

`plugins/core/src/ui/api/harness-api.service.ts`: `startTask(id, approval?)`, `cancelTask(id, reason?)`, `retryTask(id)`, `approveTask(id, note?)`, with `approvalOptions` as `routeTask`.

| Part of the screen | Component that exists | Inputs |
| --- | --- | --- |
| mark "waits for" on the card, after the state | `ngx-decaf-badge` | `[content]`, `color`, `size="small"`, `data-testid="board-card-waiting"` |
| the same with its reason, under the title of the drawer | `ngx-decaf-badge` and the slot `theme.drawerText` | `data-testid="board-drawer-waiting"` |
| actions of the drawer, the row `theme.drawerActions`, **aligned to the right**, main action last | `ngx-decaf-button` as the ones there | `data-testid="board-action-<name>"`, `[disabled]`, `(clickEvent)` |
| question before cancelling | `presentModalConfirm` of the library | see `workdocs/ai/skills/harness-ui-components/references/menus-and-dialogs.md` |

`harness-board-page.component.ts`:
- `transition(task, "in_progress")` asks `startTask`, with the same approval question as `submitRoute`; every other status asks `transitionTask` as today.
- `NEXT_ACTIONS.in_review` uses `approveTask`; `blocked` uses `retryTask`; Cancel (`board-action-cancel`) shows in every open status.
- A tool approval that waits: `TaskView` gets `approvalWaiting?: boolean`, filled by the controllers of the board and of the tasks: true only when the task has a `sessionId` and `InteractionService.answerable(task.sessionId)` has one with `kind === "approval"` (with no `sessionId` that method answers the ones of every conversation, and it also answers questions); the card then shows `harness.board.waiting.approval`. The board is told when it changes: `BoardSource` also takes the `SseBridgeService` in its constructor and subscribes to `noticeStream()`, as `src/backend/server/updates/NoticeSource.ts` does (lines 19 and 38); it tells the board only for a notice whose `type` is `session-live`.

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.waiting.person` | Waits for you | Espera por você |
| `harness.board.waiting.agent` | Waits for an agent | Espera por um agente |
| `harness.board.waiting.reviewer` | Waits for the reviewer | Espera pelo revisor |
| `harness.board.waiting.task` | Waits for a task | Espera por uma tarefa |
| `harness.board.waiting.checks` | Checks are running | As verificações estão em curso |
| `harness.board.waiting.folder` | Waits for the folder | Espera pela pasta |
| `harness.board.waiting.budget` | Budget reached | Orçamento atingido |
| `harness.board.waiting.external` | Blocked | Bloqueada |
| `harness.board.waiting.approval` | Waits for your approval | Espera pela sua aprovação |
| `harness.board.action.approve` | Approve | Aprovar |
| `harness.board.action.retry` | Try again | Tentar de novo |
| `harness.board.action.cancel` | Cancel task | Cancelar tarefa |
| `harness.board.cancel.question` | Cancel this task? Its agent stops, and the open tasks below it are cancelled too. | Cancelar esta tarefa? O agente para, e as tarefas abertas abaixo dela também são canceladas. |

## Decisions already taken

- A card started by a person with nobody above it wakes nobody.
- The message that continues a run is a turn of the program: `source.kind` is `task`.
- The number of tasks at once is the constant 3 in `TaskFlowService` until slice 5 reads the team.

## Tests first

`tests/unit/core/task/status-line.test.ts`: a table: done; blocked with reason; question; in bold; in backticks; lower case; a line after it (missing); no reason (missing); empty text (missing).
`tests/integration/core/task/task-flow.test.ts` (new): real `TaskService` on RAM, a fake `runs` that records calls and ends a run when told. "starts once when asked twice at the same time"; "done goes to review with the report in the thread"; "blocked keeps the reason and who"; "asks once for the status line, then counts a failure"; "tries again twice and stops at the third failure"; "starts what waited when the last need is done, by priority and age, three at a time"; "a cancelled need blocks and names it"; "cancel stops the run and the open tasks below, and they never start again"; "the end of an older run changes nothing"; "the same end delivered twice counts once, also after a continue"; "retry does not wait for itself" (less than 2 s); "two needs that end together start three tasks and no more"; "a task of a workflow given to an agent starts a new run"; "a run that ends before `start` stored its id still finishes its task" (the fake ends the run inside `runs.start`, before it answers); "a start by the program that fails is blocked with the reason, and one by a person throws and goes back"; "the program does not start a card of a person whose agent is wider than the default"; "no agent and open needs are refused with their reason"; "a run stopped from its conversation waits for the person and is not tried again"; "a run cut by the closing server is left as it is".
`tests/integration/core/studio/task-run.test.ts` (new; boot as `agentic-run.test.ts`): "a run of a task takes no limit of steps", with an agent whose mock answers call a tool 9 times; "its conversation has origin agentic, its task and its parent, and is not wider than it"; "continues in the same conversation, and the same message id runs once"; "two continues at the same time: one runs, the other gets 409"; "a run read again after a restart still has its task and its turn"; "the stream of a continued run ends at the last end"; "a cost row has the task"; "the stop of the parent leaves the conversation of a task running, and stops an ordinary subagent".
`tests/integration/server/orchestration-board.test.ts` (exists; add): "a limited device cannot start, finish or cancel by transition nor by PATCH"; "a change of status by PATCH goes through the flow". Copy how `grep -rln "limited" tests/integration/server` signs a device in.
`harness-board-page.component.spec.ts` (add): "dragging to In progress asks to start and shows the refusal"; "shows for whom a card waits"; "asks before cancelling".

## Checks

```bash
npx vitest run tests/unit/core/task tests/integration/core/task tests/integration/core/studio tests/unit/core/agentic tests/integration/server/orchestration-board.test.ts   # all pass, the ones that existed included
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/session-owners.test.ts   # all pass
grep -rn "setInterval" src/backend/core/task   # prints nothing
grep -rn "runTurn(" src/backend/core/task   # prints nothing: runs go through AgenticRunService
grep -nE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md`: `task/` and `agentic/`; README of the board page; doors 2, 3 and 8 to `STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- Running a turn from `TaskFlowService` directly: `AgenticRunService` starts and continues.
- Raising the limits of the settings of the team run: a run of a task does not read them.
- Worktrees, checks, review and wakes: later slices. Leave no empty method for them.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference. Read it to learn the behaviour, then write ours. Behaviour worth knowing: a worker that only stops writing is not done; its last line says it.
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
3. Write `workdocs/ai/reports/REPORT-teams-3.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
