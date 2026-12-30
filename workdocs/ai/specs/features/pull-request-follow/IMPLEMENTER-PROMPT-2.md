# Implementer, slice 2: the task lives until the merge

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 1 of this spec and slice 20 of the teams spec are approved and in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A main task delivered by a pull request stays in review until the pull request is merged. The program looks at it at each interval, ends the task at the merge, and an approval sends what is new to the same pull request.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. A symbol said to be "of teams N" was made by slice N of `workdocs/ai/specs/features/teams/plan.md`. Note `git rev-parse HEAD` before your first change: it is the base commit of the report.

## Read first

1. Load, as the first step: `workdocs/ai/skills/harness-plugin/SKILL.md` with `references/decorators.md` and `references/persistence.md`. Then, for the two fields of the settings, and in this order: `harness-settings` with `references/model.md`, `harness-ui-components`, `decaf-angular`, `decaf-angular-testing`; `decaf-code-smells` before the commit. And `workdocs/ai/specs/features/teams/SCREENS.md`, whole.
2. `workdocs/ai/specs/features/pull-request-follow/plan.md`: criteria 10 to 19 and 40, doors 1 and 3, the drawing of the states.
3. `src/backend/core/task/TaskFlowService.ts`: `approve` and `approveNow` with the pull request (teams 11), `cancel`, `settings` and `configure` (teams 5), the wake (teams 5W), `recover` (teams 13), `useDelivery` (teams 8), and how the checks take the task by a holder and leave its queue (teams 9).
4. `src/backend/core/task/TaskService.ts`: `settle` (912), `say`, `notify` (305); `models.ts`; `types.ts` (`TaskSettlePatch`, `TaskView`).
5. The settings: `harness-plugin-sdk/src/shared/agents.ts` (`AGENTS_SETTINGS_LIMITS` near 109, `AGENTS_SETTINGS_CHOICES` near 137, `effectiveAgentsChoices` near 191), `plugins/agents/src/shared/models/AgentsSettings.ts`, `plugins/agents/src/ui/layout/AgentsLimitsModel.ts` (`TASKS_FIELDS`), `plugins/agents/src/backend/settings.service.ts` (`push`).
6. `src/backend/server/bootstrap.ts`, near 2567, where the flow is initialized and disposed, and `listen()`, where `recover` is called with the answer of `ownsData` (teams 13).

## The field (door 1)

`Task.pullRequest?: TaskPullRequest` with `@prop()`, on `TaskView` too, and in `TaskSettlePatch` as `pullRequest?: TaskPullRequest | null`. `create`, `update`, the routes and the intake of the board sources never take it.
**`src/backend/core/task/pull-request/address.ts`** (new): `pullRequestOf(url: string, number: number): TaskPullRequest | undefined`: `https://<host>/<owner>/<name>/pull/<number>`, and nothing for any other form.
The id of a row of the thread about a pull request is `pr-<number>-<task id>-<what>`.

## The settings (door 3)

| Field | Kind | Rule | Default |
| --- | --- | --- | --- |
| `followPullRequests` | option of `AGENTS_SETTINGS_CHOICES` | `fix`, `ask`, `off` | `fix` |
| `pullRequestSeconds` | number of `AGENTS_SETTINGS_LIMITS` | 15 to 3600 | 30 |

Two fields of the model `AgentsSettings`, written as `talk` (a select) and `stallMinutes` (a number) are there, and the two names at the end of `TASKS_FIELDS`, in this order. The default of an old row comes from the constructor, as for the others. `push` gives both to the flow by `configure`. Add them to the fixtures that list every field: `tests/integration/server/agents-plugin.test.ts`, `AgentsLayoutModel.spec.ts` (which also proves that the two rows are the last of the card, in this order), `settings.handler.spec.ts` and the three stories that have `stallMinutes`.

