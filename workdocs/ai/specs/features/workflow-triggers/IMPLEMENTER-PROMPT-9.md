# Implementer, workflow-triggers slice 9: the limits hold

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 8B of this spec is approved and merged in your base, and the block `agent` runs by `runAgent` (Teams 18B). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Time, tries, output, cost and exit condition of a block, and the cost of a run, do what the inspector says; a failure may go by its own route.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html` ("Budget & exit") and `workdocs/ui-ux-proposal/images/studio.png` with `workdocs/ui-ux-proposal/mockups/studio.html` ("Failover"). The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/workflow/executor.ts` whole; `types.ts` (`WorkflowBlock.config`, `BranchLabel`, `WorkflowEdge`, `WorkflowBlockResult`); `validation.ts` (the edges of a branch).
2. `src/shared/agents/limits.ts`, `agentOutputLimit`; `src/backend/core/cost/CostRow.ts`, `priceKnown`.
3. `harness-block-inspector.component.ts` (`exec`, `patchConfig`) and its html; `harness-workflow-canvas.component.ts` (`capValue`, `edgeBranchOptions`); `workflow-stage.ts`, `workflow-live-run.ts`.

## Server

`src/backend/core/workflow/limits.ts` (new), pure: `limitsOf(block): { minutes?: number; retries: number; retrySeconds: number; maxOutputTokens?: number; capUsd?: number; exit?: string }` reads `config` and `validation.ts` uses it: a value out of its range gives the problem `limits.<field>` with the block id. Numbers may come as text, as the inspector wrote them until now: `"2,000"`, `"$0.05"` and `"0.05"` are read.

| Field of `config` | Range | Blocks |
| --- | --- | --- |
| `timeoutMinutes` | 1 to 600; absent is no limit, and 10 for a command | `llm`, `agent`, `command` |
| `retries`, `retrySeconds` | 0 to 5, absent 0; 0 to 3,600, absent 30 | the same |
| `maxOutputTokens` | 1 to 1,000,000 | `llm`, `agent` |
| `cap` | 0.0001 to 10,000, in the currency of the price | `llm`, `agent` |
| `exit` | a condition as the one of a branch, 1 to 500 characters | `llm`, `agent`, `command` |

**In `executeWorkflow`**, a block of these kinds runs in a loop of tries:
1. Before each try of an `llm` or `agent`: the cost of the run so far reached `document.capUsd` → fails, `The run reached its cap of <n>`; no try follows.
2. The signal of the try joins the one of the run and a timer of `minutes` (`AbortSignal.any`); the timer → `This block took more than <n> minutes`. The timer is cleared at the end of the try.
3. `maxOutputTokens` → `maxTokens` of the request of an `llm`; for an `agent` it goes in the request of `runAgent`, which passes it as the output limit of the turn, never above the one of the agent.
4. After the try: the cost is added, also of a failed one. The cost of the block passed `cap` → fails, `The block reached its cap of <n>`; no try follows. A call with `priceKnown` false while there is a cap, of the block or of the run → `capUnknown: true` in the result of the run, and it goes on.
5. `exit` is given: `evaluateCondition(exit, variables, input, output)`; false → fails, `The exit condition was not met`.
6. It failed and there are tries left → the event `workflow/block-retry` `{ nodeId, attempt, of, error, waitSeconds }`, the wait (a cancel or a pause ends it), the next try. `WorkflowBlockResult` gains `attempts?: number`.
7. It failed for good: an edge from it with `branch: "failed"` → `status: "failed"`, `routed: true`, `output` = the reason, only that edge is taken, and the run goes on; the end of the run counts only the failed blocks with no `routed`. No such edge → as today.
A success never takes the edge `failed`. A cancel is not a failure: no try, no route.

`BranchLabel` gains `"failed"`; `validation.ts`: an edge `failed` only from `llm`, `agent` and `command` (`edge.failed`), at most one for each block, and it does not count as the way out of a block (`node.terminal`); a block reached only by an edge `failed` is reached. `WorkflowDocument.capUsd?: number`, 0.0001 to 100,000. `WorkflowRunView.capUnknown?: boolean`.
`WorkflowService` passes the new event as the others; `applyWorkflowRunEvent` shows the try and does not break with an event it does not know.

## Map of the inspector (`llm`, `agent`, `command`; at the right of the page)

