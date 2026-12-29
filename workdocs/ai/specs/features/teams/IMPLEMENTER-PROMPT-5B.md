# Implementer, slice 5B: a person stops an agent

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5W is approved and merged in your base. `workdocs/ai/reports/TEAMS-CODE-MAP.md` is there. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person stops an agent, and it stays stopped until he writes to it: nothing that was queued, and nothing that arrives, starts it. When he writes, his text is read first and the rest after it. The lead can stop an agent too, and that holds nothing. A stop is never a cancel.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S5B. The test file it names is the list of the cases.
2. `plan.md`: "Three ways to end a turn, and what each one leaves", criteria 125 to 129 and 188, doors 1, 2 and 9.
3. `src/backend/core/task/TaskFlowService.ts`: `ended`, `tell`, `tellNow`, `message`, `retry`, `cancelRun` and `cancelledByFlow`; `wake.ts`; `src/backend/core/tools/builtin/task.tools.ts`.
4. `src/backend/core/task/TaskService.ts`: `TaskSettlePatch`, `settle`, `view`.

## What is stored (door 1)

`Task` gains `@prop() stoppedBy?: "person" | "agent";` ("Who stopped the agent last, while nothing started it again"), in `TaskView`, in `TaskSettlePatch` (`null` clears) and in `TaskView` of `plugins/core/src/ui/api/types.ts`. `TaskView` also gains `held?: number`, **not stored**: how many messages wait for the agent of a task with `stoppedBy: "person"`. `TaskFlowService.heldOf(taskId): Promise<number>` counts them, and the controllers of the board and of the tasks fill it in the same function that fills `approvalWaiting`, only for the tasks that have `stoppedBy`.

**What waits** is what slice 5W already says: the rows after the last one whose id is in a `task-message-<id>` of the log. In this slice the kinds that wait are `message`, `verdict`, `check` and `answer`, when they were said for the agent and were not told. So that a restart finds them, `tellNow` that does not deliver leaves in the thread a row `status` with `facts: { held: <id of the row> }`; a row is told once, whatever says it: every `tell` has the id `task-message-<id of the last row it tells>` (slice 5W), and an earlier row that was not told and has a `held` row after it also waits, though a later one was told.

## The stop

**`TaskFlowService.stop(taskId, order: TaskOrder & { reason?: string }, ...args): Promise<TaskView>`**, in the queue of the task:
1. The run of the agent (`runId`) is not active → `TaskTransitionError` "Nothing of this task is running". A review, a setup or checks at work are not the agent: the same refusal, and Cancel is the way.
2. `cancelRun(runId, reason)`; then one `settle`: `status: "blocked"`, `holder: null`, `attempts` as it is, and
   - `order.by === "person"` → `stoppedBy: "person"`, `waiting: { on: "person", who: "person", why: "Stopped by the person", messageId: <the one that was there, if any> }`, **no notice**;
   - an agent → `stoppedBy: "agent"`, `waiting: { on: "agent", who: <that agent>, why: "Stopped: <reason>", messageId: <the same> }`, no notice. The `messageId` stays because it is the mark of an open question (slice 12): a stop closes no question.
3. A row `status` with who stopped it, and the reason.
4. Stopped by an agent and something waits → `tellNow` with all of it, at once.

**A stop from the conversation** (`ended`, a `cancelled` that the flow did not order and that is no close of the server) is a stop of the person: the `settle` of slice 3 with its text "Stopped from its conversation" gains `stoppedBy: "person"` and `notice` stays as it was. It gives no notice any more: in the list of slice 5W of what gives `notice: "due"`, a stop of the person is out.

**The end of a stopped run** comes to `ended` as `cancelled` by the flow: the row `report` is stored, nothing else. In `ended`, the first step of slice 5W (messages that wait) looks at `stoppedBy` before it tells anything.

## What a stopped agent hears

One rule in one place, the start of the private `tellNow`: **with `stoppedBy: "person"` and an order that is not of the person, nothing is delivered**: the row stays, `facts: { held }` is stored, and the answer is `held`. So a message of the lead, a finding of a reviewer, a failed check, an answer that is not of the person, a conflict of a merge, and the wake of an agent that divided its work all wait. `wake` asks the same before it makes a message for an agent on a task: its notices stay `due`.
`next()` never starts such a task, since it is `blocked`.

