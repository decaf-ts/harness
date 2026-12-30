# Implementer, slice 11: the person decides

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 10 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** In the drawer of a card the person sees everything about the task and decides: approve, ask for changes, try again, cancel, open the conversation of the agent. The main task goes to the base branch, or to a pull request.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `harness-ui-components`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, in `workdocs/ai/skills/`.
2. `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html`, the drawer (the elements whose `data-testid` starts with `board-drawer`), and its theme.
3. `src/backend/core/task/TaskFlowService.ts` (`approve`, `retry`, `reviewed`), `delivery.ts`.
4. `plugins/git/src/backend/services/GitPullRequestService.ts`: `view` (273) gives the values to confirm, `create` (735) takes them; `plugins/git/src/shared/contracts.ts` (line 135) has the body.
5. `plugins/agents/src/ui/components/run/run.component.ts`, near line 487: how the events of a stored conversation become entries.

## Server

**`TaskFlowService`**
- `requestChanges(taskId, order: TaskOrder & { text: string })`: only from `in_review` (or `blocked`) with no holder; row `message` in the thread, author `person`; `rounds: 0`, `attempts: 0`; then `tell` with `The person asks for changes:` and the text; `tell` already knows an agent from a lead. The row is told by this `tell`, so it is not one of the messages that wait: the id of the message is `task-message-<id of the row>`.
- `approve`: a main task with an open subtask → `TaskTransitionError` "Still open: <titles>". The base branch is protected (`worktree.base` of the task, or the branch checked out when it has no folder of its own; `protectedBranches` of `settings()`, names separated by commas, trimmed, compared whole) → only `order.by === "person"` passes; the program leaves it waiting: "The branch <name> is protected".
- **Without a folder of its own** (`worktrees` false, or no git): the change to review and to show is `delivery.changes(root, baseCommit)`; approving merges nothing and commits nothing. The main task works in no folder, so it takes its own `worktree` (with `baseCommit`) when its first code subtask starts: its change is the one of the whole request. While a code task of the workspace is `in_review` with its change in that folder, no other **code** task of that workspace starts: its change would mix with this one. It says `waiting: { on: "folder", who: <that task>, ... }`, as in slice 8, and `next()` takes it when that one ends. A task that is `in_progress` with no holder, at rest until its subtasks end, stops nobody, or its own subtasks could never start.
- **Pull request** (`rules.delivery === "pull-request"`, main task): add to `TaskDelivery` `pullRequest?(request: { workspaceId: string; path: string; base: string; title: string; description: string }): Promise<{ ok: true; url: string; number: number } | { ok: false; reason: string }>`. `approve` by the person calls it instead of `merge`; `ok` → row `merge` with `facts: { url, number }`, the folder and the branch **stay**, the task is `done`; not `ok` → stays in review with the reason. In `GitTaskDeliveryService`: `view(workspaceId, { worktree: path, base })`, with `base` = `worktree.base`, or the default branch of the repository would receive it; then `create(workspaceId, <host, remote, repository, baseRepository, branch, base, head and remoteHead of the view, title, description, draft: false>, { worktree: path })`; with no delivery that has it → not `ok`, "Git is off"; a `blocked` or a refusal code becomes the `reason`. Only an approval by the person reaches it: the push is his order.
- `evidence(taskId)`: `{ checks, verdicts, change?: { stat, files, patch? } }` made from the thread and, while the folder exists, from `delivery.changes`; when the folder is gone, `files` from the last row `merge` that has them, with no `stat` and no `patch`. Route `GET /tasks/:id/evidence`, `200`, `401`, `404`; add it to `device-routes.ts` as a reading.

**Routes**: `POST /tasks/:id/request-changes` `{ text }` (1 to 20,000; else `400`), `personCheck(headers)`, `403` to a limited device.

## Screen

The drawer moves to its own component, or the page file grows without end:

