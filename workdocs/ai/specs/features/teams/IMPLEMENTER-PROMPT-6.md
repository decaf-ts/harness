# Implementer, slice 6: the conversation with the lead, on the page

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 4C and 5W are approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** On the orchestration page the person chooses a team, writes to its lead, and sees the conversation on one side and the board on the other. It is the same conversation that the Workspace shows.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `harness-ui-components` (with `references/menus-and-dialogs.md` and `references/transport.md`), `decaf-angular-pages`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, all in `workdocs/ai/skills/`.
2. `plugins/workspaces/src/ui/services/panes.service.ts`: `writeAddress` (at the end), `applyAddress`; `services/workspace.service.ts`: `isWorkspaceUrl`, `applyRouteSelection`, the listener of the router in the constructor.
3. `plugins/workspaces/src/ui/services/conversation.service.ts`: `prepareFirstMessage` (about line 1817), `loadNewSessionIsolation` (about line 1966).
4. `plugins/core/src/ui/workspace/workspace-new-session.registry.ts` whole: a provider replaces the one before and the disposer puts it back.
5. `src/frontend/src/app/services/harness-api.client.ts`, `ensureSession` (1498).
6. The two lines over a body, declared in a model and with their handlers: `plugins/commands/src/ui/layout/CommandsLayoutModel.ts` (`CommandsHeadingModel`, `CommandsFilterModel`, `CommandsTopModel`), `plugins/commands/src/ui/handlers/`, `plugins/core/src/ui/helpers/section-parts.ts`, and `plugins/usage/src/ui/handlers/heading.handler.ts` (a button turned off).
7. `src/frontend/src/app/pages/orchestration/OrchestrationPage.ts` and `plugins/board/src/ui/components/orchestration/` of slice 1; `plugins/agents/src/ui/layout/AgentsTeamLayoutModel.ts`, class `AgentsTeamBodyModel`: two columns in a body.

## Part 1: the pane service learns the second address

One conversation object serves both pages. Three small changes in `plugins/workspaces/src/ui`, and in that plugin no other but the ones of `conversation.service.ts` in part 2:

1. `services/workspace.service.ts`, `isWorkspaceUrl`: the pattern becomes `/^\/(?:workspace|orchestration)\/[^/]+\/?$/`.
2. `services/panes.service.ts`, `writeAddress`: the first part of the address is the one of the page on screen:

```ts
    const url = String(this.router.currentNavigation()?.finalUrl ?? this.router.url);
    const page = /^\/orchestration(?:[/?#]|$)/.test(url) ? "/orchestration" : "/workspace";
```
   and `navigate([page, workspaceId], …)`. On `/orchestration` keep the query parameter `view` of the present address; drop `task`.
3. `components/chat/chat.component.ts`, `workspaceOfUrl`: the pattern becomes `/^\/(?:workspace|orchestration)\/([^/?#]+)/`.

`services/leave-workspace.guard.ts` does **not** change: to go to the orchestration page is to leave the right panel of the Workspace, and the question about files not saved must be asked, also for the same workspace.

Prove that the Workspace behaves as before: its specs pass unchanged.

## Part 2: who creates the conversation

**`plugins/core/src/ui/workspace/workspace-new-session.registry.ts`**, add, copying the provider beside it:

```ts
/** What a page gives to create the conversation of its first message, instead of an ordinary one. */
export type NewSessionCreator = (input: { sessionId: string; title?: string; workspaceId?: string }) => Promise<HarnessSession>;
export function registerNewSessionCreator(next: NewSessionCreator): () => void;
export function currentNewSessionCreator(): NewSessionCreator | null;
```
Exported from `plugins/core/src/ui/common.ts` beside `registerNewSessionIsolation`. `HarnessSession` is the one of `plugins/core/src/ui/workspace/workspace-api.ts`.

