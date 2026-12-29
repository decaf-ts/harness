# Implementer, slice 13: after a restart, and when nothing moves

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 12 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The server stops in the middle and the work goes on when it returns, each thing once. A run that shows no sign of life is stopped and tried again. The card says when it last moved.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 82 to 86, 151 and 194 to 196. `src/backend/core/task/TaskFlowService.ts`, `wake.ts`, `review.ts`.
2. `plugins/session-auto-resume/src/services/SessionAutoResumeService.ts`: `handleEvent` (602), `scan` (636), `writeMarker` (907), and where its tests are: `plugins/session-auto-resume/tests/unit/session-auto-resume.service.test.ts`.
3. `src/backend/core/agentic/AgenticRunService.ts`, `loadRun`, `finish` and `cancel`: how a run cut by a restart is read.
4. `src/backend/server/bootstrap.ts`: the order of start (the bundles, the plugins, the flow, then `listen`) and of `close`.
5. `src/backend/core/agent/AgentLoopService.ts`, `closeTurns` (809): a turn cut by a close has no `turn/end`.

## What to build

### Part 1: five corrections that the recovery needs

1. **A closing server writes no end.** A close stops the turn, and `AgenticRunService.finish` still writes `agentic/run-end` with `cancelled`. In `ended`, a view that is `cancelled` while `sessions.isClosing()` returns **before** it stores the row `report` and before it frees the holder.
2. **An end can go on from the middle.** Split `ended`: what comes after the row `report` is stored becomes the private `afterReport(task, view)`, and `ended` calls it. The row `verdict` of a review takes the id `verdict-<runId>-<view.turn>`, so that the end of a review also counts once.
3. **A merge says that it began.** Before it calls `delivery.merge`, `approveNow` stores a row `status` with `facts: { step: "merge", by: <order.by> }`. `finished` and `reviewed` do not change.
4. **A long verdict is not lost.** `TaskService.say` already keeps the last 200,000 characters of a `report` (`cutReport`). The kind `verdict` takes the same rule: today it throws above 20,000, and the end of the review would be lost with it.
5. **`tellNow` writes `in_progress` before it calls `continueRun`**, and puts back the status and the waiting that were there when the call throws. A server that stops between the two leaves a task `in_progress`, which part 2 finds.

### Part 2: `TaskFlowService.recover(...args): Promise<void>`

**Who calls it.** `listen()` of the server in `bootstrap.ts`, once, after `app.listen`, not awaited (`void`, a failure goes to `log.error`). Never `bootstrapHarnessServer` itself: a command of one shot and the SDK boot the same server beside one that works, and would continue its tasks. Two servers may share one data root: `ScheduleService` gains the public `ownsData(...args): Promise<boolean>` (`ensureReady`, then the answer of its lease as `deliverDue` reads it, `true` with no lease; a close gives the lease up). `listen` asks the instance of `ScheduleService.current()`; when it answers `false`, the lease may be the one of the server that just stopped, which looks alive while it is fresh and its process number exists: ask once more, one second after its stale time (`ownsData` is beside that number; give it out as `leaseStaleMs`), with one `setTimeout`, `unref`, cleared at close. Still `false` → another server works on this data root: recover nothing and write one `log.warn`.

**What it passes over.** People work while it runs. The flow keeps the holders it gave since `initialize` in a private `Set`, emptied by `initialize`. A task whose holder is in that set, or whose run is active, belongs to this start: leave it. Each task is read again inside its own queue, and the steps below call the private versions (`startNow`, `approveNow`, `tellNow`), as slice 3 says. A failure of one task is a `log.warn` with its id, and the next one goes on. When `sessions.isClosing()`, stop.

**When a run was cut.** Read the view of the run and the events of its conversation after the last `agentic/run-start` or `agentic/run-continue`. It was cut when the status is `interrupted`, or when it is `cancelled` and there is neither `turn/end` nor `agentic/cancel` among them.

**The text of a cut**, one function for an agent and for a lead:
- the id of the message is `task-cut-<id of the conversation>-<seq of the last turn/start, or 0>`, and its text `The server stopped while you worked. Look at what is already done before you repeat anything, and go on.`;
- when those events have no `user/message`, the agent never received what it was asked. Put before that sentence: `promptOf(task)` when the conversation has no `user/message` at all, else the text of the rows `verdict`, `check` (only the ones that failed) and `answer` that came after the last `report`;
- **two in a row**: the last `turn/start` has an `inputId` that begins with `task-cut-`. Then nothing is sent: the task goes to `blocked`, `waiting: { on: "person", who: "person", why: "Stopped twice by a restart" }`. `attempts` does not change.
Each cut leaves a row `status`, id `cut-<the same end of the id>`, `facts: { cut: true }`.

