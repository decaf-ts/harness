# Implementer, slice 4: the pull request in the board

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 3 of this spec is approved and in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The card says how the pull request of a task stands. In the drawer the person sees it, looks again, sends to the agent what was kept for him, and finishes without waiting.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. A symbol said to be "of teams N" was made by slice N of `workdocs/ai/specs/features/teams/plan.md`. Note `git rev-parse HEAD` before your first change: it is the base commit of the report.

## Read first

1. Load, as the first step and in this order, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit; and the global `accessibility-audit`.
2. `workdocs/ai/specs/features/teams/SCREENS.md`, whole. Then open the base, in this order: `workdocs/ui-ux-proposal/images/board.png`, and `workdocs/ui-ux-proposal/mockups/board.html`, lines 88 to 104 (a card and its foot) and 190 to 240 (the drawer).
3. `workdocs/ai/specs/features/pull-request-follow/plan.md`: criteria 34 to 41, "Screens".
4. `plugins/board/src/ui/components/harness-board-page/`: the card and the drawer in the template, `waitingKey` (667), `requestWithApproval` (1038) and the theme; and of teams 11, `plugins/board/src/ui/services/task.service.ts` (`DcfHarnessBoardTaskService`, what the drawer reads), `helpers/actions.ts` (`taskActions`), `helpers/reason.ts` (`taskReason`) and `helpers/format.ts` (`relativeTime`).
5. `src/backend/core/task/pull-request/` and the public methods of slices 2 and 3; `src/backend/server/controllers/tasks.controller.ts` (`isLimitedDevice`, `assertTasksComputerOnly`, `personCheck`); `src/shared/remote/device-routes.ts` (line 241).

## Server

```ts
/** What a card shows of the pull request of its task. */
export interface TaskPullRequestBrief { state?: "open" | "merged" | "closed"; checks: "pass" | "fail" | "pending" | "none"; conflict: boolean; decision?: "approved" | "changes" }
export interface TaskPullRequestView extends TaskPullRequest, TaskPullRequestBrief {
  failed: { name: string; conclusion: string; url?: string }[];
  readAt?: number; problem?: PullRequestProblem | "git-off";
  /** Kept for the person: the 20 newest, the oldest of them first, and how many there are. */
  unsentTotal: number;
  unsent: { id: string; from?: string; text: string; url?: string }[];
}
```
In `types.ts`. `checks` of the brief: any failed → `fail`; else any pending → `pending`; else any → `pass`; else `none`. `TaskView.pullRequestNow?: TaskPullRequestBrief`, answered from the memory of `PullRequestFollowService.reading`, never stored, filled where `lastActivityAt` is filled (teams 13).
`TaskFlowService.pullRequestView(taskId)`: a task with none → `404`, "This task has no pull request".

| Route in `tasks.controller.ts` | Does | Refusals |
| --- | --- | --- |
| `GET :id/pull-request` | `pullRequestView` | `404` |
| `POST :id/pull-request/check` | `readNow`, then `pullRequestView`; a problem is in the answer, not an error | `403` to a limited device, `404` |
| `POST :id/pull-request/send` `{ ids }` | `sendPullRequest`; 1 to 50 texts, else `400`; `approve: personCheck(headers)` | `403`, `400`, `404`, `409` |
| `POST :id/pull-request/finish` | `finishPullRequest` | `403`, `404`, `409` |
In `device-routes.ts`, `DEVICE_UPDATE_SOURCES` has `"Board"`: add it when no slice of teams did, or a limited device never sees a change arrive. And one line after `/tasks/:id/evidence`: `r("GET", "/tasks/:id/pull-request", "read the pull request of a task")`. The three orders are not in the list.
`HarnessUiApi` (`plugins/core/src/ui/api/harness-api.service.ts` and `types.ts`): `taskPullRequest(id)`, `checkTaskPullRequest(id)`, `sendTaskPullRequest(id, ids, approval?)`, `finishTaskPullRequest(id)`.

## Map of the screen

No new component. The two places are of the base: the pills at the end of the card foot (mockup, line 92 and line 166), and, in the drawer, a section between "Decomposed task graph" and "Activity" (mockup, lines 208 to 226), right after "What changed" and before the evidence of teams 11.

**Card**, `harness-board-page.component.html`, in the last line of the card, `theme.cardFoot`, right after the badge `board-card-needs`:

| Part of the base | Component | Exact props | Text | A delivered one |
| --- | --- | --- | --- | --- |
| pill of a card (`ready`, `1 P1`) | `ngx-decaf-badge`, only with a `pullRequest` | `size="small" fill="light"`, `[color]` and `[content]` of the table below, `data-testid="board-card-pull-request"` | below | `harness-board-page.component.html`, `board-card-needs` |