| Key (`plugins/agents/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `agents.settings.followPullRequests.label` | Pull requests of a team | Pull requests de uma equipe |
| `agents.settings.followPullRequests.help` | What to do when a check fails or somebody comments. The team only sends commits to the pull request; you merge it. | O que fazer quando uma verificação falha ou alguém comenta. A equipe só envia commits para o pull request; quem faz o merge é você. |
| `agents.settings.followPullRequests.options.fix` | Correct and send | Corrigir e enviar |
| `agents.settings.followPullRequests.options.ask` | Correct, and ask me before sending | Corrigir e me perguntar antes de enviar |
| `agents.settings.followPullRequests.options.off` | Only tell me | Só me avisar |
| `agents.settings.pullRequestSeconds.label` | Seconds between two looks at a pull request | Segundos entre duas consultas a um pull request |
| `agents.settings.pullRequestSeconds.help` | From 15 to 3600. | De 15 a 3600. |

In this slice `followPullRequests` changes nothing yet: slice 3 reads it.

**Map of the screen.** Base: this page is in no image; the closest is `workdocs/ui-ux-proposal/images/integrations.png` with `workdocs/ui-ux-proposal/mockups/integrations.html`, lines 105 to 125, the card "Sync rules": a card with its heading, and one row for each rule, label at the left and control at the right. Open both before the first line. The page is the tab "Limits" of the agents, delivered.

| Part of the base | Component | Exact props | Slot | Text | Delivered one |
| --- | --- | --- | --- | --- | --- |
| card "Tasks of a team" | `ngx-decaf-harness-settings-group`, as it is | nothing changes but the list `fields` | - | `agents.limits.tasks` | `plugins/agents/src/ui/layout/AgentsLimitsModel.ts:91` |
| a rule with choices ("Direction") | `ngx-decaf-harness-settings-item`, by `@uielement` in the model | those of `talk`: `type: "select"`, `startEmpty: false`, `options` | of the item | `followPullRequests` | `plugins/agents/src/shared/models/AgentsSettings.ts`, `talk` |
| a rule with a number | the same | those of `stallMinutes`: `type: "number"`, `theme: { required: "hidden" }` | of the item | `pullRequestSeconds` | the same file, `stallMinutes` |

States: reading, failure with Retry, a refused value and a limited device are the ones that the card already draws (`plugins/agents/src/ui/handlers/settings.handler.ts`); the agents plugin is locked, so never off. The card and the worktrees have their own map below.

## The reader

**`src/backend/core/task/pull-request/PullRequestFollowService.ts`** (new), `@service("harness-task-pull-requests")`:
```ts
export interface PullRequestReading { state?: PullRequestState; problem?: PullRequestProblem | "git-off"; readAt?: number }
initialize(deps: { tasks: TaskService; flow: TaskFlowService }, ...args): () => void
begin(...args): Promise<void>
follow(taskId: string): void
unfollow(taskId: string): void
readNow(taskId: string, ...args): Promise<PullRequestReading>
/** The delivery changed: arm the timer again. */
wake(): void
reading(taskId: string): PullRequestReading
```
- `begin` reads the tasks once and follows each one with a `pullRequest` that is not `done` nor `cancelled`. Before it, `follow` only keeps the id and no timer is armed: a server that does not own the data root, and a command of one shot, never call it. The flow calls `follow` and `unfollow`. The set, the readings and the failures are in memory only.
- **One** `setTimeout`, `unref`, for the whole service, armed for the earliest task that is due, and none with an empty set. It reads the due ones one after the other. `readNow` for a task already being read waits for that reading.
- A task is due `pullRequestSeconds` after its last reading, read from `flow.settings()` each time it is armed; after `n` failures in a row, `pullRequestSeconds * 2^n`, at most 600 seconds.
- A good reading is kept and given to `flow.pullRequestRead(taskId, state)`, **which is started and never awaited**, its failure logged: it enters the queue of the task, and `approveNow` calls `readNow` from inside that queue, so waiting for it would never end. `readNow` answers as soon as the site did. A failure keeps the last state, adds `problem`, and gives nothing to the flow. The service asks the flow for the delivery of the moment, `flow.delivery(): TaskDelivery | undefined`, public and new. None, or one without `pullRequestState`: `problem: "git-off"`, and no timer until `flow.useDelivery` is called again, which calls `wake()` of this service.
- When what a card shows changed (state, conflict, decision, or the count of checks by result), or `problem` changed, call the new public `TaskService.touch(taskId)`, which only runs `notify()`: the page reads the board again. A reading with nothing new touches nothing.
- The disposer clears the timer; a reading on its way is dropped.
This is the only timer: the site cannot call this computer, so the server asks it.

## The flow

Two private functions of `TaskFlowService`:
- `following(task)`: the task is `in_review`, has no holder, and `waiting` is `{ on: "external", who: "pull-request" }`.
- `sent(task)`: whether everything of the folder was sent: `delivery.head(worktree)` (teams 8) is equal to `facts.pushed` of the last row of the thread that has it, read with `TaskService.wholeThread` (teams 11), as every reading of the thread here. No folder, or `delivery.present(worktree)` is `false`: `true`.

**`approveNow`**, the branch of the pull request:
1. The task has no `pullRequest`: `delivery.pullRequest(...)` as today. `ok` → row `merge` with `facts: { url, number }` as today; `settle` with `pullRequest: pullRequestOf(url, number)`, `status: "in_review"`, no holder, and then `sendCommits` below, since an answer "it already exists" pushes nothing. An address that `pullRequestOf` does not read → the task is `done` as before this slice, with a `warning` row "The address of the pull request was not understood; it is not followed.".
2. It has one: `readNow`. Not read → `TaskTransitionError` "The pull request could not be read: <problem>". Open → `sendCommits`. Merged and `sent` → `finishMerged`. Merged with something not sent, or closed → `pullRequest: null` and item 1, which opens another.
A task with a holder is not approved by a person, as teams 11 refuses it (`409`), so two approvals at once send once. Rows and `next()` as in any approval. The approval of the person writes the `status` row that approvals write today: slice 3 counts from it.

**`sendCommits(task)`**: first, when the program calls it and not the person, the rule of item 5 of teams 10 ("merges only what was reviewed") as it is there, the newest `facts.head` and the row `moved` included: when it does not pass, nothing is sent. Then, the push may take minutes, so it never runs in the queue of the task nor in the request of the route, as the checks. Take the task (`holder: "pull-request-<uuid>"`), `waiting: { on: "external", who: "program", why: "Sending the work to pull request #<n>" }`, leave the queue, call `delivery.updatePullRequest({ workspaceId, path: worktree.path, base: worktree.base, ref })`, enter the queue again and use the result only when that holder still holds the task:
- `ok` → row `status`, id `...-sent-<head>`, text `Sent to pull request #<n>: <head, 7 characters>` or `Pull request #<n> is open`, `facts: { pushed: head, number }`; no holder; `waiting: { on: "external", who: "pull-request", why: "Pull request #<n> is open" }`; `follow`;
- `behind` → `delivery.bring({ path, branch: worktree.branch, from: "branch", base, ref })`: `ok` → `checkAndSend` below; a conflict or a failure → no holder, `waiting: { on: "person", who: "person", why: "Somebody else sent commits to pull request #<n>, and they conflict in: <files>" }`, or `"The commits of pull request #<n> could not be brought in: <detail>"`;
- `ended` → no holder; `readNow` says the rest;
- `refused` → no holder; `waiting: { on: "person", who: "person", why: "Pull request #<n> did not take the commits: <detail>" }`.
**`checkAndSend(task)`**, private, after the program brought commits in with no conflict: a `status` row with `facts: { head }`, the new `delivery.head(worktree)`, as teams 10 says of a branch that the program itself changed; then the checks of teams 9, by the same holder and with the same results (one that fails goes to who works, by `failed`). They pass → `sendCommits` when the person ordered it or the setting is `fix`, else the task waits for the person. The person ordered it when the last row with `facts.step` equal to `pull-request` came after the last `report` and has `by: "person"`: `approveNow` writes this `status` row, `facts: { step: "pull-request", by }`, before `sendCommits` and before it opens one, so it holds after a restart. No reviewer and no model is called: what was reviewed did not change, and what came in is of others.
In `reviewed` (teams 10) nothing changes in this slice: a main task corrected after "Ask for changes" waits for the person, whose approval sends.
The holders of this spec are not of the agent, as those of the checks and of a review: a message that comes while one is there waits, and is told when that work ends and before its result is used (teams 9).
**The wake** (teams 5W): a task that waits for `pull-request`, or for the person with `external`, counts as stopped, not as one that can still move by itself: it holds back no notice of another task.

**`pullRequestRead(taskId, state)`**, in the queue of the task. The task ended, or has no `pullRequest` → `unfollow`. It has a holder, or is `in_progress` or `blocked` → nothing. In review:
- `merged`: `sent` → `finishMerged`; else, unless `waiting.why` is that text already, `waiting: { on: "external", who: "person", why: "Pull request #<n> was merged, and the folder has work that is not in it. Approve to open another one." }` and row `status` `...-merged`;
- `closed`: unless `waiting.why` is that text already, `waiting: { on: "external", who: "person", why: "Pull request #<n> was closed without a merge. Approve to open another one, or cancel the task." }` and row `status` `...-closed-<head>`;
- `open`, and `waiting` is `external` for `person` → back to `{ on: "external", who: "pull-request" }`.
A write only when something changes: a reading with nothing new writes no row and no task.

**`finishMerged(task)`**: run `summarize(task)` (teams 8) again and store it, so that the summary has the corrections, with `commit` the one of the merge on the site when it is known; a failure is a `warning` row, as there. Row `merge`, id `...-merged`, text `Pull request #<n> was merged`, `facts: { number, url, commit? }`; `afterMerge(task, { pushed: <last facts.pushed> })`, the private function of teams 16B, which follows the choice of the task, of the main task or of the setting (remove both, keep the branch, keep both) and stores `folderKept`: it gains this optional second argument and hands `pushed` to `close`; without it nothing changes for its other callers. A refusal gives a `warning` row and the task ends all the same; `status: "done"`, no waiting; `unfollow`; `next()`. Then the copy of the person, outside the queue of the task and not awaited by it: `delivery.bring({ path: <folder of the workspace>, branch: worktree.base, from: "base", base: worktree.base, ref, onlyAhead: true })`; `ok` → a `status` row `Your copy of <base> is up to date.`; any other → `Your copy of <base> does not have it yet: bring it with git pull.`. It never stops the end of the task.

**`finishPullRequest(taskId, order, ...args)`**, public: not `in_review`, with a holder, or with no `pullRequest` → `TaskTransitionError`. Else as `finishMerged`, with the row `status` `Finished by you; pull request #<n> stays as it is on the site`, and `afterMerge` only when `sent`; not `sent` → the folder stays, with a `warning` row that says where.

**`removeFolder`** (teams 16B): for a task with a `pullRequest`, `close` receives `pushed` too, or a folder kept after one squashed merge could never be removed.
**`cancel`**: a task with a `pullRequest` → `unfollow`, `close` with `pushed`, and a `status` row `Pull request #<n> stays open on the site`.
**`recover`** (teams 13), a rule before its rule 4: a task with a `pullRequest`, in review, and `waiting.on` `external` **and** `waiting.who` `program` → no holder, then `checkAndSend`, never `sendCommits` alone: the stop may have come after a branch was brought in and before its checks. The site says whether the commits were already there. A task with a `pullRequest` that waits for `checks` or `folder` is of rule 8 of teams 13, as any other: its checks run again. The other tasks that wait for a pull request need nothing: no other rule fits them, and the service follows them when it begins.
**`next()`** needs no change: what waits for the main task waits for `done`.

**Boot**: `Service.get<PullRequestFollowService>("harness-task-pull-requests").initialize(...)` right after the flow in `bootstrap.ts`, and its disposer beside `stopTaskFlow`; `begin()` in `listen()`, after `recover` and only when `recover` ran. Import the module there, as `BoardSourceRegistry` is imported (line 35).

## The board and the worktrees, what the wait needs

Read first `plugins/board/src/ui/helpers/actions.ts` (teams 11), `waitingKey`, and `plugins/git/src/ui/components/worktrees/worktrees.component.ts`. Load also `decaf-angular-component` and `decaf-angular-styling`.

**The badge of the waiting** (teams 4C: one badge of state on a card): `waitingKey` (`harness-board-page.component.ts`, 667) answers `pullRequest` when `waiting.on` is `external` and `waiting.who` is `pull-request` or `program`, and `person` when `waiting.who` is `person`, as teams 9 wrote for any `on`.

| Key (`plugins/board/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.board.waiting.pullRequest` | Waits for the merge | Espera o merge |

**`taskActions`** (`helpers/actions.ts`, teams 11): "Approve" applies also when `waiting.on` is `external` and `waiting.who` is `person`, and never when it is `pull-request` or `program`; "Ask for changes" applies also when `waiting.who` is `pull-request`; "Cancel task" as it is. On the server `requestChanges` already takes a task in review with no holder.

**The folder of a task that waits** (criterion 42): `GitWorktree` (`plugins/git/src/shared/contracts.ts`) gains `taskId?: string`, filled where `GitBranchService` answers `worktrees` with the `taskId` of the `WorkspaceRecord` of that path (teams 8), read from the registry of the workspaces that `workspace-gate.ts` already asks. In `plugins/git/src/ui/components/worktrees/worktrees.component.ts`, a row with `taskId` is never in `unused()`, its maker is `task` with the text `harness.git.worktrees.madeByTask` (en "Made for a task of the board", pt "Feita para uma tarefa do quadro", in `plugins/git/src/ui/i18n`), and its menu has no Remove: the program closes it with its task. This holds while the task is not `done` nor `cancelled`: the component reads `HarnessUiApi.tasks()` together with the conversations, and looks for the id; tasks that could not be read count as open. A folder that stayed after its task ended is as any other.

**Map.** Base: `workdocs/ui-ux-proposal/images/board.png` with `mockups/board.html`, lines 88 to 104 and 235 to 238; open both. Nothing new is drawn: three parts that are there take another text or another moment.

| Part of the base | Component | Exact props | Slot | Text | Delivered one |
| --- | --- | --- | --- | --- | --- |
| state of a card ("running") | the `ngx-decaf-badge` that is there | nothing changes | - | `harness.board.waiting.pullRequest`, `harness.board.waiting.person` | `harness-board-page.component.html`, `board-card-waiting` |
| "Approve step" and the menu of the drawer | the buttons and the menu of teams 11, by `taskActions` | nothing changes | - | the ones of today | `harness-board-page.component.html`, `board-actions-more` |
| Settings, Worktrees, the row of a folder of a task (in no image; the page is delivered) | the `span` of who made it, and the menu that is there | nothing changes | `meta` | `harness.git.worktrees.madeByTask` | `plugins/git/src/ui/components/worktrees/worktrees.component.html`, `worktrees-maker` |

States: the ones of the two screens as they are; with the board off nobody opens the drawer, and the folder keeps its mark.

## Tests first

`tests/integration/core/task/task-pull-request.test.ts` (new; fake delivery and fake clock; the store of `support.ts`): "a pull request that opens leaves the task in review, and what waits for it does not start"; "merged with everything sent ends the task, closes the folder and starts what waited"; "the folder and the branch follow the choice after a merge on the site" (a table of the three choices, on the task and by the setting; a kept folder is then removed by `removeFolder`); "merged with work not sent waits for the person, and the approval opens another"; "closed waits for the person, and opened again it is followed again"; "an approval with an open one sends and does not open another"; "commits of somebody else are brought in and the checks run again"; "a refusal waits for the person with its reason"; "cancel leaves it open on the site and says so"; "finished by the person ends it, and work not sent keeps the folder"; "a reading while an agent works changes nothing"; "the same reading twice writes nothing"; "cancel does not wait for the push, and its result is ignored"; "two approvals at once send once"; "an approval cut after the site made the pull request finds the same one"; "a folder that is gone does not hold the end"; "the copy of the person moves ahead after the merge, and one with work of its own is left and told".
`tests/integration/core/task/pull-request-follow-service.test.ts` (new; fake clock): "reads one at a time, at the interval of the setting"; "a failure waits twice as long, up to 10 minutes, and changes no task"; "none to follow arms no timer"; "two asks for one task make one reading"; "git off reads nothing and says so; on again, it goes on"; "a service made again follows what did not end"; "a sending cut by a stop is sent again" (with `recover`); "a stop in the middle of the checks of a correction runs them again and sends nothing before"; "a change of the interval holds at the next reading"; "before begin nothing is read"; "an approval that reads the site from inside the queue of its task ends".
`tests/integration/core/task/task-decision.test.ts` (teams 11): in "a pull request keeps the branch and stores its address" the status after the approval is now `in_review`, and the task has its `pullRequest`; change only that.
`tests/integration/server/agents-plugin.test.ts` (add): the two fields, their defaults and their refusals.
`plugins/board/src/ui/helpers/helpers.spec.ts` (teams 11; add): the new rows of `taskActions`. `harness-board-page.component.spec.ts` (add): the new states in its table "shows each action only when it applies"; "a task that waits for its pull request says so, and one that waits for the person says that".
`plugins/git/src/ui/components/worktrees/worktrees.component.spec.ts` (add): "the folder of an open task is never unused and has no Remove"; "the folder of an ended task is as any other". `tests/unit/plugins/git/task-worktree-mark.test.ts` (new): "a folder of a task has the id of its task, and the others none".

## Checks

```bash
npm --prefix harness-plugin-sdk run build && npm --prefix plugins/agents run build && npm --prefix plugins/git run build && npm --prefix plugins/board run build && npm run build
npx vitest run tests/integration/core/task tests/unit/plugins/git tests/integration/server/agents-plugin.test.ts tests/integration/server/orchestration-lead.test.ts tests/integration/server/orchestration-worktrees.test.ts   # all pass
npm run test:frontend -- '../../../plugins/agents/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/git/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/import-boundaries.test.ts tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/own-texts.test.ts   # all pass
grep -rn 'setInterval' src/backend/core/task   # prints nothing
grep -rln 'setTimeout' src/backend/core/task/pull-request   # prints only PullRequestFollowService.ts
```

## Documentation in the same change

`src/backend/core/AGENTS.md` (`task/pull-request`); `plugins/agents/README.md` (the two settings); `workdocs/5-HowToUse.md`, a section "A team that delivers by pull request"; doors 1 and 3 to `STATE.md`; `PARITY.md`.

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

- Telling an agent anything that was read: slice 3.
- A table of pull requests, or the state of the site stored in the task.
- Merging, closing or answering on the site.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- A connection or an event stream of your own, or a page that asks the server on a timer.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Code that may be taken

The behaviour comes from a repository of the owner. When the message that sends you gives a code map, its section A2 names the files and lines that may be copied and adapted, and the ones that may not. Without it, this page is enough: write it from here.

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
3. Write `workdocs/ai/reports/REPORT-pull-request-follow-2.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, written in `workdocs/ai/specs/STATE.md` with the next free number; The map of the screen, one line for each part, with `same` or `differs - <why>`. anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
