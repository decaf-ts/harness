# Implementer, board-columns slice 8: writing back to the ticket

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 7 of this spec is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** When the person allows it, a card that moves takes its ticket of Jira with it, and the result of a task is a comment on the ticket, each thing once.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/integrations.png` with `workdocs/ui-ux-proposal/mockups/integrations.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `harness-settings`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `src/backend/core/board/BoardSyncService.ts`, `sources.ts`, `models.ts` (slices 6 and 6B); `TaskService.ts` (`write`, `createRow`, `notify`), `TaskFlowService.evidence` (Teams 11).
2. `node_modules/@decaf-ts/integrations/lib/types/io/jira/JiraService.d.mts`: `getTransitions`, `transitionIssue`, `addComment`, `getIssue`; `devops/github/GithubService.d.mts`: `commentOnIssue`.
3. `plugins/board/src/ui/components/sources/` (slice 7).

## Server

**`TaskService.onTask(listener): () => void`** (door 7), with `export interface TaskEvent { type: "created" | "moved" | "changed"; task: TaskView; from?: { status: TaskStatus; columnId?: string; waitingWho?: string } }`. After each stored write, one event: `created` from `createRow` and `plan`; `moved` when the status or the `columnId` differs from before, `changed` otherwise; both have `from`. The listeners are called after the write leaves the queue, in the order of the writes; one that throws is logged and breaks nothing. `onChange` stays as it is. `place` after a move of the flow gives its own `moved`: who needs the last place reads the card again.

**`src/shared/task-events.ts`** (new, exported by the index of `src/shared`, for the plugin of slice 13 uses it and a plugin does not import the core), pure: `beganToWaitForPerson(event: { task: { status: string; waiting?: { who?: string } }; from?: { status: string; waitingWho?: string } }): boolean`, which a `TaskEvent` satisfies = `task.waiting?.who` is `person`, and (`from.status` differs from the present one, or `from.waitingWho` is not `person`). A code card enters `in_review` to run its checks, then waits for the reviewer, and only then for the person, all in one status: this is the moment that counts.

**`TaskFlowService.settled(taskId: string, ...args): Promise<void>`** (new) = `this.enqueueTask(taskId, async () => undefined)`. A drop in a column writes the status and then the place, in one entry of that queue and with two events: a listener that read the card between the two would see the column of the status, and not the one of the person. Whoever acts on the **column** after an event awaits `settled` first. This spec does it in the writing of the status; `workflow-triggers` 4 does it before it says that a card entered a column. The listener itself returns at once.

**The providers**, `BoardSourceProvider` gains, optional: `writeStatus?(externalId: string, to: string, scope): Promise<{ done: boolean; why?: string }>` and `comment?(externalId: string, text: string, scope): Promise<void>`.
- Jira `writeStatus`: `getIssue(key, ["status"])`; it already has that name → `done`. Else the step of `getTransitions` whose `to.name` is that name (trimmed, no difference of case); none → `done: false`, `Jira has no step to "<to>" from "<now>"`; else `transitionIssue`. `comment` → `addComment`.
- GitHub: `comment` → `commentOnIssue`. It has no `writeStatus`.

**`BoardSyncService`** listens to `onTask`, `moved`, of a card whose `source` has an enabled binding for its project, with `direction` `both` or `push`:
- `writeStatus` on: `await flow.settled(taskId)`, then read the card again; its column (`placeOf`) is in `statusBack` → a row `pending`, `direction: "push"`, `text: "status: <to>"`; then the provider; `done` → the same row `written`, and `externalStatus` of the card becomes `to` before the row is settled, so the next reading sees no change; else `failed` with the reason. Two moves in a row: only the last waiting row of a card and kind is sent, the older one becomes `skipped`, "The card moved again".
- `writeEvidence` on, and `beganToWaitForPerson` with the status `in_review`, or the status became `done`: a row `pending`, `text: "result: <status>"`, once for each run of the card and status (the id of the row is the sha256 of source, external id, `runId` and status; it exists → nothing). The comment, in English, at most 4,000 characters, masked by `scrubSensitivePatterns`:

```text
<title>: <"ready for review" or "done">
Checks: <name> passed, <name> failed
Files changed: <n>
Cost: <amount> <currency>
<first 1,500 characters of the last report>
```
  A line with no data is left out. The files and the checks come from `TaskFlowService.evidence(taskId)`; the cost is `sumCost(rowsOfTree(taskId, rows, tasks))` with `CostService.all` (Teams 14): the calls of a lead count for its main task.
