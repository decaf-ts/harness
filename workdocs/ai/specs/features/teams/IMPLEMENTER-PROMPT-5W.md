# Implementer, slice 5W: the lead rests, and is woken once

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The lead spends nothing while the agents work, and is woken once, with one line for each task, when all of them ended, or at once when one needs it. An agent that divided its work rests in the same way. A message reaches who works on a task.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

0. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S5: read its "Rules for who copies" too.
1. `workdocs/ai/specs/features/teams/plan.md`: criteria 35, 36, 37, 39, 40, 123, 184 and 187, and "States of a task". `IMPLEMENTER-PROMPT-5.md`, parts 1 to 3: what is there now, and "What waits for slice 5W".
2. `src/backend/core/task/TaskFlowService.ts` and `src/backend/core/agentic/AgenticRunService.ts` (`continueRun`).
3. How a message with a fixed id is delivered once: `src/backend/core/schedule/ScheduleService.ts`, `completeDelivery` (from 735) and `runScheduledTurn` (829). When a turn is really over: `src/backend/core/goal/GoalRoundDriverService.ts`, lines 125 to 165.

"Part 3" below is the one of slice 5, the listener `teamTurn.ts`.

## Part 4: the wake

In `TaskFlowService`, with the delivery in **`src/backend/core/task/wake.ts`** (new).

**The end of a run, changed** (`ended`, slice 3). After the row `report` is stored, and before the status line, in this order:
1. messages of the thread wait for the agent (below) → `tell` them, and read no status line;
2. the run ended with `done` and the task has a subtask that is not `done` nor `cancelled` → the task stays `in_progress` and its agent rests until its wake; read no status line;
3. else the status line, as in slice 3, and `done` calls the private **`finished(task, report)`**, the one way on after a `done`, of an agent or of the lead: `in_review`, waiting for the person, as slice 3 writes it. Then, for a task with a `requesterSessionId` whose team has `approveSubtasks: "reviewer"`, the program approves it at once, because this slice has no checks and no reviewer (slices 9 and 10 put them before this step). With `person` it waits.
   `approve` becomes a public method that enters the queue of the task and a private `approveNow` that does not; `finished` calls the private one.
4. `question`, for a task with a `requesterSessionId`: `in_review`, `waiting: { on: "agent", who: <agent of the requester>, why: reason }`, and a notice. The requester answers with `task_message`.

**The notice and the wake**
0. `wake`, `next()` and the listeners of the flow run inside `runWithDeviceOrigin(false, ...)` (`src/backend/core/context/device-origin.ts`): the wake is of the program, also when the turn that ended before it was of a device.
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
9. **The end of the main task.** The lead does not work (item 5), its main task is `in_progress`, has at least one subtask, none is open and no notice is `due`: read the last `turn/end` of its log. `status: "done"` → `finished(task, <text of the last assistant message>)`, whatever its last line, with the id of the row `report-<turnId>`, so that it counts once. `failed` → `blocked`, waiting for the person, "The lead stopped: <message>". `cancelled` → `blocked`, waiting for the person, "Stopped from its conversation"; while the server closes (`sessions.isClosing()`), nothing. All of it is read from what is stored, so it holds after a restart. **The person goes on**: a turn of the lead that begins with a message of the person (a `user/message` with no `source`, on `SESSION_EVENT_CHANNEL`), while its main task is `blocked` with `waiting.on` `person`, settles that task to `in_progress` with no waiting, so its end counts. One that waits for the budget, for a deleted team, or that has an open question stays as it is.
10. **`tell(task, text, messageId)`**, in the flow, where the id is **always** `task-message-<id of the last row it tells>`, whatever the kind of the row (a message, a finding, a failed check, an answer): the one way the program says something to who works on a task; every later slice uses it. It enters the queue of the task; a rule that is already in that queue calls the private `tellNow`.
   - the task has a run (`runId`): `runs.continueRun`;
   - it is the main task of a lead (`sessionId`, no `runId`): a turn of the lead by this file, with `The task "<title>" needs more work:`, the text, and `Add a subtask that solves it with task_plan.`. The lead changes no file: the correction is a new subtask.

   In both the task goes to `in_progress`, unless the caller says another status. `tell`, and the wake of an agent on a task, take a new holder `flow-<uuid>` in the same `settle` that puts the task `in_progress`: `continueTask` and a new try do nothing without one. `ended` frees it when it settles what comes next, or when the agent rests; the question for the missing status line and a new try keep it.
   `task_plan` of a lead takes its main task that is not `done` nor `cancelled`; one that is `in_review` or `blocked` goes back to `in_progress`.

**The main task never gets a second lead.** It has no `runId`, so `start` would open a new conversation for it. For a task with the `sessionId` of a conversation with `orchestration` and no `runId`, `start` (with or without `force`), `retry` and `move` to `in_progress` never call `runs.start`: they call `tell` with `The person asks you to go on with this task.`. `cancel` of it also stops the turn of the lead: `sessions.cancelRunningTurns(sessionId, "task cancelled")`.

**A message to a task**, `task_message` and `POST /tasks/:id/message`: store the row, then `tell` with the text when the task ran before, is open and its agent does not work. Else the row waits: `ended` tells all the waiting ones in one message, and `promptOf` adds them for a task that never ran. The id of the message is `task-message-<id of its last row>`: the rows after the last such id in the log are the ones that wait, also after a restart. A `BUSY` leaves the row waiting. A cancelled task delivers nothing.

