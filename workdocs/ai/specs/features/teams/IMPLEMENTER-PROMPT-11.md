# Implementer, slice 11: the person decides

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 4C and 10 are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** In the drawer of a card the person sees everything about the task and decides: approve, ask for changes, stop the agent, review again, try again, cancel, open the conversation of the agent. A finished task still shows what it changed. The main task goes to the base branch, or to a pull request.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

0. The code to take for this slice is in `workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S11: read its "Rules for who copies" too.
1. `workdocs/ai/specs/features/teams/plan.md`: criteria 69 to 75, 142 to 148 and 192, "Three ways to end a turn". `plugins/core/src/ui/components/menu/README.md`.
2. `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html`, the drawer (the elements whose `data-testid` starts with `board-drawer`), and its theme.
3. `src/backend/core/task/TaskFlowService.ts` (`approve`, `retry`, `reviewed`), `delivery.ts`.
4. `plugins/git/src/backend/services/GitPullRequestService.ts`: `view` (273) gives the values to confirm, `create` (735) takes them; `plugins/git/src/shared/contracts.ts` (line 135) has the body.
5. `plugins/agents/src/ui/components/run/run.component.ts`, near line 487: how the events of a stored conversation become entries.

## Server

**`TaskFlowService`**
- `requestChanges(taskId, order: TaskOrder & { text: string })`: only from `in_review` (or `blocked`) with no holder; row `message` in the thread, author `person`; `rounds: 0`, `attempts: 0`; then `tell` with `The person asks for changes:` and the text; `tell` already knows an agent from a lead. The row is told by this `tell`, so it is not one of the messages that wait: the id of the message is `task-message-<id of the row>`.
- `approve`: when `order.by` is `person`, by the button, by the route or by dragging to "Done": with a holder → `409` "The program is still checking this task"; with `waiting.messageId` → `409` "It waits for an answer". The approval that the program gives does not ask it. A main task with an open subtask → `TaskTransitionError` "Still open: <titles>". The base branch is protected (`worktree.base` of the task, or the branch checked out when it has no folder of its own; `protectedBranches` of `settings()`, read by the new pure function `isProtected(branch, list)` in `src/backend/core/task/protectedBranches.ts`: names separated by commas, trimmed, empty ones left out; `*` in a name stands for any text, `/` included, every other character for itself, and the whole name is compared) → only `order.by === "person"` passes; the program leaves it waiting: "The branch <name> is protected".
- **Without a folder of its own** (`worktrees` false, or no git): the change to review and to show is `delivery.changes(root, baseCommit)`; approving merges nothing and commits nothing. The main task works in no folder, so it takes its own `worktree` (with `baseCommit`) when its first code subtask starts: its change is the one of the whole request. While a code task of the workspace is `in_review` with its change in that folder, no other **code** task of that workspace starts: its change would mix with this one. It says `waiting: { on: "folder", who: <that task>, ... }`, as in slice 8, and `next()` takes it when that one ends. A task that is `in_progress` with no holder, at rest until its subtasks end, stops nobody, or its own subtasks could never start.
- **Pull request** (`rules.delivery === "pull-request"`, main task): add to `TaskDelivery` `pullRequest?(request: { workspaceId: string; path: string; base: string; title: string; description: string }): Promise<{ ok: true; url: string; number: number } | { ok: false; reason: string }>`. `approve` by the person calls it instead of `merge`; `ok` → row `merge` with `facts: { url, number }`, the folder and the branch **stay**, the task is `done` (the spec `pull-request-follow` changes this later: here it is so); not `ok` → stays in review with the reason. In `GitTaskDeliveryService`: `view(workspaceId, { worktree: path, base })`, with `base` = `worktree.base`, or the default branch of the repository would receive it; then `create(workspaceId, <host, remote, repository, baseRepository, branch, base, head and remoteHead of the view, title, description, draft: false>, { worktree: path })`; with no delivery that has it → not `ok`, "Git is off"; a `blocked` or a refusal code becomes the `reason`. Only an approval by the person reaches it: the push is his order.
- **`review(taskId, order: TaskOrder)`**, the "Review again": only for a code task `in_review` with no holder, of a team where `reviewerOf` gives one; else `409` with "This task has no reviewer" or "This task is not in review". An empty change → `409` "There is nothing to review". Else `rounds: 0`, `attempts: 0`, a `status` row "The person asked for another review", and the step of slice 10 that starts a review, without its rule of the same change: the person asked. The checks do not run again. Route `POST /tasks/:id/review`, `personCheck(headers)`, `403` to a limited device.
- **The thread by page**: `TaskService.thread(taskId, page?: { before?: string; limit?: number }, ...args): Promise<{ rows: TaskMessageView[]; more: boolean }>`: the newest `limit` rows (50 when absent, 1 to 200), older than the row `before`, answered from the oldest to the newest. The rules of the program that need the whole thread call the new `TaskService.wholeThread(taskId)`, which is the present body of `thread`. `GET /tasks/:id/thread?before=&limit=`: `400` for a `limit` out of the range or a `before` that is not of this task.
- `evidence(taskId)`: `{ checks, verdicts, change?: { stat, files, patch? } }` made from the thread and, while the folder exists, from `delivery.changes`; when the folder is gone, `files` from the last row `merge` that has them, with no `stat` and no `patch`; and `finished`, the summary that slice 8 stored, when the task has one. Route `GET /tasks/:id/evidence`, `200`, `401`, `404`; add it to `device-routes.ts` as a reading.

**Routes**: `POST /tasks/:id/request-changes` `{ text }` (1 to 20,000; else `400`), `personCheck(headers)`, `403` to a limited device.

## Screen

The drawer stays where it is, in the board page, and takes the parts and the order of the map. No new component. What it needs beside the markup goes out of the component file:
- **`plugins/board/src/ui/services/task.service.ts`** (new), `DcfHarnessBoardTaskService`, in `providers` of the board page: `open(task: TaskView | null)`; signals `rows`, `more`, `evidence`, `reading`, `failed`; `earlier()` reads the page before; `retry()`. It reads the thread and the evidence when a task opens, and again when the `revision` or `noteAt` of the open task changes (the second field comes in slice 13B: compare it now, it is `undefined` until then), keeping the older pages already read. An answer that comes for a task that is no longer the open one is thrown away.
- **`plugins/board/src/ui/helpers/actions.ts`** (new), `taskActions(task: TaskView, own: readonly string[]): { main?: TaskAction; menu: TaskAction[] }`, from the map of the code, by the table below.
- **`plugins/board/src/ui/helpers/reason.ts`** (new), `taskReason(task: TaskView): { key: string; params: Record<string, string | number> } | null`, from the map: the one line that says why a card is where it is. In this order: `held` above 0 → `reason.held`; `stoppedBy` `person` → `reason.stoppedPerson`; `stoppedBy` `agent` → `reason.stoppedAgent`; `waiting.why` → `reason.why` with it; `done` with `rounds` above 0 → `reason.approvedRound`, `n` = `rounds` + 1; `done` with `hasSummary` → `reason.done`; else `null`.
- `relativeTime` and `shortId` go to `plugins/board/src/ui/helpers/format.ts`.

| Action | Applies when | Where |
| --- | --- | --- |
| Approve | `in_review`, no holder, `waiting.on` is `person` and `messageId` is absent | the main button |
| Try again | `blocked`, or `waiting.on` is `folder` with `waiting.who` `person` | the main button when Approve does not apply, else the menu |
| the actions that slice 3 kept for a card with no team (`nextActions()`) | as today | the first is the main button when neither of the two applies; the others in the menu |
| Open conversation | `sessionId` exists. With a `runId` (the agent of a task) it opens the window below: that conversation has a hidden workspace and no page. With none (the lead, or a conversation the person linked) it goes where `openSession` goes since slice 1. It takes the place of the button that calls `openSession` today: there is one | a button before the main one |
| Stop the agent | `in_progress`, with a `holder` (an agent that goes on has one, slice 5W), and not a review | the menu |
| Ask for changes | as Approve | the menu |
| Review again | a code task `in_review`, no holder, of a team (`teamId`) | the menu |
| Cancel task | not `done`, not `cancelled` | the menu, last, `danger: true`, `separatorBefore: true` |

**The conversation, to read only**: a `ngx-decaf-harness-modal` (`size="large"`) in the board page. The component that draws one is of the agents plugin, and the board may not import it, so it comes by a slot: the board declares `orchestration.conversation` with `registerPanelSlots` (copy `plugins/providers/src/ui/slots.ts` and `components/tabs/tabs.registry.ts`), and the agents plugin gives it in a new file `plugins/agents/src/ui/panels.ts` (copy `plugins/usage/src/ui/panels.ts`), listed in `panels` of `plugins/agents/src/ui/plugin.ts`, with the component that exists, `DcfHarnessAgentsRunConversationComponent` (`plugins/agents/src/ui/components/run/conversation.component.ts`). It gains one input, `readonly sessionId = input<string | undefined>(undefined);`: with it, the component reads by itself and draws what it read in place of `transcript` and `loading`; without it nothing changes. It reads the events of the session as `run.component.ts` does and makes the entries with `entryFromSessionEvent`. It follows the conversation with `HARNESS_PAGE_UPDATES.observe(SESSION_UPDATES, sessionId, ...)`. The pieces of that item are `{ channel, data }`, not the frames of a run (`src/backend/server/updates/SessionSource.ts`): of the channel `session/event`, `data` is one event, added by `entryFromSessionEvent` when its `seq` was not seen; the pieces of text are passed over; no piece means read again. What arrives while it reads waits for the end of the reading. The board draws the entry of the slot with `NgComponentOutlet`, with the `injector` of the entry and `inputs: { sessionId }`. With the agents plugin absent (it is locked, so never) the button does not show. The same window opens the conversation of a review, from its verdict (`facts.sessionId`).

`HarnessUiApi`: `taskEvidence(id)`, `requestTaskChanges(id, text)`, `messageTask(id, text)`, `reviewTask(id)`, `taskThread(id, { before?, limit? })`; `stopTask(id)` exists since slice 5B.

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/board.png` and `mockups/board.html`, the drawer (`drawer`), and the text 5.4 of `stage-2-ui-ux-proposal.md`. Every slot is of `plugins/board/src/ui/components/harness-board-page/theme.ts`; the examples are of its html, today.

