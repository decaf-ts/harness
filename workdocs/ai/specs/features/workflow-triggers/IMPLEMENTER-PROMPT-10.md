# Implementer, workflow-triggers slice 10: pause, and what deserves a warning

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 9 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person pauses a run and goes on later, also after a restart; a command with nobody to approve it is pointed out; the inspector has only fields that something reads.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/workflow/WorkflowService.ts`: `resume`, `cancelRun`, `beginRun`, `execute`, `persistRunUpdate`; `executor.ts`: the start of the loop, `prior`; `types.ts`, `WORKFLOW_RUN_STATUSES`.
2. Who reads the status of a run: `git grep -n "awaiting_human" -- src plugins`. In them: `TaskFlowService` (Teams 17), `WorkflowTriggerService`, `workflow-live-run.ts`, the themes of the canvas.
3. `validation.ts`; `harness-block-inspector.component.*`.

## Server

- `WORKFLOW_RUN_STATUSES` gains `"paused"`; it is not an end. `WorkflowExecutorOptions.pauseAsked?: () => boolean`, asked before each block and in the wait of a try: true → the loop ends with `status: "paused"` and the state as it is; the block at work always finishes first.
- `WorkflowService.pauseRun(runId, ...args): Promise<WorkflowRunView>`: a run that is live here → the flag, and the answer is the run as it is now, with `pausing: true` in the view; the row is `paused` when the block ends, with `owner` cleared and an event `workflow/run-end` with that status, as a gate does. Not live → `409` "This run is not going". A run that ends before it stops is just ended.
- `resume(runId, request)`: a run `paused` takes no decision: claimed as a gate is (`updateIfVersion`, one winner), then `execute`; the blocks done do not repeat. Two at once: one goes on, the other `409`. A run at a gate still needs its decision.
- `cancelRun` ends a paused run as one that is not live.
- Teams: in `TaskFlowService`, a run `paused` of a card → `in_review`, `waiting: { on: "person", who: "person", why: "The workflow is paused" }`, and back to `in_progress` when it goes on, by the same lines that handle `awaiting_human` and `running` of `onRunState`, which gives `paused` too. The trigger does not count it (slice 2), and `waitingRuns` does not list it.
- Route `POST /workflows/runs/:runId/pause` (`201`, `401`, `404`, `409`); `POST /workflows/runs/:runId/resume` takes no `decision` for a paused run. The first goes in `device-routes.ts` beside `cancel`.
- `HarnessUiApi`: `pauseWorkflowRun(runId)`, and `resumeWorkflowRun(runId, decision?)`.
- `WorkflowValidationResult` gains `warnings: WorkflowValidationIssue[]`, and `valid` does not look at them. `command.gate`: a block with a `command`, and a way from the first block to it with no `human` → `"<label>" runs with nobody to approve it`. One for each block, in the order of the document. `WorkflowView` gains `warnings`.

## Map of the screen

| Part | Region | Component and exact props | Text (`harness.workflow.*`) | Drawn today at |
| --- | --- | --- | --- | --- |
| Pause, Go on | form of the run, beside Cancel, before it | `ngx-decaf-button type="button" fill="outline" size="small"`; Pause while it runs, disabled with `run.pausing` after a click; Go on while it is paused | `run.pause`, `run.pausing`, `run.goOn` | `harness-workflow-canvas.component.html:407` |
| state "paused" | everywhere a state is drawn | the classes of `awaiting_human`, with the key `paused` in `state` and `nodeStatus` of the theme | `run.paused` | `theme.ts` of the canvas |
| warnings | under the validation of today, after the problems | the same list, under the text `validation.warnings` | `validation.warnings` | `:354` |
| Tools, Runner, Persona | - | taken away from the inspector: they belong to the agent, by its page. What a document has in `config` is kept and not drawn | - | `harness-block-inspector.component.html:154` to `:200` |
| "Runner", with four programs, of the base | - | not drawn: the program is of the agent, by its provider (owner, 2026-12-28) | - | - |

States: a refused Pause or Go on shows its reason in `workflow-alert`.

| Key (application catalogue, under `harness.workflow`) | en | pt |
| --- | --- | --- |
| `run.pause` / `run.pausing` / `run.goOn` / `run.paused` | Pause / Stopping after this block... / Go on / Paused | Pausar / A parar depois deste bloco... / Continuar / Em pausa |
| `validation.warnings` | Worth a look | Vale a pena ver |

## Tests first

`tests/integration/core/workflow/workflow-pause.test.ts` (new): "stops before the next block and goes on" (file adapter, a new service in the middle); "two that go on at once: one wins"; "a pause in the wait of a try"; "a paused run can be cancelled"; "a run that ended meanwhile is just ended".
`tests/unit/core/workflow/validation.test.ts` (add): "warns of a command with no gate before it" (a table: direct, after a gate, two ways and only one with a gate).
`tests/integration/core/task/task-workflow.test.ts` (add): "a paused workflow leaves the card waiting for the person, and it goes back when it goes on".
`tests/integration/server/workflow-triggers.test.ts` (add): `pause` and `resume` in the table of statuses.
`harness-workflow-canvas.component.spec.ts` (add): "pauses and goes on"; "shows the warnings and still publishes". `harness-block-inspector.component.spec.ts` (add): "offers only fields that are read".

## Checks

```bash
npm --prefix plugins/studio-workflows run build
npx vitest run tests/unit/core/workflow tests/integration/core/workflow tests/integration/core/task tests/integration/server/workflow-triggers.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

README of the inspector and of the canvas; `src/backend/core/AGENTS.md`; `plugins/studio-workflows/README.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **No new component**, except one this page names as new. The order is: use the ready one as it is; give it the content or the input it takes; add an input to it, in the plugin that owns it. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens. No colour literal, no size by hand, no `style`, no `styles:`, no semantic class. The dark pair is in the same class string. A button you add takes `fill`, `color` and `size`, never `[unstyled]`; a select or an input takes no `className` of look.
- Action buttons are aligned to the RIGHT, the main one last. In a window: `<div dcfModalFooter>`, with no class of its own.
- Text contrast of 4.5:1 or more in light and dark; everything works by keyboard; it holds at 390 px, where the parts of a row wrap.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.
- The report has the map of this page again, with `same` or `differs - why` in each row.

## Refused

- Stopping a block in the middle by a pause: that is Cancel.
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-10.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