**What releases it**, always by the person: `message` with `by: "person"`, `requestChanges`, `retry`, dragging to "In progress", and, from slice 12, his answer to a question of that task. Each settles `stoppedBy: null` in the same `settle` that puts the task `in_progress`, and tells one message:
```
From the person: <his text>

This waited for you while you were stopped, in the order it was said:
- <who>: <text>
- <who>: <text>
```
`<who>` is `From <name of the agent>`, `From the reviewer`, `From the checks` or `Answer to your question`. With `retry` and with the drag there is no text of his: the first line is `The person asks you to go on.`. With nothing waiting, only the first line. Its id is `task-message-<id of the last row told>`, so a second delivery finds it in the log. A turn is one, whatever the number of messages. When the whole passes 200,000 characters, each text that waited is cut to its last 10,000, with `(cut)` before it.
The wakes that waited come at the end of that turn, as slice 5W says.

A task with `stoppedBy: "agent"` holds nothing: the next `task_message` of the one above, or of the person, starts it, and clears the field.

## What the lead has (door 9)

- New tool **`task_stop`**: `taskId`, `reason` (1 to 500). Answer `{ stopped: true }`; refused for a task that is not below the caller, in a turn that a limited device began (as the other tools that change something, slice 5), and with the text of item 1 when nothing runs. Description, literal: "Stop the agent of a task and keep the task. What you already told it goes on: it reads it at once. Look at its last activity first: silence is not a fault."
- `task_message` gains the answer `{ delivered: "held", note: "The person stopped this agent. It reads your message after the person writes to it." }`.
- `task_list` gives also `stoppedBy` and `held`, when there are.
- `task_cancel`, its description becomes: "Cancel a task for good, and the ones below it. To correct an agent, use task_message; to make it stop now, task_stop."
- A wake that is made for other tasks also has one line for each task that the person stopped since the last wake, `- <title> [<id>]: STOPPED BY THE PERSON - it waits for the person`. It makes no wake alone. A row `status` of the task with `facts: { told: true }` says that it was told.
- Fixed line of the text of the lead (`teamText.ts` of slice 5), after the one about waking: `- An agent that the person stopped waits for the person. What you tell it is kept until then. Do not cancel it for being stopped.`

`POST /tasks/:id/stop`, `personCheck(headers)`, `403` to a limited device, `409` with the text of item 1. `HarnessUiApi.stopTask(id)`. The button is drawn in slice 11.

## What a stop does not do

- It does not touch the folder, the branch, the thread, the criteria or the tasks below: those go on, and their end waits for this agent.
- It counts no failure and no round.
- It does not reach the lead: the Stop of its conversation stops its turn, as in slice 5.

## Tests first

`tests/integration/core/task/task-stop.test.ts` (new; real `TaskService` on RAM, fake `runs` and `agents` that record what they receive): "a person stops an agent and nothing queued starts it" (three messages before; a message, a finding, a failed check and a wake after); "the person writes and is read first, the rest in order"; "one turn for all that waited, and the same delivery twice counts once"; "try again releases it too"; "what the lead sees of a stop of the person"; "a stop of the lead holds nothing"; "a stop is not a cancel"; "a stop from its conversation is one of the person"; "two stops at once: one stops, the other gets 409"; "a stop that arrives with the end of the run leaves the end" (the run ends `done` before the cancel: the task goes on as done, and the stop gets 409); "an agent that divided its work and was stopped hears its wake after the person writes"; "a finding that was told is not told again at the end of the turn".
`tests/integration/core/task/task-flow.test.ts`: "a run stopped from its conversation waits for the person and is not tried again" passes unchanged.
`tests/integration/server/orchestration-lead.test.ts` (add): the row of the route in "every route of the orchestration asks who calls"; "the lead has task_stop, an agent with nobody under it has not".

## Checks

```bash
npx vitest run tests/integration/core/task tests/unit/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/server/orchestration-board.test.ts   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/own-texts.test.ts   # all pass
grep -n "stoppedBy" src/backend/core/task/wake.ts src/backend/core/task/TaskFlowService.ts   # the readers are tellNow, wake, ended, stop and the four that release
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/`); doors 1, 2 and 9 of `STATE.md` gain the field, the method and the tool; `PARITY.md`.

## Refused

- A second list of messages, or a queue in memory of what waits: the thread has it.
- A stop that tries again by itself, or a time after which it is released.
- Any screen: slice 11.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S5B), or a block it marks as of a third party. The rules you need are written in this page.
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
3. Write `workdocs/ai/reports/REPORT-teams-5B.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