**For each task that is not ended, the oldest first**, the first rule that fits, and only that one:
0. `stoppedBy: "person"` (slice 5B) → free the holder, and nothing more: what waited for it is in the thread, and the person starts it. `stoppedBy: "agent"` → free the holder; with a message that waits → `tellNow`, else leave it. The team of the task is gone → what `rulesFor` of slice 5 does.
1. The task above it is `cancelled` → `cancelNow` with `silent: true`: a cancel was cut in the middle.
2. A task with a `workflowId`, or whose run has no `taskId` (it is of before slice 3) → leave it.
3. Its `runId` has no conversation any more → `settle` to `blocked` with `runId: null`, `sessionId: null`, `holder: null`, waiting for the person, "The conversation of this task is gone". Try again starts a new one.
4. The thread has a row `step: "merge"` later than its last `report`, and the task is `in_review` → the merge was cut, or was refused before the stop. `TaskDelivery` gains `merged(worktree: TaskWorktree): Promise<boolean>`, in git `merge-base --is-ancestor <branch> <base>`. It is asked **only here**: a branch with no commit of its own is also inside its base, and nobody approved it. `true` → go on from after the merge: row `merge`, `close`, `done`, `next()`. `false` and `facts.by` is not `person` → `approveNow` again by the program. `false` and it is `person` → free the holder, and he approves again.
5. `in_review` with `waiting.messageId`, an open question → free the holder and arm `followAt` (slice 12). A question to an agent: its message `<id>-asked` is not in the log of that agent → wake it again; it is there, and the run of that agent is not cut → the question goes to the person, as slice 12 does when a turn ends without an answer.
6. A question that was answered and whose `task-message-<id of the row answer>` is not in the log of the agent → free the holder and tell it now.
7. `waiting.on` is `reviewer`: the review is the run named by the holder. Its row `verdict-<runId>-<turn>` **is there** → go on from it: `approve` → `reviewed`; `changes` → count the round when the task has fewer rounds than rows of `changes` since the last 0, and tell the text when its message is not in the log; `failed` → another review. It is not there and the review ended → handle that end. It was cut → a new review of the same round, with no round counted.
8. `waiting.who` is `program` (the setup, or the checks) → free the holder. A row `report` came after the last `agentic/run-start` or `run-continue` of its run, or it is the main task of a lead → `finished(task, <text of the last report>)` again. Else → `startNow` with `by: "program"`.
9. `in_review` with `waiting.on` `folder` and `waiting.who` a task: when the agent of that task does not work now → `approveNow` again by the program. Else leave it: the end of that run does it.
10. The task is `in_progress` or has a holder, and its run was cut → free the holder and `continueRun` with the text above; `status: "in_progress"` in the `settle`.
11. A holder is there and none of the rules above took the task → the server stopped between taking it and storing its run. Free it and `startNow` with `by: "program"`, from `todo`, `backlog`, `blocked` or `in_review`. A run that may have begun is not of the task any more, and its end is ignored.
12. `in_progress` with a run that ended: when the row `report-<runId>-<turn>` is not there → `ended` with the view. When it is there, no subtask of the task is open and none has `notice: "due"` → `afterReport`: the server stopped between the row and what follows. With an open subtask the agent rests, and with a notice `due` its wake comes below.
A main task of a lead has no `runId`: rules 3, 10 and 12 never fit it, and the leads come below. Rules 6 to 12 never tell anything to a task with `stoppedBy: "person"`: rule 0 took it. Everything else waits for a person, for an agent, or for the approval of the file of the checks (`checks` with `who: "person"`): leave it.

**Then**, once, in this order:
- **The leads.** `sessions.listSessions()`, the ones with `orchestration` that are not archived (`WorkspaceRegistry.isSessionArchived`), or whose main task is open. The last `turn/start` has no `turn/end` → it was cut: the text above by `wake.ts`, in the queue of the wake of that conversation. Two in a row → its open main task goes to `blocked` as above; with no main task nothing is sent. This also holds for a lead cut before it divided the work.
- **The wakes.** `wake` for each requester with a notice `due`; an id already in the log only settles it (slice 5W). A lead or an agent that was just continued is at work, and its wake waits for the end of the turn. Then item 9 of "The notice and the wake" of slice 5W for each lead that rests.
- `next()` for each requester, and once for the tasks with none.
There is no other limit of how many continue: they are the ones that worked before the stop, and `next()` counts them as running.

**`session-auto-resume`**: a conversation with `orchestration`, or with `taskId`, is not its work. `SessionRowLike` gains the two optional fields. In `handleEvent`, at `turn/start`, read the row and write no marker for such a conversation. In `scan`, before the policy, read the row of each marker: such a conversation → delete the marker and go on. A row that cannot be read is as today, and an ordinary conversation is as today.

### Part 3: activity and stall