**`src/frontend/src/app/services/harness-api.client.ts`, `ensureSession`**: where it calls `this.createSession(...)`, call `(currentNewSessionCreator() ?? ((input) => this.createSession(input)))({...})`. The handling of errors around it stays: a `HarnessError` (`@decaf-ts/harness/shared`) passes through it as it is, and any other error gets a prefix with the id, or is read as a `404`. So a creator always rejects with a `HarnessError`.

**`conversation.service.ts`, `prepareFirstMessage`**: after `created = await provider.isolate(workspaceId);` add:

```ts
      // The page keeps the conversation where it is and only takes note of the choice.
      if (created === workspaceId) return ready();
```
In the same file, where the first message applies `newSessionMode` (line 1687): `takeUntouched` is still called, and `selectApprovalMode` is not, while `currentNewSessionCreator()` is registered: the mode of the lead is the one of its agent. A mode the person picks in the composer for this conversation is applied as today.

**`plugins/core/src/ui/api/harness-api.service.ts`**: `createOrchestration(body: { sessionId?: string; workspaceId: string; teamId: string; worktrees?: boolean; title?: string }, approval?)` → `POST /orchestrations`, `Observable<HarnessSession>`; `agentsSettings()` → `GET /agents/settings`. The fields `orchestration?: { teamId: string; worktrees: boolean }` and `taskId?: string` go in three declarations: `SessionSummary` (`plugins/core/src/ui/api/types.ts`), `HarnessSession` (`workspace-api.ts`) and the `HarnessSession` of `harness-api.client.ts`.

## Part 3: the two lines of the page

No new component: two lines declared in a layout model, as the ones of a settings page, and one service that has the state.

**`plugins/board/src/ui/services/orchestration.service.ts`** (new): `DcfHarnessBoardOrchestrationService`, declared as `DcfHarnessCommandsService` is.
- It reads the open conversation from `HARNESS_WORKSPACE_PAGE` (`activeSessionId()`, `sessions()`) by a `computed`, never once: `sessions()` gets the new row only when it is read again. `open = computed(...)`: the open conversation when it has `orchestration`, else `null`.
- `teams` (options, from `HarnessUiApi.hierarchies()`), `teamsRead` (false until the first answer), `team` (the one of the open orchestration, else the chosen one), `pickTeam(id)`: does nothing while `open()` is not `null`. The last choice is kept in `localStorage`, key `dcf-harness-orchestration-team:<workspaceId>`, inside `try`/`catch`.
- `openWorkspace()`: to `/workspace/<id>?sessionId=<id>` of the open orchestration. `newOrchestration()`: `HARNESS_WORKSPACE_PAGE.newSession()`.
- `enter()` and `leave()`: `DcfHarnessBoardViewsComponent` calls the first when it is made and the second by its `DestroyRef`. Between the two the service holds two registrations:
  - `registerNewSessionCreator`: with no team chosen it rejects with the text of `harness.board.topbar.chooseTeam`; else `createOrchestration` with the team and the choice of the box. After a success it starts `HARNESS_WORKSPACE_PAGE.refresh()` without waiting for it. On a `401` it asks by `DcfHarnessApprovalService.owner()`, and its promise **stays open**: the retry sends again with `headers()` and settles it; the handler of `cancelEvent` calls `cancel()` and rejects it with the first error; `leave()` calls `release()` and rejects it too. Every rejection is a `HarnessError` with the text of the key, or the one of `harnessErrorMessage(error)`, and its status.
  - `registerNewSessionIsolation`, a provider that wraps the one that was there (`currentNewSessionIsolation()` read before registering):
    - `inspect(workspaceId)`: first it forgets the note of `isolate`; it runs for each new conversation, always before `isolate`, and not for a retry of the same one. `available` is the one of the wrapped provider, `false` when there is none; `defaultEnabled` is `worktrees` of `GET /agents/settings`, and `true` when it cannot be read;
    - `isolate(workspaceId)`: notes "yes" for this request and answers the same `workspaceId`;
    - no `discard`.
    The creator sends `worktrees: true` when `isolate` was called for this request and `false` otherwise, and forgets the note after a success.