| Part of the base, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| **Head.** identifier | `span` | `data-slot="drawer-id"` | `cardId` | - | the drawer of today |
| priority | `ngx-decaf-badge` | the ones of the card (slice 4C) | - | `priorityCode` | the card |
| state | `ngx-decaf-badge` | the ones of the card, `data-testid="board-drawer-state"` | - | `statusLabel` | the card |
| close | `ngx-decaf-button` | `type="button" fill="clear" color="default" size="small" iconOnly icon="x"`, `[ariaLabel]`, `data-testid="board-drawer-close"` | after `spacer` | `harness.common.close` | `MOULD.md`, "Row icon action" |
| title | `h2` | `data-testid="board-drawer-title"` | `drawerTitle` | - | today |
| parent, source, branch | `p` | `data-testid="board-drawer-meta"` | `drawerMeta` | as today | today |
| *ours:* why it waits, or stopped | `ngx-decaf-badge` and `p` | `data-testid="board-drawer-waiting"` | `drawerSection`, `drawerText` | `waitingText`, `taskReason` | today |
| description | label and `p` | `data-testid="board-drawer-description"` | `fieldLabel`, `drawerText` | `harness.board.drawer.description` | today, near the end |
| criteria | label and `ul` | `data-testid="board-drawer-acceptance"` | `fieldLabel`, `drawerText` | `harness.board.drawer.acceptance` | the same |
| **Assigned agent**: avatar, name, who is above, live | the box of today; `ngx-decaf-badge` `size="small" fill="light" color="primary"` while it runs | `data-testid="board-drawer-assignee"` | `assignee`, `avatar`, `assigneeName` | `harness.board.drawer.assignee`, `under`, `harness.board.card.running` | today |
| give it to an agent or to a workflow, only for a card with no team that does not run and is not ended | the two `ngx-decaf-label` + `ngx-decaf-select` and their `ngx-decaf-button`, now `fill="outline" size="small"` | the test ids of today | `drawerSection` | as today | today |
| **Decomposed task graph** | one `ngx-decaf-button` for each, as today | `data-testid="board-drawer-graph"` | `graphNode`, `nodeTone` | `harness.board.drawer.graph` | today |
| *ours, in the place of "evidence":* what changed: the summary of a finished task (files with + and -, commits), else the change | `ngx-decaf-harness-chat-code-block` with `[code]` = the patch, `language="diff"`, `[filename]`, `[wrapToggle]="true"`; a list of files when the patch is absent. Not the inline diff of the core: it takes two texts | `data-testid="board-drawer-change"`; `board-summary-files`, `board-summary-none` | `drawerSection`, `mono` | `change`, `noChange`, `changeTooLarge`, `summary*` | `plugins/core/src/ui/components/code-block/README.md` |
| evidence: checks and verdicts | `ngx-decaf-badge` for each (`pass` and `approve` `success`; `fail`, `timeout` `error`; `changes` `warning`; `failed` `light`), and the same code block for the last lines of a failed check | `data-testid="board-drawer-evidence"` | `drawerSection` | `evidence` | the card |
| **Activity**: "Show earlier", then the thread, the newest at the end | `ngx-decaf-button fill="clear" size="small"`; `ol` with `ngx-decaf-harness-markdown` (`@decaf-ts/harness-core/ui/markdown`) in each row, author and hour; a verdict has a `ngx-decaf-button fill="clear" size="small"` that opens its review. The author is `person`, `program`, or the id of an agent, drawn with the name of its profile | `data-testid="board-drawer-activity"`, `board-thread-earlier`, `'board-thread-review-' + id` | `timeline`, `tl`, `tlTime` | `thread`, `earlier`, `openReview` | today |
| **Tokens, cost, cap** and rounds | as today | `data-testid="board-drawer-cost"` | `cost`, `costRow` | as today | today |
| *ours:* message to the agent, for a task not ended that has an agent | `ngx-decaf-label` + `ngx-decaf-text-area` + `ngx-decaf-button color="primary" size="small"` in a row `justify-end` | `data-testid="board-message"`, `board-message-send` | `drawerSection` | `message`, `messageHelp` or `messageHeld`, `send` | `plugins/agents/src/ui/components/notes/notes.component.html` |
| **Buttons**, at the right: the menu, Open conversation, the main one last | `ngx-decaf-button` with `icon="dots" iconOnly` and `ngx-decaf-harness-menu`; `ngx-decaf-button fill="outline" size="small"`; `ngx-decaf-button color="primary" size="small"` | `data-testid="board-actions-more"`, `board-actions-menu`, `board-open-session`, `'board-action-' + name` | `drawerActions` | below | `plugins/files/src/ui/components/tab/tab.component.html:29` |
| window "What has to change?" | `ngx-decaf-harness-modal` with `ngx-decaf-text-area`; in `dcfModalFooter` with no class: Cancel, then Send | `data-testid="board-changes"`, `board-changes-send` | - | `changes.title`, `send` | `plugins/board/src/ui/components/new-task/new-task.component.html` |
| "Chat about this task", for a card with no team | in the menu, with "Clear routing" | the test ids of today | - | as today | today |