**New component** `plugins/board/src/ui/components/drawer/`: `DcfHarnessBoardDrawerComponent`, `ngx-decaf-harness-board-drawer`. **Move** the markup, the handlers and the theme slots of the present drawer there (cut, not copied; the test ids stay the same), with `task = input.required<TaskView>()`, `closeEvent = output<void>()` and `changedEvent = output<void>()`, on which the page reads the board again. What the page and the drawer both use (`relativeTime`, `shortId`, the labels of the route) goes to `plugins/board/src/ui/helpers/`. The drawer reads the thread and the evidence when it opens and again when its `task` changes `revision`. Then add:

| Part, in this order | Component that exists | What it shows |
| --- | --- | --- |
| waits for | what slice 3 made | - |
| description, criteria | the text slots of the drawer; a `ul` for the criteria | `acceptance` |
| the change | `ngx-decaf-harness-chat-code-block` of the core (`plugins/core/src/ui/components/code-block`, from `@decaf-ts/harness-core/ui`): `[code]` = the patch, `language="diff"`, `[filename]`, `[wrapToggle]="true"`. Not the inline diff of the core: it takes two texts, not a patch | `evidence.change`; over the limit, the list of files |
| evidence | `ngx-decaf-badge` for each check and verdict, and the same code block for the last lines of a failed check | `evidence.checks`, `evidence.verdicts` |
| thread | `ngx-decaf-harness-markdown` (`@decaf-ts/harness-core/ui/markdown`) for each text, with author and hour; the author is `person`, `program`, or the id of an agent, drawn with the name of its profile | `GET /tasks/:id/thread` |
| message to the agent | `ngx-decaf-label` + `ngx-decaf-text-area` + `ngx-decaf-button`, the button at the right | `POST /tasks/:id/message` |
| ask for changes | `DcfHarnessModalComponent` with `ngx-decaf-text-area`; footer at the right: Cancel, then "Send" | `POST /tasks/:id/request-changes` |
| actions, last row, **aligned to the right**: Cancel task, Open conversation, Try again, Ask for changes, Approve | `ngx-decaf-button`; only Approve has `color="primary"` | each only when it applies, by the table below |

| Action | Applies when |
| --- | --- |
| Approve | `in_review`, no holder, `waiting.on` is `person` and `messageId` is absent |
| Ask for changes | the same |
| Try again | `blocked`, or `waiting.on` is `folder` with `waiting.who` `person` |
| Cancel task | not `done`, not `cancelled` |
| Open conversation | `sessionId` exists. With a `runId` (the agent of a task) it opens the window below: that conversation has a hidden workspace and no page. With none (the lead, or a conversation the person linked) it goes where `openSession` goes since slice 1. It takes the place of the button that calls `openSession` today: there is one |

**New component** `plugins/board/src/ui/components/conversation/`: `DcfHarnessBoardConversationComponent`, `ngx-decaf-harness-board-conversation`: a `DcfHarnessModalComponent` (`size="large"`) with the conversation of the task, to read only. The component that draws one is of the agents plugin (`ngx-decaf-harness-agents-run-conversation`), and the board may not import it. So it comes by a slot: the board declares `orchestration.conversation` with `registerPanelSlots` (copy `plugins/providers/src/ui/slots.ts` and `components/tabs/tabs.registry.ts`), and the agents plugin gives it in a new file `plugins/agents/src/ui/panels.ts` (copy `plugins/usage/src/ui/panels.ts`) listed in `panels` of `plugins/agents/src/ui/plugin.ts`, with a new component `plugins/agents/src/ui/components/task-conversation/`, `DcfHarnessAgentsTaskConversationComponent`, `ngx-decaf-harness-agents-task-conversation`, input `sessionId`: it reads the events of the session as `run.component.ts` does, makes the entries with `entryFromSessionEvent`, and draws `ngx-decaf-harness-agents-run-conversation [transcript] [loading]`. It follows the conversation with `HARNESS_PAGE_UPDATES.observe(SESSION_UPDATES, sessionId, ...)`. The pieces of that item are `{ channel, data }`, not the frames of a run (`src/backend/server/updates/SessionSource.ts`): of the channel `session/event`, `data` is one event, added by `entryFromSessionEvent` when its `seq` was not seen; the pieces of text are passed over; no piece means read again. What arrives while it reads waits for the end of the reading. The board draws the entry of the slot with `NgComponentOutlet`, with the `injector` of the entry and `inputs: { sessionId }`. With the agents plugin absent (it is locked, so never) the button does not show.

