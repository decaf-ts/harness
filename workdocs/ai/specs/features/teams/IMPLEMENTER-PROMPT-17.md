# Implementer, slice 17: the page of the workflows

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 15 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The editor of workflows, ready and drawn by nobody, gets its page and its item in the side menu; a card given to a workflow moves when the workflow ends.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `decaf-angular-pages`, `harness-ui-components`, `harness-plugin`.
2. `plugins/studio-workflows/src/ui/components/harness-workflow-canvas/`: component (`ngOnInit` near 346 reads `workflowId` of the route), README, spec.
3. `src/frontend/src/app/AppRoutes.ts` (`orchestration`, `teamRun`), `src/frontend/src/app/guards/orchestration.guard.ts`, `src/frontend/src/app/pages/usage/UsagePage.ts`.
4. `src/backend/core/task/TaskRoutingService.ts`, `routeToWorkflow` (419); `src/backend/core/workflow/`: the service that runs, and the events of its end.

## Screen

- `src/frontend/src/app/pages/workflows/WorkflowsPage.ts`: copy `UsagePage.ts`; `main` = `HarnessWorkflowCanvas` from `@decaf-ts/harness-studio-workflows/ui`.
- Routes, after `orchestration`: `studio/workflows` (`menu: { label: "menu.workflows", icon: "ti-route" }`) and `studio/workflows/:workflowId`, both with `workflowsGuard`, a copy of `orchestrationGuard` with the plugin id `studio.workflows`. The item of the menu follows the plugin: one more line in `PLUGIN_PATHS` of `src/frontend/src/app/app.config.ts`, `"studio/workflows": "studio.workflows"`.
- The canvas reads the id once, at start: when the address changes with the page open, load the new one. Use `route.paramMap` in place of the snapshot. When the person chooses another workflow in the canvas, the address follows (`router.navigate`, `replaceUrl: true`).
- The plugin leaves its page when turned off, as the board plugin.
- `DEFAULT_ENABLED_PLUGINS` gains `@decaf-ts/harness-studio-workflows`, with the tests that list the defaults.
- Every place that shows the text "no route draws it" about this canvas (README, comments of `plugin.ts`) says what is true now.
- The buttons of the canvas in the footers of its panels go to the right; nothing else of its look changes.

| Key (`src/frontend/src/assets/i18n`) | en | pt |
| --- | --- | --- |
| `menu.workflows` | Workflows | Fluxos de trabalho |

## Server: a card given to a workflow

`TaskFlowService` gains the dependency `workflows: { onRunEnd(listener) }`. The workflow service has none: add `onRunEnd(listener: (run: WorkflowRunView) => void): () => void` to `src/backend/core/workflow/WorkflowService.ts`, called with the stored view right after each `emit(WORKFLOW_RUN_END_EVENT, ...)` (lines 1306, 1469 and 1510). That event is also emitted when the run stops at a gate: then `status` is `awaiting_human`. The statuses are `succeeded`, `failed`, `blocked`, `cancelled` and `awaiting_human` (`types.ts`, line 349).
- `routeToWorkflow`: after `setRoute`, `settle` with `status: "in_progress"` and `holder: <run id>`. A card with a workflow and no agent may be started by dragging: `start` with `workflowId` calls the route.
- End `succeeded` → row `report` with the output, `in_review`, waiting for the person. `failed` or `blocked` → `blocked`, `waiting: { on: "external", who: "person", why: <error> }`. `awaiting_human` → `waiting: { on: "person", who: "person", why: "The workflow waits at <block>" }`, status `in_review`; it goes back to `in_progress` when the gate is answered. `cancelled` → `cancelled`.
- A task that is ended or changed owner meanwhile ignores the end.
- `cancel` of the task cancels the run of the workflow.
- `recover`: a run of a workflow that the workflow service says is over is handled the same way.

**Drawer**: the run of a workflow shows its state, its blocks with their cost, and a link to `/studio/workflows/<id>`, from what `HarnessUiApi` already has of the runs of workflows; `ngx-decaf-badge` for each block; the link is `ngx-decaf-button` in the row of the actions, at the right. Texts: `harness.board.workflow.open`, en "Open the workflow", pt "Abrir o fluxo"; `harness.board.workflow.blocks`, en "Blocks", pt "Blocos".

## Tests first

`src/frontend/src/app/guards/workflows.guard.spec.ts`: off leads to Home.
`harness-workflow-canvas.component.spec.ts` (add): "a new address loads its workflow"; "choosing another one changes the address"; "draws the nine kinds of block".
`tests/integration/core/task/task-workflow.test.ts`: "done goes to review with its output"; "a failure blocks with the reason"; "a gate waits for the person and goes on"; "cancelling the task cancels the run"; "the end of an old run changes nothing".
The tests of the workflows (`tests/integration/core/workflow`, `tests/unit/core/workflow`) pass unchanged.

## Checks

```bash
npm --prefix plugins/studio-workflows run build && npm --prefix plugins/board run build
npx vitest run tests/integration/core/task tests/integration/core/workflow tests/unit/core/workflow tests/unit/server/boot-config.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' 'src/app/guards/*.spec.ts'   # all pass
git diff <base>..HEAD -- plugins/studio-workflows/src/ui | grep -E '^\+.*<(input|select|textarea|button)[ >]'   # prints nothing
```

## Documentation in the same change

`plugins/studio-workflows/README.md` and `AGENTS.md`; README of the canvas and of the drawer; root `AGENTS.md`, the default plugins and the entry of `studio-workflows/`; doors 10 and 11 to `STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A new editor, a new kind of block, a trigger by an event of a task: a later spec.
- Changing the engine of the workflows, apart from the signal of the end.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of the fork or of any reference. Read it to learn the behaviour, then write ours. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-17.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