| First that holds | color | Key | en | pt |
| --- | --- | --- | --- | --- |
| `merged` | `success` | `harness.board.pr.merged` | PR #{n} merged | PR #{n} com merge |
| `closed` | `error` | `harness.board.pr.closed` | PR #{n} closed | PR #{n} fechado |
| `conflict` | `error` | `harness.board.pr.conflict` | PR #{n} conflicts | PR #{n} com conflito |
| checks `fail` | `error` | `harness.board.pr.failed` | PR #{n} checks failed | PR #{n} verificações falharam |
| checks `pending` | `warning` | `harness.board.pr.pending` | PR #{n} checks running | PR #{n} verificando |
| decision `changes` | `warning` | `harness.board.pr.changes` | PR #{n} changes asked | PR #{n} pede mudanças |
| decision `approved` | `success` | `harness.board.pr.approved` | PR #{n} approved | PR #{n} aprovado |
| any other | `primary` | `harness.board.pr.open` | PR #{n} open | PR #{n} aberto |

`{n}` is filled as in `harness.board.card.needs`. One pure function, `pullRequestTone(number, brief)`, in `plugins/board/src/ui/helpers/pull-request.ts`, serves the card and the drawer.

**Drawer**, in the template of the board page, a section `[class]="theme.drawerSection"`, `data-testid="board-drawer-pull-request"`, only with a `pullRequest`:

| Part, in this order | Component | Exact props | Theme slot | Text key | Delivered one |
| --- | --- | --- | --- | --- | --- |
| label of the section ("Decomposed task graph" of the base) | `div`, as every section | - | `fieldLabel` | `harness.board.pr.title` | `harness-board-page.component.html:265` |
| state, and the address at its right | `ngx-decaf-badge` as in the card; `a` with `target="_blank"` and `rel="noopener noreferrer"`, only for an `https` address on the `host` of the pull request | `data-testid="board-pr-link"` | `budgetRow` for the row, new slot `link: 'underline'` | `harness.board.pr.openSite` | the badge: `harness-board-page.component.html`, `board-drawer-state`; the link: `plugins/git/src/ui/components/worktrees/worktrees.component.html:4` |
| one row for each failed check: name and conclusion, and its address | `div`; `a` as above for any `https` address | `data-testid="board-pr-failed"` | `costRow`, inside one `div` of `cost`; `costValue` for the conclusion | `harness.board.pr.details` | `harness-board-page.component.html:311` |
| when it was read, or why not | `p` | `role="status"`, `data-testid="board-pr-read"` | `drawerText` | `harness.board.pr.readAt`; `harness.board.pr.never` before the first reading; with a problem, `harness.board.pr.problem.<code>` | the line of the reason in `board-drawer-waiting`, `harness-board-page.component.html:216` |
| kept for the person: who, the text, and its action | `ngx-decaf-harness-markdown` (`@decaf-ts/harness-core/ui/markdown`) as "Activity" of teams 11 draws a text; `ngx-decaf-button` `type="button" fill="outline" size="small"` | `data-testid="board-pr-unsent"`, `board-pr-send` | `drawerText`; the row of the button takes `flex justify-end`, the slot `drawerActions` without `mt-auto`: new slot `sectionActions: 'flex flex-wrap justify-end gap-1.5'` | `harness.board.pr.keptFrom`, or `harness.board.pr.keptProgram` with no `from`; `harness.board.pr.send`; after the last one, when `unsentTotal` is more than what is drawn, a `p` with `drawerText` and `harness.board.pr.keptMore` | the rows of "Activity" of teams 11, `board-drawer-activity`; the button: `plugins/voice/src/ui/components/models/models.component.html:36` |
| actions, at the right: Finish without waiting, then Check now | `ngx-decaf-button` `type="button" size="small"`; both `fill="outline"` | `[disabled]` while one is on its way; `board-pr-finish`, `board-pr-check` | `sectionActions` | `harness.board.pr.finish`, `harness.board.pr.check` | the row `drawerActions` of the same drawer |

Not drawn, with the reason: the number of reviewers and of open conversations of the mockup (line 165) → the decision and what is kept for the person say what has to be done, and the count of the site is one click away.




| Key | en | pt |
| --- | --- | --- |
| `harness.board.pr.title` | Pull request | Pull request |
| `harness.board.pr.openSite` | Open on the site | Abrir no site |
| `harness.board.pr.details` | Details | Detalhes |
| `harness.board.pr.readAt` | Read {time} | Lido {time} |
| `harness.board.pr.never` | Not read yet | Ainda não foi lido |
| `harness.board.pr.keptFrom` | From {name}, not sent to the agent | De {name}, não enviado ao agente |
| `harness.board.pr.keptProgram` | Not sent to the agent | Não enviado ao agente |
| `harness.board.pr.keptMore` | {n} older ones are in "What was said". | {n} mais antigos estão em "O que foi dito". |
| `harness.board.pr.send` | Send to the agent | Enviar ao agente |
| `harness.board.pr.check` | Check now | Verificar agora |
| `harness.board.pr.finish` | Finish without waiting | Concluir sem esperar |
| `harness.board.pr.finishQuestion` | Finish this task? The pull request stays open on the site, and nothing more of it is followed. | Concluir esta tarefa? O pull request continua aberto no site e não será mais acompanhado. |
| `harness.board.pr.loadError` | The pull request could not be loaded. | Não foi possível carregar o pull request. |
| `harness.board.pr.problem.no-program` | It cannot be read: the program gh is not installed. | Não dá para ler: o programa gh não está instalado. |
| `harness.board.pr.problem.signed-out` | It cannot be read: sign in with gh auth login. | Não dá para ler: entre com gh auth login. |
| `harness.board.pr.problem.unreachable` | The site did not answer. It tries again by itself. | O site não respondeu. A leitura é repetida sozinha. |
| `harness.board.pr.problem.not-found` | It was not found, or your account does not see it. | Não foi encontrado, ou sua conta não tem acesso. |
| `harness.board.pr.problem.git-off` | The Git plugin is off. Turn it on to follow it. | O plugin Git está desligado. Ligue-o para acompanhar. |