**`plugins/board/src/ui/layout/OrchestrationBarModel.ts`** (new), copied from `CommandsLayoutModel.ts`: `OrchestrationHeadingModel` (`top` the title, `left` and `right` the two buttons), `OrchestrationTeamModel` (`left` the team), `OrchestrationBarModel` (`top` the first, `bottom` the second, `breakpoint: "medium"`). Exported in `plugins/board/src/ui/public-api.ts`.
**`plugins/board/src/ui/handlers/orchestration-heading.handler.ts`** and **`orchestration-team.handler.ts`** (new): the first calls `openWorkspace()` for `left` and `newOrchestration()` for `right`, and in `render` an `effect` sets `disabled` of `left` to `open() === null`; the second uses `bindSettingsFilter` with `scope: { options: service.teams, value: service.team, pick }`, and an `effect` that sets `disabled` of the select to `open() !== null`. The two events of one button go in one `@uion({ handleClick, render })`: a second `@uion...` erases the first.

**`DcfHarnessBoardViewsComponent`** draws two more parts above its tabs, both ready ones:
- `ngx-decaf-harness-approval-question` (`@decaf-ts/harness-core/ui`), only while the service asks, as in `harness-board-page.component.html`;
- when `teamsRead()` and `teams()` is empty, never while it is read or when the reading failed: a `ngx-decaf-harness-settings-card` with a `ngx-decaf-harness-settings-empty` and, under it at the right, a `ngx-decaf-button` that goes to `/settings/agents`. The library `ngx-decaf-empty-state` is refused in a plugin template (`tests/unit/structure/settings-empty-state.test.ts`).

## Part 4: the page model

`OrchestrationPage.ts`:

```ts
/** Body: the conversation of the lead on the `left`, the views in `main`. */
@uilayout("ngx-decaf-section", 5, 1, { breakpoint: "large" })
@model()
export class OrchestrationBodyModel extends Model {
  constructor(args: ModelArg<OrchestrationBodyModel> = {}) { super(args); }
  @uislot(DcfHarnessWorkspacesPanesComponent, {}, { layout: 2 }) left!: string;
  @uislot(DcfHarnessBoardViewsComponent, {}, { layout: 3 }) main!: string;
}
```
and in the page: `@uislot(OrchestrationBarModel) override top!: string;` and `@uislot(OrchestrationBodyModel) override main!: string;`; the components of the body and the ones that the bar draws by name (`DcfSectionComponent`, `DcfSelectComponent`, `DcfButtonComponent`, `DcfCardTitleComponent`, `DcfCardDescriptionComponent`) in `ngxProviders`. `@uilayout` of the page takes no `body: "blank"`, as the other pages after the merge. `DcfHarnessWorkspacesPanesComponent` comes from `@decaf-ts/harness-workspaces/ui`: it draws `ngx-decaf-harness-workspaces-chat` in the injector of its pane. Never mount the chat component by itself: it takes the pane that has the focus when it is built, and that pane may be destroyed when the address is applied. The import goes in the page model of the application, never in the board plugin.
`AgentsTeamBodyModel` is the same shape in use: a part named `left` and one named `main`, inside a layout whose own position is `main`.

## Part 5: the board follows the conversation