- The flow keeps, for each run of a task and for each review, `{ taskId, lastActivityAt, pieces, reserve?, timer }` by session id, from `start` or `continueRun` until its end. It listens to `SESSION_EVENT_CHANNEL` (`src/backend/core/events/EventBus.ts`, line 57) with `bus.register(channel, "emit", handler)`, as `src/backend/core/session/turnTracking.ts` (line 233) does. The pieces of text of a turn are not events: when the timer fires, compare `agents.partialText(sessionId)?.pieces` (`AgentLoopService.ts`, line 716) with the number read when it was armed; a different number, or a number where there was none, is activity.
- One `setTimeout` for each run, `unref`, armed again at each activity, of `stallMinutes` of `settings()`. When it fires, in this order: there was activity → arm it again; `InteractionService.answerable(sessionId)` is not empty → arm it again (it waits for the person, it is not stuck; the flow gets that service as the dependency `interactions`, optional); the log has a `tool/call` of the present turn with no `tool/result` of the same call id → arm it again, **three times in a row at most** (a command has its own limit, and a tool with none would never be found); else it is stuck.
- **Stuck**: write the run id with its minutes in a private `Map`, then `runs.cancel(runId, "no activity")`, and nothing more. `cancel` answers before the run ended, and to continue it at once would be `BUSY`. Its end comes to `ended` as `cancelled`: a run id of that map is taken out of it and goes to `failed(task, "No activity for <n> minutes")`; for a review, to what slice 10 does with a failed review. A run whose end has not come one minute later (a tool that ignores the stop) → the task goes to `blocked`, waiting for the person, "The run did not stop". In `ended`, a `cancelled` view of a task that is already `blocked` stores its row, frees the holder and changes nothing else.
- The disposer of `initialize` clears every timer.
- **A program that runs its own tools.** `claude-cli` answers a whole turn as one `assistant/message`, with no `tool/call` nor `tool/result`, so an hour of work looks silent and a long command would be stopped. New public `TaskFlowService.noteActivity(sessionId, tool?: { id: string; name: string; done?: true }): void`: it arms the timer again and, with a tool, opens or closes it in the memory (`tools` below); nothing for a conversation that is not in the map. The entry of a run gains `tools: Map<string, { name: string; since: number }>`, filled by it and, for every other provider, by `tool/call` and `tool/result`; the rule of the timer reads this map in place of the log.
  In the providers plugin, `CliRequest` (`plugins/providers/src/cli/backend/CliDriver.ts`) gains `onActivity?: (tool?: { id: string; name: string; done?: true }) => void`; `claude/live.ts` calls it for each message it reads, the ones of a helper of the program included, and for each `tool_use` and `tool_result`; `CliConversations.turn` hands it to `lookup("harness-task-flow")?.noteActivity(sessionId, tool)`, and to nothing when the flow is not there. `LlmChunk` does not change.
- **The lead is watched too.** The turns of a conversation with `orchestration` and an open main task enter the same map, with the same timer and the same exceptions. Stuck → `sessions.cancelRunningTurns(sessionId, "no activity")` and, once, the text of a cut by `wake.ts`; the second time in a row the main task goes to `blocked`, `waiting: { on: "person", who: "person", why: "The lead did not answer for <n> minutes" }`.
- `TaskView.lastActivityAt?: number` and `TaskView.reserve?: { provider: string; model: string }`, not stored. `TaskFlowService.activityOf(taskId): { lastActivityAt?: number; reserve?: { provider: string; model: string } }` answers them from that memory, and the controllers of the board and of the tasks add them in the same function that adds `approvalWaiting` (slice 3). The same two fields go in `TaskView` of `plugins/core/src/ui/api/types.ts`.
- `reserve`: the turn used a reserve model. It is `to` of the last event `ai/routing-fallback` of the present turn (`LLM_FALLBACK_EVENT_TYPE`, `src/backend/core/ai/routing/LlmRoutingService.ts`, line 37; its payload is `LlmFallbackTrigger`, `src/backend/core/ai/models.ts`, line 220), and `turn/start` clears it. No new event.
- The tries of one model call inside the provider adapter have no event, and stay without one: their own policy bounds them (`src/backend/core/llm/LlmRetryPolicy.ts`).

### Part 4: map of the screen

Base: `workdocs/ui-ux-proposal/images/board.png` and `mockups/board.html`, the card (`task`): its line of time and its head. The other parts of the card are of slice 4C and do not change.