`HarnessUiApi`: `taskEvidence(id)`, `requestTaskChanges(id, text)`, `messageTask(id, text)`.

### Texts, `plugins/board/src/ui/i18n`

| Key | en | pt |
| --- | --- | --- |
| `harness.board.drawer.acceptance` | How to know that it is done | Como saber que está feito |
| `harness.board.drawer.change` | What changed | O que mudou |
| `harness.board.drawer.noChange` | No file changed. | Nenhum arquivo mudou. |
| `harness.board.drawer.changeTooLarge` | The change is too large to show here. Files: | A mudança é grande demais para mostrar aqui. Arquivos: |
| `harness.board.drawer.evidence` | Checks and reviews | Verificações e revisões |
| `harness.board.drawer.thread` | What was said | O que foi dito |
| `harness.board.drawer.message` | Message to the agent | Mensagem para o agente |
| `harness.board.drawer.messageHelp` | The agent reads it when its turn ends. | O agente lê quando o turno dele terminar. |
| `harness.board.action.send` | Send | Enviar |
| `harness.board.action.changes` | Ask for changes | Pedir mudanças |
| `harness.board.action.conversation` | Open conversation | Abrir conversa |
| `harness.board.changes.title` | What has to change? | O que tem de mudar? |
| `harness.board.author.person` | You | Você |
| `harness.board.author.program` | Program | Programa |

## Tests first

`tests/integration/core/task/task-decision.test.ts`: "a main task with an open subtask is not approved, and names it"; "a protected branch waits for the person also when the reviewer approved and the team lets it"; "changes asked reach the agent in the same conversation and start the rounds again"; "with no folder, approving merges nothing, and the next code task waits until then"; "a pull request keeps the branch and stores its address"; "a pull request refused keeps the task in review with the reason"; "a pull request goes to the base of the task, not to the default branch"; "a task at rest does not hold the folder from its own subtasks".
`tests/integration/server/orchestration-lead.test.ts` (add): the statuses of the two routes, `401` and `403` included.
`plugins/board/src/ui/components/drawer/drawer.component.spec.ts`: "shows each action only when it applies" (a table of states); "shows the criteria, the change and a failed check with its lines"; "asks for changes with a text, and refuses an empty one"; "the actions are at the right" (the row has `justify-end`).
`plugins/agents/src/ui/components/task-conversation/task-conversation.component.spec.ts`: "draws the events of the session and follows it"; "an event that arrives while it reads is drawn once".
The specs of the board page keep passing: the test ids did not change.

The new routes also get their rows in the table "every route of the orchestration asks who calls" of `tests/integration/server/orchestration-lead.test.ts`.

## Checks

```bash
npm --prefix plugins/git run build && npm --prefix plugins/board run build && npm --prefix plugins/agents run build
npx vitest run tests/integration/core/task tests/integration/server/orchestration-lead.test.ts tests/integration/plugins/git   # all pass
npm run test:frontend -- '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/agents/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components plugins/agents/src/ui/components/task-conversation --include=*.html   # prints nothing
```

## Documentation in the same change

README of `drawer`, `conversation`, `task-conversation` and of the board page; `plugins/board/README.md` (its slots), `plugins/agents/README.md`, `plugins/git/README.md`; `workdocs/ai/skills/harness-plugin/SKILL.md` where the slots are listed; `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- Merging or pushing without an approval by a person where the text says so.
- A second drawer, or a panel in the right region of the shell.
- Sending a message to the agent from the read-only conversation.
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
3. Write `workdocs/ai/reports/REPORT-teams-11.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
