# Implementer, workflow-triggers slice 11: parallel paths really run together

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 10 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The paths of a Parallel block run at the same time, a Merge waits for all of them, each block receives what the blocks connected to it gave, and a person answers a gate of one path while the others work.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html` (two paths leave a block; "1 run held at gate"). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/workflow/executor.ts` whole, as slices 8 to 10 left it: the loop over `validation.order`, the tries, the pause, `prior`, `approvals`, `taken`, `lastOutput`.
2. `src/backend/core/workflow/validation.ts` (`order`, the edges), `types.ts` (`WorkflowRunState`, `WorkflowRunView`, `ResumeWorkflowRunRequest`), `models.ts`.
3. `src/backend/core/workflow/WorkflowService.ts`: `resume`, `beginRun`, `execute`, `pauseRun`, `activeRuns`; who reads `pendingNodeId`: `git grep -n "pendingNodeId" -- src plugins`.
4. `plugins/studio-workflows/src/ui/components/workflow-live-run.ts`, `workflow-stage.ts` (`held`), `harness-workflow-canvas.component.html:521` (the gate).

## What may run together

`src/backend/core/workflow/paths.ts` (new), pure:

```ts
export interface WorkflowPaths {
  /** Whether two blocks are in different paths of the same Parallel. */
  together(a: string, b: string): boolean;
  /** The Parallel blocks above a block whose paths separate it from others, the nearest first. */
  above(id: string): string[];
}
export function pathsOf(document: WorkflowDocument): WorkflowPaths;
```
For each block `P` of kind `parallel` and each block `n`, `exits(P, n)` is the set of edges that leave `P` and lead to `n`, in one step or more. `together(a, b)` is true when, for some `P`, both sets have something and nothing in common. So a block after a Merge, which every path reaches, runs alone. `above(n)` = the `P` whose `exits(P, n)` has something and is not all the edges of `P`. Two paths that leave any other kind of block run one after the other, as today: Parallel is the block that asks for more.
`config.atOnce` of a `parallel`: whole number 1 to 8, 4 when absent; `validation.ts` answers `parallel.atOnce` for another value, and `parallel.paths` for a `parallel` with fewer than 2 edges.

## What a block receives

`entered(node)`: the edges into it that were taken, in the order of the document.
- none (the first block): the input of the run;
- one: what that block passed;
- several: `## <label or id>\n<what it passed>` of each, separated by an empty line.
`{{last}}`, `last` in the condition of a branch and the text of a block with no value in its prompt are `entered(node)`, no more "the last block that ended". In the exit condition of a block, `last` stays its own answer (slice 9). What a block passes is its `output`, except `branch` and `human`, which pass what entered them: until now the block after a branch received the text "true", and the one after a gate the text "approve". `results[id].output` of both stays as it is. A block that went by its route `failed` passes its reason. `state.lastOutput` and the output of the run = what the last block in `validation.order` that succeeded passed; a run stored before goes on by the same rule, for the outputs are in `results`.

## The loop

In `executeWorkflow`, in place of the `for`:
1. A block is **ready** when the source of each of its edges ended (`succeeded`, `skipped`, or `failed` with `routed`). Ready and no edge taken → `skipped`, at once.
2. In the order of `validation.order`, each ready block starts when: no pause and no end was asked; it is `together` with every block at work and every gate that waits; and, for each `P` of `above(id)`, fewer than its `atOnce` blocks below `P` are at work (a gate that waits does not count).
3. Then the loop waits for the first of: a block that ends, an answer to a gate, a pause, a cancel. And again from 1.
4. It ends when nothing works and nothing can start: a gate waits → `awaiting_human`; a pause was asked → `paused`; else as today.
Outside a Parallel this gives the order and the results of today: the tests of the executor prove it.