| Part of the base | Component and exact props | Text (`harness.workflow.inspector.exec.*`) | Drawn today at |
| --- | --- | --- | --- |
| "Max output tokens 2,000" | the field of today, `type="number"` | as it is | `harness-block-inspector.component.html:106` |
| "Node cost cap $0.05" | the field of today, `type="number"`; its text says that it is of the block | `cap` changes | `:138` |
| "On cap reached" | text: it stops and says so; slice 12 turns it into a choice | `onCap` | - |
| "Exit condition" | the field of today | as it is; help `exitHelp` | `:122` |
| "On low confidence, route" | the route of a failure, below; slice 12 lets the exit read the confidence | - | - |
| "Retries 2 · backoff 30s" | two `ngx-decaf-label` + `ngx-decaf-input type="number"` | `retries`, `retrySeconds` | `:106` |
| time | `ngx-decaf-label` + `ngx-decaf-input type="number"` | `timeoutMinutes` of slice 8 | slice 8 |
| "On failure, route to Review" | text: where the edge `failed` leads, or that the run ends; it is made in Connections | `onFailure`, `onFailureEnds` | - |
| Tools, Runner, Persona | taken away in slice 10 | - | `:154` to `:200` |
| "Output schema" | drawn by slice 12 | - | - |

| Part of the page | Component and exact props | Text | Drawn today at |
| --- | --- | --- | --- |
| "cap $6.50 / run" in the bar | the text of today, from `doc().capUsd`; after the project, over the canvas, `ngx-decaf-label` + `ngx-decaf-input type="number"` that writes it | `harness.workflow.field.cap` | `harness-workflow-canvas.component.ts`, `capValue` |
| connection "failed" | one more option of the select of the branch | `harness.workflow.edges.failed` | `harness-workflow-canvas.component.html:318` |
| wire "failed" | the colour of the branch `false` | `theme.wire`, a new key `failed` with the classes of `false` | `theme.ts` of the canvas |
| try in the table of the run | after the state, `ngx-decaf-badge color="light" size="small"`, only with 2 or more | `harness.workflow.run.attempts` | `harness-workflow-canvas.component.html:567` |
| price not known | `ngx-decaf-alert color="warning" [closable]="false"` in the detail of the run | `harness.workflow.run.capUnknown` | `:537` |

`capValue` goes away with the sum of the caps and the three names of variables; a document with one of them and no `capUsd` shows its value in the field, and Save writes it.
States: a value out of its range shows the problem of the validation, as the others.

| Key (application catalogue, under `harness.workflow`) | en | pt |
| --- | --- | --- |
| `inspector.exec.cap` | Most this block may cost | Máximo que este bloco pode custar |
| `inspector.exec.onCap` | At the cap it stops and says so. | No máximo, para e avisa. |
| `inspector.exec.exitHelp` | For example: last != "" | Por exemplo: last != "" |
| `inspector.exec.retries` / `inspector.exec.retrySeconds` | Tries again / Seconds between tries | Novas tentativas / Segundos entre tentativas |
| `inspector.exec.onFailure` / `inspector.exec.onFailureEnds` | On failure it goes to "{name}". / On failure the run ends. Connect it with "Failed" to change that. | Se falhar, segue para "{name}". / Se falhar, a execução termina. Ligue com "Falhou" para mudar isso. |
| `field.cap` | Most one run may cost | Máximo que uma execução pode custar |
| `edges.failed` | Failed | Falhou |
| `run.attempts` | try {n} | tentativa {n} |
| `run.capUnknown` | A price is not known, so the cap could not be held. | Um preço não é conhecido, por isso o máximo não pôde ser garantido. |

## Tests first

`tests/unit/core/workflow/limits.test.ts` (new): the table of ranges, and numbers written as text.
`tests/integration/core/workflow/workflow-limits.test.ts` (new, fake clock): "tries again up to its number"; "a block that takes too long fails"; "the limit of output reaches the model"; "a cap stops and names itself" (block, run, price not known); "a failure goes by its route" and "a success does not"; "an exit condition that is false is a failure"; "a cancel in the wait of a try ends the run".
`tests/unit/core/workflow/validation.test.ts` (add): the edge `failed`.
`harness-block-inspector.component.spec.ts` (add): "writes the limits of a block and says where a failure goes". `harness-workflow-canvas.component.spec.ts` (add): "writes the cap of a run"; "shows the try and an unknown price". `workflow-live-run.spec.ts` (add): the event of a try, and one it does not know.

## Checks

```bash
npm --prefix plugins/studio-workflows run build
npx vitest run tests/unit/core/workflow tests/integration/core/workflow tests/integration/core/studio   # all pass
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
```

## Documentation in the same change

README of the inspector and of the canvas; `src/backend/core/AGENTS.md`; door 5 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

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

- A try of a block after a cancel, a cap or a refused approval.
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-9.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