The two blocks of the budget become one: the second, at the end of the drawer today, has no value in it and leaves. The button "Close" at the foot leaves too: the head has one. On the card, `taskReason` is one line under `card-meta`, `data-testid="board-card-reason"`, slot `cardMeta`, cut to one line with its whole text in `title`.

| State | What is drawn |
| --- | --- |
| reading the thread or the evidence | `ngx-decaf-spinner name="crescent" color="primary"` in the place of the part |
| it failed | `ngx-decaf-alert color="danger" [closable]="false" [animated]="false"` with a `ngx-decaf-button fill="outline" size="small"` (`settings.retry`); the rest of the drawer stays |
| nothing said yet, or no change | the text of the part (`drawerText`) |
| an action refused | the alert of the page (`board-alert`), with the reason of the server; the card does not change |
| limited device | the parts to read are whole; an action answers `403`, said in the alert |

### Texts, `plugins/board/src/ui/i18n`

| Key | en | pt |
| --- | --- | --- |
| `harness.board.drawer.acceptance` | How to know that it is done | Como saber que está feito |
| `harness.board.drawer.change` | What changed | O que mudou |
| `harness.board.drawer.noChange` | No file changed. | Nenhum arquivo mudou. |
| `harness.board.drawer.changeTooLarge` | The change is too large to show here. Files: | A mudança é grande demais para mostrar aqui. Arquivos: |
| `harness.board.drawer.evidence` | Checks and reviews | Verificações e revisões |
| `harness.board.drawer.thread` | Activity | Atividade |
| `harness.board.drawer.message` | Message to the agent | Mensagem para o agente |
| `harness.board.drawer.messageHelp` | The agent reads it when its turn ends. | O agente lê quando o turno dele terminar. |
| `harness.board.action.send` | Send | Enviar |
| `harness.board.action.changes` | Ask for changes | Pedir mudanças |
| `harness.board.action.conversation` | Open conversation | Abrir conversa |
| `harness.board.changes.title` | What has to change? | O que tem de mudar? |
| `harness.board.author.person` | You | Você |
| `harness.board.author.program` | Program | Programa |
| `harness.board.drawer.under` | under {name} | abaixo de {name} |
| `harness.board.drawer.earlier` | Show earlier | Mostrar anteriores |
| `harness.board.drawer.openReview` | See this review | Ver esta revisão |
| `harness.board.drawer.messageHeld` | The agent is stopped. When you send, it goes on: it reads this first, and then the {n} messages that waited. | O agente está parado. Ao enviar, ele continua: lê isto primeiro e depois as {n} mensagens que esperavam. |
| `harness.board.drawer.summary` | {files} files, {commits} commits, +{added} -{removed} | {files} arquivos, {commits} commits, +{added} -{removed} |
| `harness.board.drawer.summaryMore` | Only the first {n} files are listed. | Só os primeiros {n} arquivos estão na lista. |
| `harness.board.drawer.summaryNone` | This task ended before the summaries existed. | Esta tarefa terminou antes de existirem os resumos. |
| `harness.board.action.more` | More actions | Mais ações |
| `harness.board.action.stop` | Stop the agent | Parar o agente |
| `harness.board.action.review` | Review again | Revisar de novo |
| `harness.board.reason.held` | Stopped by you. {n} messages wait until you write. | Parada por você. {n} mensagens esperam você escrever. |
| `harness.board.reason.stoppedPerson` | Stopped by you. It goes on when you write. | Parada por você. Continua quando você escrever. |
| `harness.board.reason.stoppedAgent` | Stopped by the lead. | Parada pelo líder. |
| `harness.board.reason.why` | {why} | {why} |
| `harness.board.reason.approvedRound` | Approved in round {n}. | Aprovada na rodada {n}. |
| `harness.board.reason.done` | Done and merged. | Concluída e incorporada. |