- One queue for each source, the same one of `sync`. A failure of the network: tried again after 1, 5 and 15 minutes, then `failed`.
- `start` takes the rows `pending` of before, the oldest first. A status is safe to repeat. A comment cut between the sending and the storing may be repeated once: write it in the README.
- An imported card that enters, and a change made by `sync` itself, write nothing: `sync` marks the ids it is writing in a set for the time of its write, and the listener passes over them.
- The binding is off, the plugin of the source or of the board is off, or the card has no binding → nothing, no row.

## Map of the screen (page of slice 7)

| Part of the base | Region | Component and exact props | Style | Text (`harness.board.sources.*`) | Copy of |
| --- | --- | --- | --- | --- | --- |
| Write status back to Jira, "On board column change" | card 2, after "Create tasks" | switch of the model `BoardSourceRulesForm`; only Jira | of the kit | `writeStatus`, `writeStatusHelp` | slice 7, `createTasks` |
| Push run evidence as a comment | card 2, last | switch of the same model | of the kit | `writeEvidence`, `writeEvidenceHelp` | the same |
| - (name of the status to write) | card 3, under the rows of reading; only with "write status" on | one `settings-item` for each visible column: `[label]` the column, `ngx-decaf-input` with the name in Jira | `harnessSettingsRowTheme` | `statusBack`, `statusBackHelp` | slice 7, card 3 |
| "push" rows | card 5 | drawn by slice 7, outcomes `written`, `pending`, `failed` | as it is | as it is | slice 7, card 5 |

States: with the direction "Only read" the two switches are disabled and the help says why, `writeOff`. The other states are the ones of slice 7.

| Key (under `harness.board.sources`) | en | pt |
| --- | --- | --- |
| `writeStatus` | Move the ticket with the card | Mover o ticket com o cartão |
| `writeStatusHelp` | Others who follow the ticket see it. | Quem segue o ticket vê a mudança. |
| `writeEvidence` | Write the result as a comment | Escrever o resultado como comentário |
| `writeEvidenceHelp` | Checks, number of files, cost and the start of the report. | Verificações, número de arquivos, custo e o início do relatório. |
| `writeOff` | Choose a direction that writes. | Escolha uma direção que escreva. |
| `statusBack` | Name in the source for each column | Nome na origem para cada coluna |
| `statusBackHelp` | An empty one writes nothing. | Um vazio não escreve nada. |

## Tests first

`tests/integration/core/board/board-write-back.test.ts` (new, with a provider of the test): "a move is written to the ticket"; "the result is one comment, masked"; "what was written is not a change"; "a writing cut by a stop is finished once"; "only read writes nothing"; "only the last of two moves is written"; "nothing is written while the checks and the reviewer work" (a card that goes to `in_review` waiting for the program, for the reviewer, then for the person: 1 comment, at the last); "a drop writes the status of the column of the person" (the second write is held by a barrier: the source is called once, with the name of that column); "a card that enters writes nothing"; "a failure is tried three times and says why".
`tests/integration/core/task/task-store.test.ts` (add): "tells created, moved and changed once each, after the write, with who it waited for before".
`plugins/board-jira/tests/unit/provider-write.test.ts` (new): a step that exists, none, and a ticket already there. `plugins/board-github/tests/unit/provider-write.test.ts` (new): the comment.
`sources.component.spec.ts` (add): "offers the writing only with a direction that writes"; "sends the names of the columns".

## Checks

```bash
npm --prefix plugins/board-jira run build && npm --prefix plugins/board-github run build && npm --prefix plugins/board run build
npx vitest run tests/integration/core/board tests/integration/core/task plugins/board-jira/tests plugins/board-github/tests tests/integration/server/board-sources.test.ts   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure   # all pass
```

## Documentation in the same change

READMEs of the two plugins (what is written, and the one case of a repeated comment); `src/backend/core/AGENTS.md`; door 7 in `workdocs/ai/specs/STATE.md`; `PARITY.md`.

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

- Writing to a ticket with the direction "Only read", or before the person saved it.
- The whole report, a change or a log in a comment: slice 10 adds the change, by a switch of its own.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/board-columns/plan.md`, "Who owns each decision".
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
3. Write `workdocs/ai/reports/REPORT-board-columns-8.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