- **A gate** in a path: `results[id].status = "awaiting_human"`, `WORKFLOW_GATE_EVENT` once, and the other paths go on. `WorkflowRunView` and `WorkflowRun` gain `pendingNodeIds?: string[]`, in the order of the document; `pendingNodeId` and `pendingOptions` stay, of the first one. They are stored at each gate, also with the status `running`, by the write that stores the state at an end.
- **An answer while it runs.** `WorkflowExecutorOptions.answers?: { onAnswer(listener: (nodeId: string, decision: string) => void): () => void }`. `ResumeWorkflowRunRequest` gains `nodeId?: string`: absent is `pendingNodeId`; not a gate that waits → `409` "This gate is not waiting". `resume` of a run that is live here gives the answer to the loop and answers the run; the loop ended in that instant → the path of today, by the claim. A run that is not live: `approvals` with the one answered; the gates not answered go on waiting, and what follows the answered one runs.
- **A failure** with no route `failed`, or a gate that was refused: nothing more starts; the signal of each block at work is aborted, with the reason `Stopped: "<label>" failed`; each one ends `failed` with that text, and its cost counts. As in a cancel, a block stopped so gets no new try and does not take its route `failed`. The `error` of the run and its status are of the first one.
- **Cancel** aborts all. **Pause** lets every block at work end. **The cap of the run** is asked before each try: with n paths at work the run may pass it by one call of each path; write it in the README.
- Each event of a block already has its `nodeId`. `seq` stays one for the run: the events of two paths come one after the other, each once.
- `waitingRuns` of the triggers (slice 2) also has a run `running` with `pendingNodeIds`. A card with such a run stays `in_progress`; it goes to review when only the gate is left, as today.

## Map of the screen (canvas and inspector)

| Part of the base | Region | Component and exact props | Style | Text (`harness.workflow.*`) | Drawn today at |
| --- | --- | --- | --- | --- | --- |
| two blocks at work at once | canvas | the state of each block, as it is: `blocks` is by `nodeId` | as it is | as it is | `harness-workflow-canvas.component.html:228` |
| every gate that waits is marked | canvas | `held` = the id is in `pendingNodeIds` | `theme.nodeHeld` | as it is | `workflow-stage.ts:159` |
| answers of a gate | detail of the run | one group of the one of today for each `pendingNodeIds`, with the label of the block, `data-testid="workflow-run-pending-<id>"`; its buttons send `nodeId`; drawn also while the run goes on | `theme.gate` | as it is | `:521` |
| Parallel in the inspector | right | `ngx-decaf-label` + `ngx-decaf-input type="number"`, writes `config.atOnce` | as the ones beside it | `inspector.atOnce`, `inspector.atOnceHelp` | `harness-block-inspector.component.html:106` |

States: an answer refused with `409` shows its reason in `workflow-alert`, and the run is read again.

| Key (application catalogue, under `harness.workflow`) | en | pt |
| --- | --- | --- |
| `inspector.atOnce` | Blocks at the same time | Blocos ao mesmo tempo |
| `inspector.atOnceHelp` | Its paths run together. A Merge waits for all of them. | Os caminhos correm juntos. Uma Junção espera por todos. |

`HarnessUiApi.resumeWorkflowRun(runId, decision?, nodeId?)`.

## Tests first

`tests/unit/core/workflow/paths.test.ts` (new), a table: two paths; one inside another; after the merge; a fan-out with no Parallel; a branch inside a path.
`tests/integration/core/workflow/workflow-parallel.test.ts` (new; a model whose answers the test releases, no wait by time): "the paths of a parallel run together" (both started before any ends; with `atOnce: 1` the second starts after the first); "outside a parallel the order is the one of the document"; "each block receives what is connected to it, and a merge waits for all"; "a gate in one path does not stop the others, and is answered while they work"; "two gates have each their answer, also after a restart"; "a failure in one path stops the others and says which" (one of them has `retries: 2` and a route `failed`: neither is used); "a failure with a route leaves the others alone"; "a pause lets every path end its block"; "a cancel ends all".
The tests of the executor and of the runs pass; where one expected "true" or "approve" to enter the next block, it now expects what entered the branch or the gate: list them in the report.
`workflow-live-run.spec.ts` and `workflow-stage.spec.ts` (add): two blocks at work, two gates. `harness-workflow-canvas.component.spec.ts` (add): "answers each gate that waits, also while the run goes on". `harness-block-inspector.component.spec.ts` (add): "writes how many blocks a parallel runs together".

## Checks

```bash
npm --prefix plugins/studio-workflows run build
npx vitest run tests/unit/core/workflow tests/integration/core/workflow tests/integration/core/studio tests/integration/core/task tests/integration/server/workflow-triggers.test.ts tests/unit/structure   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
```

## Documentation in the same change

README of the canvas and of the inspector; `src/backend/core/AGENTS.md` (`workflow/`: what a block receives, what runs together); door 7 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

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

- Running together two paths that no Parallel separates.
- A second executor.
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-11.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
