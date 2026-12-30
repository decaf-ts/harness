# Implementer, workflow-triggers slice 4: by a card

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 2 of this spec is approved and merged in your base (`WorkflowTriggerService.fire` and `useNote` exist), `BoardColumnService.find`, `onChange` and `columns.ts` `placeOf` (`board-columns` 1) and `TaskService.onTask` and `TaskFlowService.settled` (`board-columns` 8) are there. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A card that is created, moved to a column, or approved starts the workflows that wait for it.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `src/backend/core/task/TaskService.ts`, `onTask` and `TaskEvent`; `TaskFlowService.ts`, `approve`.
2. `src/backend/core/board/BoardColumnService.ts` (`find`, `onChange`) and `columns.ts` (`placeOf`).
3. `WorkflowTriggerService.ts`, `triggers.ts`; the block of `src/backend/server/bootstrap.ts` that starts them.

## Build

**`src/backend/core/workflow/cardEvents.ts`** (new): `registerCardEvents(deps: { tasks: TaskService; flow: Pick<TaskFlowService, "settled">; columns: BoardColumnService; triggers: WorkflowTriggerService }, ...args): () => void`. For each `TaskEvent` of a task whose `kind` is neither `consult` nor `list`, the events below; the work runs after the listener returned, in order, and a failure is logged. For an event `moved`, the first thing it does is `await flow.settled(taskId)` (`board-columns` 8), and only then it reads the card:

| `TaskEvent` | Event | `data.event` | Id |
| --- | --- | --- | --- |
| `created` | one | `created` | `task:<id>:created` |
| `moved`, and the column of the card (`placeOf` over the columns of its project) differs from the one before (`placeOf` with `from`) | one | `moved` | `task:<id>:<revision>:moved` |
| `moved` to status `done` | one more | `approved` | `task:<id>:approved` |
| `changed` | none | - | - |

A move of the flow to a column writes the status and then the place: two events `moved` may come. The second has the final column. An event `moved` that names a column different from the one of the card read after `settled` is passed over, so only the last place counts. Without `settled` the reading could fall between the two writes, and a drop in "QA" would start the workflow of "In Review".
`data`: `event`, `columnId`, `column` (its title), `status`, `source`, `labels`, and `card: { id, title, description, status, priority, source, externalId, externalUrl, branch }`, with the description cut at 4,000 characters: `WorkflowEvent.data` may have that one object inside; `matches` reads the fields at the top. `event.projectId`, `event.cardWorkflowId` from the task. `text`: `Card "<title>" was created`, `Card "<title>" moved to <column>`, `Card "<title>" was approved`.

**A column that is gone.** At `columns.onChange`, and before `take`: a trigger that is on, by a card, with a `columnId` that `find` does not know for the project of the workflow → `paused`, `The column of this trigger does not exist any more`. A plugin turned off takes its columns away: the same. A hidden column still exists.

`useNote("task", ...)` answers nothing. `bootstrap.ts` registers the events after the triggers are initialized and takes them back first at the stop.

## Tests first

`tests/integration/core/workflow/workflow-card.test.ts` (new): "starts by the table" (the 9 rows of C23); "a column that is gone pauses it"; "what is on no board starts nothing"; "a drop to a column of another status starts it once, with the last column" (the second write is held by a barrier, and a workflow of the base column of that status starts 0 times); "a card given to the workflow does not start it, and its end does not either"; "`{{event.card.title}}` is the title of the card"; "bringing 50 tickets stops at the limit of the hour and says so".

## Checks

```bash
npx vitest run tests/integration/core/workflow tests/unit/core/workflow tests/integration/core/task tests/integration/core/board   # all pass
npx vitest run tests/integration/server/workflow-triggers.test.ts tests/integration/server/orchestration-board.test.ts   # all pass
```

## Documentation in the same change

`src/backend/core/AGENTS.md`; `PARITY.md`.

## Refused

- A change in `TaskService` or `TaskFlowService`.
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-4.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