- Server: `GET /board?sessionId=` and `TaskService.list({ sessionId })`: the main tasks whose `sessionId` is this one, and everything below them. `BoardController.view` passes it.
- `HarnessUiApi.board(projectId?, workspaceId?, sessionId?)`.
- `harness-board-page`: the scope is `"conversation" | "workspace" | "project"`. New input `sessionId = input<string | null>(null)`: `DcfHarnessBoardViewsComponent` gives the one of the address only when that conversation has `orchestration` in `HARNESS_WORKSPACE_PAGE.sessions()`, else `null`. A new `sessionId` sets the scope `conversation`, and `null` sets `workspace`; this comes after what slice 2 does when the workspace changes. The options, in order: `harness.board.scope.conversation` when there is a `sessionId`, `workspace` always, `project` when it is known. The select is drawn with two options or more, no longer only with a known project. With `conversation` only `sessionId` is sent, and `knownProjectId` is taken from the answer as with `workspace`.
- `BoardView` of the main task: the card of the main task has the mark of its agent as today; nothing new.

### Texts, `plugins/board/src/ui/i18n`

| Key | en | pt |
| --- | --- | --- |
| `harness.board.topbar.title` | Orchestration | Orquestração |
| `harness.board.topbar.team` | Team | Equipe |
| `harness.board.topbar.teamPlaceholder` | Choose a team | Escolha uma equipe |
| `harness.board.topbar.chooseTeam` | Choose a team before you send. | Escolha uma equipe antes de enviar. |
| `harness.board.topbar.new` | New orchestration | Nova orquestração |
| `harness.board.topbar.openWorkspace` | Open in the Workspace | Abrir no Workspace |
| `harness.board.scope.conversation` | This orchestration | Esta orquestração |
| `harness.board.lead.noTeam` | There is no team yet. A team has a lead and the agents under it. | Ainda não há equipes. Uma equipe tem um líder e os agentes abaixo dele. |
| `harness.board.lead.createTeam` | Create a team | Criar uma equipe |

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/workspace-dark.png` with `chat-decisions.png` for the frame (the conversation, and at its right a side with tabs), and `board.png` for what the tabs show; `mockups/workspace-dark.html`, `mockups/chat-decisions.html`. The left rail and the shell are the ones of today.

| Part, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| first line: title | `ngx-decaf-card-title` | `{ ...harnessSettingsHeading.title, content: "harness.board.topbar.title" }` | position `top` | `harness.board.topbar.title` | `plugins/commands/src/ui/layout/CommandsLayoutModel.ts`, `CommandsHeadingModel.top` |
| "Open in the Workspace" | `ngx-decaf-button` | `{ ...harnessSettingsHeading.secondary, label }`, off with no open orchestration | `left` | `harness.board.topbar.openWorkspace` | the same class, `left` |
| "New orchestration", last | `ngx-decaf-button` | `{ ...harnessSettingsHeading.primary, label }` | `right` | `harness.board.topbar.new` | the same class, `right` |
| second line: team | `ngx-decaf-select` | `placeholder`, `required: true`, `col: 1`; off with an open orchestration | `left` | `harness.board.topbar.teamPlaceholder` | `CommandsFilterModel.left` |
| second line: model in use, how many wait | made in slices 13B and 12 | - | `main`, `right` | - | - |
| body, left: the conversation | `ngx-decaf-harness-workspaces-panes` | `layout: 2` | `left` | - | `src/frontend/src/app/pages/workspace/WorkspacePage.ts`, `main` |
| body, right, only while it asks: approval of a lead with a wide mode | `ngx-decaf-harness-approval-question` | as in the example, `testId="orchestration-approval"` | top of the views | of the core | `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html` |
| body, right: the views | `ngx-decaf-harness-board-views` | `layout: 3` | `main` | - | slice 1 |
| in the base, not drawn: tabs Files and Checks | the files are in the Workspace, one click away; the checks are in the drawer | - | - | - | - |

| State | What is drawn |
| --- | --- |
| no team | above the views, `ngx-decaf-harness-settings-card` with `ngx-decaf-harness-settings-empty icon="sitemap" title="harness.board.lead.noTeam" data-testid="orchestration-no-team"`, and a row `justify-end` with `ngx-decaf-button type="button" color="primary" size="small"` `harness.board.lead.createTeam`, `data-testid="orchestration-create-team"`; as `plugins/commands/src/ui/components/list/list.component.html:119` |
| no conversation yet | what the pane draws in the Workspace, with its composer |
| loading, failure with Retry | of the pane and of the board, each its own |
| a device with limited access | the pane as in the Workspace; "New orchestration" sends, and the server answers `403`, shown as any error of the first message |
| plugin off | the page leads to Home, as delivered |

## Decisions already taken

- The model selector of the composer changes nothing for the lead: its model is the one of the agent. Leave it as it is.
- An address with an ordinary conversation shows it, and the board falls back to the workspace.
- No resizing between the two parts.

## Tests first

`plugins/workspaces/src/ui/services/panes.service.spec.ts` (add): "on the orchestration page the address stays there, with its view"; "on the Workspace page nothing changed".
`plugins/workspaces/src/ui/services/workspace.service.spec.ts` (add): "reads the conversation of an orchestration address and does not rest".
`plugins/workspaces/src/ui/services/leave-workspace.guard.spec.ts` (add, or new): "asks before going to the orchestration page of the same workspace".
`plugins/workspaces/src/ui/services/conversation.service.spec.ts` (add): "a provider that answers the same workspace moves nothing and sends once"; "the mode of the preferences is not sent for an orchestration".
`plugins/core/src/ui/workspace/workspace-new-session.registry.spec.ts` (new or the one that exists): "a creator is used while registered, and the one before comes back".
`plugins/board/src/ui/services/orchestration.service.spec.ts`: "creates with the team and the box on"; "with the box off it says so"; "asks for a team before sending"; "takes both registrations back when it leaves"; "an open orchestration shows its team and cannot change it"; "a request that failed with the box on does not pass it to the next one"; "a wide lead asks for the PIN, and the message goes after it"; "giving up the question refuses the message".
`plugins/board/src/ui/components/harness-board-page/harness-board-page.component.spec.ts` (add): "offers the conversation and the workspace with no project"; "an ordinary conversation in the address leaves the scope of the workspace".
`plugins/board/src/ui/components/orchestration/views.component.spec.ts` (add): "leads to the settings when there is no team"; "says nothing about teams while they are read, or when they cannot be".
`src/frontend/src/app/pages/orchestration/OrchestrationPage.spec.ts` (copy the start of `src/frontend/src/app/pages/workspace/WorkspacePage.spec.ts`): "draws the chat and the views in one body"; "draws the parts of its map in order" (the model rendered as the page draws it).
`tests/integration/core/task/task-service.test.ts` (add): "the filter of a conversation takes its main tasks and all below".

## Checks

```bash
npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/workspace/*.spec.ts' 'src/app/pages/**/*.spec.ts'   # all pass
npx vitest run tests/integration/core/task tests/unit/structure   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components   # prints nothing
grep -rn "harness-workspaces\|harness-agents" plugins/board/src --include=*.ts   # prints nothing
git diff --name-only <base>..HEAD -- plugins/workspaces/src/ui | grep -vE 'spec|README'   # only workspace.service.ts, panes.service.ts, chat.component.ts and conversation.service.ts
```

## Documentation in the same change

README of `orchestration` (the views, the state with no team), of the chat and of the panes of the workspaces plugin (the second address); `plugins/core/AGENTS.md` (the new registry); root `AGENTS.md`, the paragraph "Split view" (one sentence: the same panes serve the orchestration page); `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `decaf-angular-pages`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- A second chat, composer, conversation service or pane service. A copy of the page of the Workspace.
- The board plugin importing another plugin, but the core: the page model joins them.
- A component for the bar, for the lead or for the state with no team.
- Moving the conversation of the lead to a worktree.
- A second model, service, tool or route for something that exists. The owner of each decision is in `plan.md`, "Who owns each decision".
- Copying code of any reference: this slice has none to take. The rules you need are written in this page.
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
3. Write `workdocs/ai/reports/REPORT-teams-6.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
