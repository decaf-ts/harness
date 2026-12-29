# Implementer, workflow-triggers slice 3: by time

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 2 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A workflow starts at its time, once, also after the server was off, by the schedules that exist.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `src/backend/core/schedule/`: `types.ts` (`ScheduleTarget`, `ScheduleTargetKind`), `models.ts` (`Schedule`, `targetOf`, `ScheduleDelivery`), `ScheduleService.ts` (`create`, `edit`, `pause`, `resume`, `delete`, `completeDelivery`, `commitDelivery`, `list`, `current`), `recurrence.ts` (`normalizeTiming`, `nextOccurrence`), `tools.ts`, `archiveAdmission.ts`.
2. `src/backend/plugins/builtin/base.bundle.ts`, from `const schedules = new ScheduleService()`: it is made there and reached by `ScheduleService.current()`.
3. `WorkflowTriggerService.ts` and `validation.ts` (slice 2).

## Build

**The target.** `ScheduleTarget` gains `WorkflowTarget { kind: "workflow"; workflowId: string }`, `ScheduleTargetKind` gains `"workflow"`, `Schedule` gains `@prop() workflowId?: string`, `targetOf` answers it (no id → `SCHEDULE_INVALID_TARGET`), and `normalizeTarget` takes it.
**`ScheduleServiceDependencies.workflows?: { due(input: { workflowId: string; scheduleId: string; occurrenceAt: number }): Promise<void> }`**, set by `useWorkflows(runner): () => void` of the service, because the triggers start after the bundle.

**`completeDelivery`**: after the test of the receipt, when the target is `workflow`: no runner → `ScheduleError` `SCHEDULE_NOT_READY`; `await runner.due(...)`; then `commitDelivery` with `sessionId` = `workflow:<workflowId>` and `messageId` = the event id: the two fields of the receipt are required and stay texts. `commitDelivery` writes `targetSessionId` only when the target is not `workflow`. Nothing of conversations runs in this branch: no session, no archive test, no `widerThan`.
Three failures in a row leave the occurrence for good, as today, and the next one goes on.

**The tools do not reach it.** `ScheduleService.list` gains the filter `workflows?: boolean`, absent leaves the rows of a workflow out; `get`, `edit`, `pause`, `resume` and `delete` called by the tools go through a private check in `tools.ts`: a row with the target `workflow` answers `SCHEDULE_NOT_FOUND`. `TARGET_SCHEMA` of the tools does not change. `deleteSession` looks only at conversations and does not match these rows.

**`WorkflowTriggerService`** owns the row `workflow-<workflowId>`, by `schedules: () => ScheduleService` in its dependencies (`ScheduleService.current`). One private `followSchedule(workflowId)`, called in the queue at the end of `set`, of a new version, of a pause and of a removal: the trigger is on, not paused, the plugin of the workflows is on, and by time → no row: created; a row `ended` (one instant that passed): deleted and created; its timing differs: edited; `paused`: resumed. Else a row `active` is paused, a row `ended` is left, and it is deleted when the workflow is gone or its trigger is not by time. `title` = the name of the workflow cut at 120; `prompt` = the same text.
`bootstrap.ts` gives the runner: `due` → `fire({ id: "schedule:<scheduleId>:<occurrenceAt>", kind: "schedule", workflowId, text: "It is time: <ISO of the occurrence>", data: { at: <ISO> } })`. It is wired before `start()` of the schedules delivers: call `useWorkflows` where the triggers are initialized; until then the occurrence stays due.
`view.nextAt` = `nextRunAt` of the row. For a time of one instant that passed: the trigger turns off by itself after its run, with no `paused`.

**`validation.ts`**: a trigger by time is checked with `normalizeTiming(timing, Date.now())`; it throws → problem `trigger.timing` with its text. So saving works and shows it, and publishing is refused.

## Tests first

`tests/integration/core/workflow/workflow-schedule.test.ts` (new; fake clock by `now`, file adapter for the ones with two services): "starts once at its time"; "starts once for what was missed"; "the schedule follows the trigger"; "a time that is not valid is a problem of the block"; "the tools of schedules do not reach it"; "a time of one instant turns itself off, and a new time starts again"; "a conversation schedule works as before beside it".
The tests of `tests/unit/core/schedule` and `tests/integration/core/schedule` pass unchanged.

## Checks

```bash
npx vitest run tests/unit/core/schedule tests/integration/core/schedule tests/integration/core/workflow tests/unit/core/workflow   # all pass
npx vitest run tests/integration/server/workflow-triggers.test.ts tests/unit/structure   # all pass
grep -rn "setInterval\|setTimeout" src/backend/core/workflow/WorkflowTriggerService.ts   # prints nothing
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`schedule/`, `workflow/`); door 6 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

## Refused

- A clock in the service of the triggers.
- A tool of schedules that sees or changes the time of a workflow.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/workflow-triggers/plan.md`, "Who owns each decision".
- A connection, an event stream or a timer in the page that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call a real Jira or GitHub: the tests give a client of their own.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A model that no generated route may reach is `false` in `resolveHarnessControllerExposure` and is in the two lists of models of `src/backend/server/module.ts`, as `TaskMessage`, and has `expose("never")(<Model>)` in the controller that serves it.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-3.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