`harness.board.action.review` exists with the text "Send to review" for a card with no team: that one becomes `harness.board.action.toReview`, in both languages, and `nextActions()` uses it.

## Tests first

`tests/unit/core/task/protected-branches.test.ts` (new) and `task-decision.test.ts`: "a protected branch may be a pattern" (`main` is itself only; `release/*` takes `release/1.0` and `release/a/b`, not `release`; `a.b` does not take `axb`; an empty list protects none).
`tests/integration/core/task/task-decision.test.ts` (add to the list below): "review again starts the rounds again, and refuses with nothing to review"; "the thread is read by page" (120 rows: 50, 100, 120; a row that arrives between two pages is not lost nor repeated).
`tests/integration/core/task/task-decision.test.ts`: "a main task with an open subtask is not approved, and names it"; "a protected branch waits for the person also when the reviewer approved and the team lets it"; "changes asked reach the agent in the same conversation and start the rounds again"; "with no folder, approving merges nothing, and the next code task waits until then"; "a pull request keeps the branch and stores its address"; "a pull request refused keeps the task in review with the reason"; "a pull request goes to the base of the task, not to the default branch"; "a task at rest does not hold the folder from its own subtasks".
The first file also has "a card at its checks, at its review or with a question is not approved", by the button and by the drag.
`tests/integration/server/orchestration-lead.test.ts` (add): the statuses of the new routes (`evidence`, `request-changes`, `review`) and of the page of the thread, `401` and `403` included; and "a message of 20,000 characters asked as a change reaches the agent" (the real run service).
`plugins/board/src/ui/components/harness-board-page/harness-board-page.component.spec.ts` (add): "shows each action only when it applies" (a table of states: main button and menu); "shows the criteria, the change and a failed check with its lines"; "asks for changes with a text, and refuses an empty one"; "the actions are at the right" (the row has `justify-end`); "a finished task shows what changed" (with the summary, and an old task with none); "stops an agent and says what waits"; "opens the conversation of a review"; "the drawer has the parts of its map in order" (a task that runs, one in review, one done); "an answer for a task that was closed is thrown away".
`plugins/board/src/ui/helpers/helpers.spec.ts` (new): the tables of `taskActions` and `taskReason`.
`plugins/agents/src/ui/components/run/conversation.component.spec.ts` (add): "draws the events of the session and follows it"; "an event that arrives while it reads is drawn once"; "with no session it draws what it is given, as before".
The other specs of the board page keep passing. The ones that look for a button that went into the menu open the menu first; the ones of the second block of the budget and of the button "Close" at the foot leave. List them in the report.