| Part, in its place on the card | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| line of time: the last activity, in the place of "updated", for a task with `lastActivityAt` | `span` of `cardMeta` | `data-slot="card-meta"` | `theme.cardMeta` | `harness.board.card.activity`, with `relativeTime` of `plugins/board/src/ui/helpers/format.ts` | the card of slice 4C |
| the same line, after it: the try, for `attempts` above 0 of a task not ended | the same `span` | - | the same | `harness.board.card.attempt`, `n` = `attempts` + 1 and at most 3 | the same |
| last line, before the cost: the reserve model, when there is one | `ngx-decaf-badge` | `color="light" fill="light" size="small"`, `data-testid="board-card-reserve"` | - | `harness.board.card.reserve` | `board-card-needs` |

No new state: loading, failure and empty are of the board. The time is written again only when the board is read again.

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.card.activity` | Last activity {time} | Última atividade {time} |
| `harness.board.card.attempt` | Try {n} of 3 | Tentativa {n} de 3 |
| `harness.board.card.reserve` | Reserve model: {model} | Modelo reserva: {model} |

## Decisions already taken

- A failure whose next try was cut before it began is counted again: one try less, never one more run.
- A setup and the checks that were cut run again from the first command.

## Tests first

`tests/integration/core/task/task-recover.test.ts` (store on the file adapter, opened twice as `tests/integration/core/task/task-files.test.ts` of slice 2 does; "stop" is a new flow over the same files; fake `runs`, `agents`, `delivery` and `checks` that record their calls): one test for each of the thirteen rules (0 to 12) and for the leads and the wakes, with the count of calls to `start`, `continueRun` and `runTurn`; "a second recover does nothing"; "two cuts in a row wait for the person"; "a cut, a report, and a cut later continues again"; "a run closed with the server is a cut, and leaves no report"; "a task with no change and no approval is not finished by a restart"; "a message that never arrived is sent again"; "a task started by a person while it runs is left alone"; "a lead cut before it divided the work goes on"; "a finding that was stored and not told reaches the agent, and its round counts once" (rule 7, with the verdict there); "what the lead said to an agent it stopped is told"; "a stopped task stays stopped" (three messages before the stop of the server; then the person writes and all is read in one turn, his text first).
`tests/unit/core/schedule/persistence.test.ts` (add): "a fresh lease of the same process number is owned after its stale time".
`tests/integration/core/task/task-stall.test.ts` (fake clock): "stops a run with no activity and tries again"; "an event or a piece of text arms it again"; "waiting for an approval is not a stall"; "asking for the list of tasks is not activity"; "a tool at work is not a stall, and one that never ends is"; "a review with no activity starts again"; "a run whose tools are told by its provider is not a stall"; "a lead with no activity goes on once, and then waits for the person"; "the next try begins only after the stopped run ended" (the fake `continueRun` throws `BUSY` until the end is given).
`plugins/providers/tests/unit/cli/turn.test.ts` (add): "a tool of the program and a message of its helper are told as activity".
`tests/integration/core/task/task-store.test.ts` (add): "a report of 300,000 characters keeps its end".
`plugins/session-auto-resume/tests/unit/session-auto-resume.service.test.ts` (add): "leaves the conversations of a team alone and continues the others", at `turn/start` and in the scan of an old marker.
`tests/integration/server/orchestration-worktrees.test.ts` (add): "the server is closed while an agent works and opened again: the task ends, with one run and one wake". `bootGitServer` keeps everything in memory: here call `bootHarnessFromLib` with the same options and `persistence: { adapter: "fs", root: <a temporary folder>, alias }`, twice. "One run" is one `agentic/run-start` and one `agentic/run-continue` in the log.
`tests/integration/plugins/git/task-delivery.test.ts` (add): "merged is true after the merge, and false before it".
`harness-board-page.component.spec.ts` (add): "shows the last activity and the reserve model"; "shows the try".

## Checks

```bash
npm --prefix plugins/git run build && npm --prefix plugins/providers run build && npm --prefix plugins/session-auto-resume run build && npm --prefix plugins/board run build && npm run build
npx vitest run tests/integration/core/task plugins/session-auto-resume/tests plugins/providers/tests/unit/cli tests/integration/plugins/git/task-delivery.test.ts tests/integration/server/session-auto-resume-plugin.test.ts tests/integration/server/orchestration-worktrees.test.ts tests/unit/core/schedule   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rn "setInterval" src/backend/core/task   # prints nothing
grep -rn "\.recover(" src/backend --include=*.ts   # prints one line, in src/backend/server/bootstrap.ts
```

## Documentation in the same change

`plugins/session-auto-resume/README.md` (what is not its work); `plugins/git/README.md` (`merged`); `src/backend/core/AGENTS.md`; README of the board page; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A second list of what was running: the tasks and the events of the conversations say it.
- Deciding that a run is stuck because it did not answer the lead.
- Continuing an ordinary conversation from the flow.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference: this slice has none to take. Fault of a real run to avoid: silence towards the lead was read as being stuck, and good work was stopped.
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
3. Write `workdocs/ai/reports/REPORT-teams-13.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