**States**: loading → the section with `ngx-decaf-spinner name="crescent" color="primary"` and the label `main.loading`, as `plugins/core/src/ui/components/settings/card/card.component.html`; a failure of our server → `ngx-decaf-alert` with `color="danger" [closable]="false" [animated]="false"`, `harness.board.pr.loadError` and a button `settings.retry`, as that same file; no failed check and nothing kept → those rows are not drawn; a limited device → the parts to read are whole; the three orders are drawn as the others of teams 11: a `403` is said in the alert `board-alert`; the Git plugin off → the text `git-off`.

**Behaviour**: `DcfHarnessBoardTaskService` gains the signals `pullRequest`, `pullRequestReading` and `pullRequestFailed`. It reads `taskPullRequest` when a task with one opens, and when its `revision` or `pullRequestNow` changes; an answer for another task is dropped, as it does for the thread. "Check now" uses `checkTaskPullRequest` and draws its answer. "Send to the agent" goes by `requestWithApproval`, which asks the credential only when the server answers `401`. "Finish" asks first with `presentModalConfirm`, in a function beside `confirmBoardCancel` of `helpers/confirm.ts` with its own token, the title `harness.board.pr.finish`, the message `harness.board.pr.finishQuestion` and `buttonColor: "primary"`. After each order the page reads the board again, as after any action of the drawer. While an agent works the drawer has Stop and the other actions of teams 11; this section only shows.


## Tests first

`tests/integration/server/orchestration-pull-request.test.ts` (new; false `gh`, mock model): the statuses of the four routes, `200`, `201`, `400`, `404`, `409`; "a check now reads the site and answers its state"; "a board that is open is told when the state changed, and is not told when it did not".
`tests/integration/server/orchestration-lead.test.ts`: the four rows in the table "every route of the orchestration asks who calls", with `401` and `403`; the reading answers `200` to a limited device, which follows the item `Board` and is told of a change.
`plugins/board/src/ui/helpers/pull-request.spec.ts` (new): the table of the tones, one row each.
`harness-board-page.component.spec.ts` (add): "shows the state, the failed checks with their address, and when it was read"; "an address of another host is text and not a link"; "shows why it cannot be read"; "lists what was kept and sends the one chosen, once"; "says how many older ones there are"; "finishes only after the question"; "check now draws the answer"; "the parts are in the order of the map, and the actions at the right"; "a late answer of another task is dropped"; "the card shows how its pull request stands, and nothing without one".

## Checks

```bash
npm --prefix plugins/core run build && npm --prefix plugins/board run build && npm run build
npx vitest run tests/integration/server/orchestration-pull-request.test.ts tests/integration/server/orchestration-lead.test.ts tests/integration/core/task   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components --include=*.html   # prints nothing
```

## Documentation in the same change

README of the board page; `plugins/board/README.md`; `workdocs/5-HowToUse.md`, the section of slice 2; door 4 to `STATE.md`; `PARITY.md`.

### Rules of a screen (all of them, always)

- `workdocs/ai/specs/features/teams/SCREENS.md` is the rule; read it whole before the first line of the screen.
- Kit only: the components of the map, with the props of the map. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a component, a part or a state that the map does not name. Never a class name of your own as a styling hook, never `[unstyled]` with a class string of your own, never a `className` of look on a select or an input.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), with the slots that the map names. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string. Text contrast of 4.5:1 or more in light and dark.
- Action buttons are aligned to the RIGHT, with the main action last. In a window they go in `<div dcfModalFooter>` with no class.
- Everything works by keyboard; at 390 px nothing is cut and no row scrolls sideways.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A window, a tab or a panel for the pull request; a new component.
- A button that merges, closes or answers on the site.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A connection or an event stream of your own, or a page that asks the server on a timer.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Code that may be taken

None: the screens of the other repository are of another library. Only their behaviour serves, and it is written here.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials. Never call the real `gh`.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-pull-request-follow-4.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, written in `workdocs/ai/specs/STATE.md` with the next free number; The map of the screen, one line for each part, with `same` or `differs - <why>`. anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
