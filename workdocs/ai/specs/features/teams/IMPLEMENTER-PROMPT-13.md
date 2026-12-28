# Implementer, slice 13: after a restart, and when nothing moves

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 12 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The server stops in the middle and the work goes on when it returns, each thing once. A run that shows no sign of life is stopped and tried again. The card says when it last moved.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/plan.md`: criteria 82 to 86. `src/backend/core/task/TaskFlowService.ts`, `wake.ts`.
2. `plugins/session-auto-resume/src/services/SessionAutoResumeService.ts`: `scan` (636), `resume`, `writeMarker` (907), and where its tests are: `plugins/session-auto-resume/tests/unit/session-auto-resume.service.test.ts`.
3. `src/backend/core/agentic/AgenticRunService.ts`, `loadRun` (1633): how a run cut by a restart is read.
4. `src/backend/server/bootstrap.ts`: the order of start (the plugins first, then what listens).

## What to build

**`TaskFlowService.recover(...args): Promise<void>`**, called once by `bootstrap.ts` after the plugins started and `useDelivery` was called, not awaited by the start of the server (`void`, failures logged). For each task that is not ended, in this order:
1. A holder that no active run has → free it. When the task was still `todo` (the server stopped between taking it and storing its run) → `start` it again with `by: "program"`; the run that may have begun is not of the task any more, and its end is ignored.
2. `in_progress` with a run whose last start or continue has no end → the run was cut. `facts: { cut: true }` in a `status` row. The first time in a row: `continueRun` with `The server stopped while you worked. Look at what is already done before you repeat anything, and go on.`. When the row before this one, with no report between them, is also a cut: `failed` is not used; `settle` to `blocked`, `waiting: { on: "person", who: "person", why: "Stopped twice by a restart" }`.
3. `in_progress` with a run that ended and was not handled → `ended` with the view that is stored.
4. `in_review` with `waiting.on` `checks` → the checks run again; `reviewer` → a new review, without counting a round; `folder` → `start` again.
5. A merge in the middle: the branch of the task is already inside its base (`TaskDelivery` gains `merged(worktree): Promise<boolean>`, in git `merge-base --is-ancestor`) → finish it as merged; else back to what waited before the approval, and the person approves again.
6. A notice `due` → `wake` of its requester; the message id already in the log only settles it (slice 5).
7. The lead with a turn cut (`turn/start` with no end): the same as 2, by the path of `wake.ts`.
8. `followAt` of the questions (slice 12), and `next()`.
At most 3 continue at the same time for each main task, by the number of the team.

**`session-auto-resume`**: in `scan()`, and wherever a marker is written for a turn that starts, a conversation with `orchestration`, or with `taskId`, is not its work: delete the marker and go on. `SessionRowLike` gains the two optional fields. An ordinary conversation is as today.

**Activity and stall**
- The flow keeps, for each run of a task, the time of the last event of its conversation: it listens to `SESSION_EVENT_CHANNEL` (`src/backend/core/events/EventBus.ts`, line 57; the example of a listener is `src/backend/core/session/turnTracking.ts`, line 239). The pieces of text of a turn are not events: when the timer fires, compare `AgentLoopService.partialText(sessionId)?.pieces` (line 710) with the value read when it was armed; a different number is activity.
- One `setTimeout` for each run, armed again at each activity, of `stallMinutes` of `settings()`. When it fires: the conversation waits for an approval → arm it again (it waits for the person, it is not stuck); a command of the conversation still runs and has its own limit → arm it again; else `runs.cancel(runId)` and `failed(task, "No activity for <n> minutes")`.
- `TaskView.lastActivityAt?: number`, answered by the flow for the tasks that run, not stored.
- `TaskView.reserve?: { provider: string; model: string }`: the turn used a reserve model. Read it from the last event `ai/routing-fallback` of the present turn (`LLM_FALLBACK_EVENT_TYPE`, `src/backend/core/ai/routing/LlmRoutingService.ts`, line 37; its payload is `LlmFallbackTrigger`, `src/backend/core/ai/models.ts`, line 218: `to` and `reason`), not from a new one.
- The tries of one model call inside the provider adapter have no event, and stay without one: their own policy bounds them (`src/backend/core/llm/LlmRetryPolicy.ts`). The try the card shows is the one of the flow: `attempts`, as `harness.board.card.attempt`.

**Board**: in the card that runs, `harness.board.card.activity` with the relative time, as text, and `harness.board.card.reserve` as an `ngx-decaf-badge` when there is a reserve. The relative time is `relativeTime` of the board page itself (`harness-board-page.component.ts`, line 422). It is written again only when the board is read again.

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.card.activity` | Last activity {time} | Última atividade {time} |
| `harness.board.card.attempt` | Try {n} of 3 | Tentativa {n} de 3 |
| `harness.board.card.reserve` | Reserve model: {model} | Modelo reserva: {model} |

## Tests first

`tests/integration/core/task/task-recover.test.ts` (store on the file adapter; "stop" is a new flow over the same files, as `tests/integration/server/fs-roundtrip.test.ts` opens twice): one test for each number of `recover`, with the count of calls to `continueRun` and `runTurn`; "a second recover does nothing"; "two cuts in a row wait for the person"; "a cut, a report, and a cut later continues again".
`tests/integration/core/task/task-stall.test.ts` (fake clock): "stops a run with no activity and tries again"; "an event or a piece of text arms it again"; "waiting for an approval is not a stall"; "asking for the list of tasks is not activity".
`plugins/session-auto-resume/tests/unit/session-auto-resume.service.test.ts` (add): "leaves the conversations of a team alone and continues the others".
`tests/integration/server/orchestration-worktrees.test.ts` (add): "the server is closed while an agent works and opened again: the task ends, with one run and one wake".
`harness-board-page.component.spec.ts` (add): "shows the last activity and the reserve model".

## Checks

```bash
npm --prefix plugins/git run build && npm --prefix plugins/session-auto-resume run build && npm --prefix plugins/board run build
npx vitest run tests/integration/core/task plugins/session-auto-resume/tests tests/integration/server/session-auto-resume-plugin.test.ts tests/integration/server/orchestration-worktrees.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
grep -rn "setInterval" src/backend/core/task   # prints nothing
```

## Documentation in the same change

`plugins/session-auto-resume/README.md` (what is not its work); `src/backend/core/AGENTS.md`; README of the board page; `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A second list of what was running: the tasks and the events of the conversations say it.
- Deciding that a run is stuck because it did not answer the lead.
- Continuing an ordinary conversation from the flow.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. Fault of a real run to avoid: silence towards the lead was read as being stuck, and good work was stopped.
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
3. Write `workdocs/ai/reports/REPORT-teams-13.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