`src/backend/server/module.ts` and `bootstrap.ts`: give the flow `agents`, `hierarchies`, `profiles` and `bus`. In `src/backend/plugins/builtin/base.bundle.ts`, beside `registerTeamTools`, register the tools and the listener of part 3; they get the flow with `Service.get("harness-task-flow")` at each call, because it is initialized later.

## Part 5: the notice in the chat

`plugins/chat/src/ui/services/turn-trigger.controller.ts`: `triggerTitleKey("task")` → `message.trigger.task`; `triggerIcon("task")` → `sitemap`, added to the names and to `chatIconGlyphs` in `plugins/chat/src/ui/components/icon/theme.ts` as `target` is, or the icon drawn is `info`. Texts in `src/frontend/src/assets/i18n`, beside `message.trigger.goal`: en "Report of the team", pt "Relatório da equipe". Nothing else of the chat changes: `source.kind` already makes it a notice.

## Part 6: the conversation is rewound or deleted

- **Rewind**: it makes a new session and archives the old one (`SessionLogService`, about lines 1493 to 1560). After the new one exists, `TaskFlowService.moveRequester(from, to)`: every task with `sessionId` or `requesterSessionId` equal to `from` that is not ended, **or whose notice is `due`**, takes `to`; then `wake(to)`. It runs in the queue of the wake of `from`. The caller is `plugins/rewind/src/backend/services/RewindService.ts` (`forkBeforeMessage`, line 238): right after it, get the flow with `Service.get("harness-task-flow")` inside a `try`, never from the session service.
- **Delete for good**: the bus event `workspace/session-deleted` (`WORKSPACE_SESSION_DELETED_CHANNEL`, `src/backend/core/workspace/WorkspaceRegistry.ts`, line 121; the example of a listener is `plugins/session-auto-resume/src/bundle.ts`, line 88): the open tasks of that conversation, and the ones below, are cancelled by the flow; the cards and their threads stay.
- **Archive by age**: `SessionAutoArchiveService` (`src/backend/core/session/SessionAutoArchiveService.ts`) gains `useKeep(keep: (sessionId: string, ...args: MaybeContextualArg<any>) => Promise<boolean>): () => void`; `archiveOld` passes over a conversation when it answers `true`. The flow answers `true` for the `sessionId` of a task that is not `done` nor `cancelled`. Given in `bootstrap.ts`, where that service starts.
- **Archive**: the tasks go on. Today they would not: the conversation of a task is a delegated one, so with one at work the archive is refused or stops it, and under an archived parent each later step is rejected. A rewind archives too. In `src/backend/core/session/archiveAdmission.ts`, `buildDescendantIndex` and `archivedAncestor` stop at a conversation with `taskId`: it is no running descendant, and an archived ancestor does not reject its steps. A wake is delivered to an archived lead also; a schedule refuses one (`assertNotArchived`): do not copy that.

## Decisions already taken

- The lead has no folder of its own and writes nothing: a correction of the main task is a new subtask.
- One wake for each requester at a time; what ended meanwhile goes in the same message.

## Tests first

`tests/integration/core/task/task-wake.test.ts` (new; fake `runs` and `agents` that record what they receive): "three tasks that end one after the other make one wake with three lines"; "a blocked one wakes at once and says how many still work"; "a turn that runs holds the wake, and what ends meanwhile goes in it"; "the same wake is delivered once, also when the service starts again"; "the text of a report is never in the wake"; "with nothing open, the main task waits for the person"; "a failure tells who the place says"; "one blocked and already told, two that finish after it: one more wake, when the last ends"; "a start that fails tells the requester"; "tell reaches the lead by a turn and an agent by its run"; "an agent that divided its work rests, with no status line asked"; "a question wakes at once"; "cancelling the task above wakes nobody"; "a turn of the lead that failed does not finish the main task"; "starting the main task tells the lead and makes no run"; "two messages at once reach the agent once each"; "a message to a task that never ran is in its first request"; "the person writes to a lead that failed, and the main task ends"; "an agent that went on after a message and forgets its status line is asked for it"; "one that fails after a finding is tried again".
`tests/integration/server/orchestration-lead.test.ts` (add; real run service, mock model): "a full turn: plan, two agents work, one wake, and the main task waits for the person", with the number of model calls of the lead equal to 3 (plan, its answer after the tool, the wake); "deleting the conversation cancels its open tasks and keeps the cards"; "archiving the lead leaves the agents of its tasks at work"; "an old conversation with open tasks is not archived by itself" (`archiveOld` with a moment 40 days ahead); "a rewound lead is woken by the tasks at work"; "a wake after a turn of a limited device may plan". The test of slice 5 that asks `409` for starting the main task leaves, with "starting the main task tells the lead and makes no run" in its place.
`plugins/chat/src/ui/services/turn-trigger.controller.spec.ts` (exists; add): "names the report of the team".

## Checks

```bash
npm run build:plugins
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/core/studio tests/integration/server/agent-call.test.ts tests/unit/core/session tests/unit/core/subagent/archive-admission.test.ts tests/unit/core/schedule/archive-admission.test.ts tests/unit/core/agent   # all pass
npm run test:frontend -- '../../../plugins/chat/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/session-owners.test.ts   # all pass
grep -rnE 'setInterval|while \(true\)' src/backend/core/task   # prints nothing
grep -rln 'runTurn(' src/backend/core/task   # prints only src/backend/core/task/wake.ts
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`: the wake, what is not archived by age); README of the chat, the notice; `PARITY.md`.

## Refused

- Sending the text of a report to the lead by itself.
- One wake for each task that ends.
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
3. Write `workdocs/ai/reports/REPORT-teams-5W.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