The new routes also get their rows in the table "every route of the orchestration asks who calls" of `tests/integration/server/orchestration-lead.test.ts`.

## Checks

```bash
npm --prefix plugins/git run build && npm --prefix plugins/board run build && npm --prefix plugins/agents run build
npx vitest run tests/integration/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/plugins/git   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/agents/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components plugins/agents/src/ui/components/run --include=*.html   # prints nothing
```

## Documentation in the same change

README of the board page (the drawer, its actions, its service) and of the run of the agents (the conversation that reads by itself); `plugins/board/README.md` (its slots), `plugins/agents/README.md`, `plugins/git/README.md`; `workdocs/ai/skills/harness-plugin/SKILL.md` where the slots are listed; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `harness-ui` (the menu); `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- Merging or pushing without an approval by a person where the text says so.
- A second drawer, a component for it, or a panel in the right region of the shell.
- Making the summary of a finished task from git: it is read from the row.
- Sending a message to the agent from the read-only conversation.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code that the map does not list for this slice (`workdocs/ai/reports/TEAMS-CODE-MAP.md`, section S11), or a block it marks as of a third party. The rules you need are written in this page.
- A connection, an event stream or a timer that asks the server for the state. The one check of the running tasks is the `setTimeout` of slice 13B, which reads memory.
- An exception, a longer list or a looser rule in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>` and `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine, private repository or reference product, no recipe of a security fault.
- One test run at a time. Run only the files named here. Not the whole suite. Two tests are known to fail sometimes when many run together, also without your change: `tests/integration/core/studio/agent-callers.test.ts` ("every later turn keeps the agent") and `tests/integration/terminal/terminal-live.test.ts` ("C3", "C44"). When one fails, run its file alone: it passes alone → write it in the report and go on. 
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes, and `npx tsc -p tsconfig.json --noEmit` prints nothing, and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` prints nothing.
2. `npx eslint <the files you changed>` prints no error.
3. Write `workdocs/ai/reports/REPORT-teams-11.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
