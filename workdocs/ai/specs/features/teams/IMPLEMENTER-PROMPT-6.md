# Implementer, slice 6: the conversation with the lead, on the page

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 5 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** On the orchestration page the person chooses a team, writes to its lead, and sees the conversation on one side and the board on the other. It is the same conversation that the Workspace shows.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `harness-ui-components` (with `references/menus-and-dialogs.md` and `references/transport.md`), `decaf-angular-pages`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`, all in `workdocs/ai/skills/`.
2. `plugins/workspaces/src/ui/services/panes.service.ts`: `writeAddress` (at the end), `applyAddress`; `services/workspace.service.ts`: `isWorkspaceUrl`, `applyRouteSelection`, the listener of the router in the constructor.
3. `plugins/workspaces/src/ui/services/conversation.service.ts`: `prepareFirstMessage` (about line 1817), `loadNewSessionIsolation` (about line 1966).
4. `plugins/core/src/ui/workspace/workspace-new-session.registry.ts` whole: a provider replaces the one before and the disposer puts it back.
5. `src/frontend/src/app/services/harness-api.client.ts`, `ensureSession` (1498).
6. `src/frontend/src/app/pages/orchestration/OrchestrationPage.ts` and `plugins/board/src/ui/components/orchestration/` of slice 1; `plugins/agents/src/ui/layout/AgentsTeamLayoutModel.ts`, class `AgentsTeamBodyModel`: two columns in a body.

## Part 1: the pane service learns the second address

One conversation object serves both pages. Four small changes in `plugins/workspaces/src/ui`, and no other in that plugin:

1. `services/workspace.service.ts`, `isWorkspaceUrl`: the pattern becomes `/^\/(?:workspace|orchestration)\/[^/]+\/?$/`.
2. `services/panes.service.ts`, `writeAddress`: the first part of the address is the one of the page on screen:

```ts
    const url = String(this.router.currentNavigation()?.finalUrl ?? this.router.url);
    const page = /^\/orchestration(?:[/?#]|$)/.test(url) ? "/orchestration" : "/workspace";
```
   and `navigate([page, workspaceId], …)`. On `/orchestration` keep the query parameter `view` of the present address; drop `task`.
3. `components/chat/chat.component.ts`, `workspaceOfUrl`: the pattern becomes `/^\/(?:workspace|orchestration)\/([^/?#]+)/`.
4. `services/leave-workspace.guard.ts`: the same alternative in the pattern of `target`.

Prove that the Workspace behaves as before: its specs pass unchanged.

## Part 2: who creates the conversation

**`plugins/core/src/ui/workspace/workspace-new-session.registry.ts`**, add, copying the provider beside it:

```ts
/** What a page gives to create the conversation of its first message, instead of an ordinary one. */
export type NewSessionCreator = (input: { sessionId: string; title?: string; workspaceId?: string }) => Promise<HarnessSession>;
export function registerNewSessionCreator(next: NewSessionCreator): () => void;
export function currentNewSessionCreator(): NewSessionCreator | null;
```
Exported from `plugins/core/src/ui/common.ts` beside `registerNewSessionIsolation`.

**`src/frontend/src/app/services/harness-api.client.ts`, `ensureSession`**: where it calls `this.createSession(...)`, call `(currentNewSessionCreator() ?? ((input) => this.createSession(input)))({...})`. The handling of errors around it stays.

**`conversation.service.ts`, `prepareFirstMessage`**: after `created = await provider.isolate(workspaceId);` add:

```ts
      // The page keeps the conversation where it is and only takes note of the choice.
      if (created === workspaceId) return ready();
```

**`plugins/core/src/ui/api/harness-api.service.ts`**: `createOrchestration(body: { sessionId?: string; workspaceId: string; teamId: string; worktrees?: boolean; title?: string }, approval?)` → `POST /orchestrations`. `SessionSummary` and `HarnessSession` gain `orchestration?: { teamId: string; worktrees: boolean }` and `taskId?: string`.

## Part 3: the bar of the page

**New component** `plugins/board/src/ui/components/topbar/`: `DcfHarnessBoardTopbarComponent`, `ngx-decaf-harness-board-topbar`.

| Part, in order | Component and selector | Inputs |
| --- | --- | --- |
| name of the page | `ngx-decaf-card-title` | `content="harness.board.topbar.title"`, `[translatable]="true"`, `ariaLevel="1"`, as in `run.component.html` |
| team | `ngx-decaf-label` + `ngx-decaf-select` | options from `HarnessUiApi.hierarchies()`; `[value]`; `[disabled]` when the open conversation already is an orchestration; `data-testid="orchestration-team"` |
| at the right end: "Open in the Workspace" | `ngx-decaf-button`, `fill="clear"` | only with an open orchestration; goes to `/workspace/<id>?sessionId=<id>`; `data-testid="orchestration-workspace"` |
| at the right end, last: "New orchestration" | `ngx-decaf-button`, `color="primary"` | calls `HARNESS_WORKSPACE_PAGE.newSession()`; `data-testid="orchestration-new"` |

It reads the open conversation from `HARNESS_WORKSPACE_PAGE` (`activeSessionId()`, `sessions()`). The team chosen last is kept in `localStorage`, key `dcf-harness-orchestration-team:<workspaceId>`, inside `try`/`catch`.

While it is on screen it holds two registrations, taken back in `ngOnDestroy`:
- `registerNewSessionCreator`: with no team chosen it rejects with the text of `harness.board.topbar.chooseTeam`; else `createOrchestration` with the team and the choice of the box; a `401` uses the approval question of `DcfHarnessApprovalService`, as `submitRoute` of the board page does.
- `registerNewSessionIsolation`, a provider that wraps the one that was there (`currentNewSessionIsolation()` read before registering):
  - `inspect(workspaceId)`: `available` is the one of the wrapped provider, `false` when there is none; `defaultEnabled` is `worktrees` of `GET /agents/settings` (a new method `agentsSettings()` of `HarnessUiApi`), `true` when it cannot be read;
  - `isolate(workspaceId)`: notes "yes" for this request and answers the same `workspaceId`;
  - no `discard`.
  The creator sends `worktrees: true` when `isolate` was called for this request and `false` otherwise, and forgets the note after a success.

**New component** `plugins/board/src/ui/components/lead/`: `DcfHarnessBoardLeadStateComponent`, `ngx-decaf-harness-board-lead-state`. It is only the state with no team: `ngx-decaf-empty-state` with `[title]=""`, `subtitle`, `buttonText` and `(buttonEvent)` to `/settings/agents`. It shows above the views when there are no teams.

## Part 4: the page model

`OrchestrationPage.ts`:

```ts
/** Body: the conversation of the lead on the `left`, the views in `main`. */
@uilayout("ngx-decaf-section", 5, 1, { body: "blank", breakpoint: "large" })
@model()
export class OrchestrationBodyModel extends Model {
  constructor(args: ModelArg<OrchestrationBodyModel> = {}) { super(args); }
  @uislot(DcfHarnessWorkspacesChatComponent, {}, { layout: 2 }) left!: string;
  @uislot(DcfHarnessBoardViewsComponent, {}, { layout: 3 }) main!: string;
}
```
and in the page: `@uislot(DcfHarnessBoardTopbarComponent) override top!: string;` and `@uislot(OrchestrationBodyModel) override main!: string;`; both components of the body and `DcfSectionComponent` in `ngxProviders`. `DcfHarnessWorkspacesChatComponent` comes from `@decaf-ts/harness-workspaces/ui`. The import goes in the page model of the application, never in the board plugin.
`AgentsTeamBodyModel` is the same shape in use: a part named `left` and one named `main`, inside a layout whose own position is `main`.

## Part 5: the board follows the conversation

- Server: `GET /board?sessionId=` and `TaskService.list({ sessionId })`: the main tasks whose `sessionId` is this one, and everything below them. `BoardController.view` passes it.
- `harness-board-page`: the scope gains a first option `harness.board.scope.conversation`, chosen by itself when the address has a `sessionId` of an orchestration. New input `sessionId = input<string | null>(null)`, given by `DcfHarnessBoardViewsComponent` from the address.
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

## Decisions already taken

- The model selector of the composer changes nothing for the lead: its model is the one of the agent. Leave it as it is.
- An address with an ordinary conversation shows it, and the board falls back to the workspace.
- No resizing between the two parts.

## Tests first

`plugins/workspaces/src/ui/services/panes.service.spec.ts` (add): "on the orchestration page the address stays there, with its view"; "on the Workspace page nothing changed".
`plugins/workspaces/src/ui/services/workspace.service.spec.ts` (add): "reads the conversation of an orchestration address and does not rest".
`plugins/workspaces/src/ui/services/conversation.service.spec.ts` (add): "a provider that answers the same workspace moves nothing and sends once".
`plugins/core/src/ui/workspace/workspace-new-session.registry.spec.ts` (new or the one that exists): "a creator is used while registered, and the one before comes back".
`plugins/board/src/ui/components/topbar/topbar.component.spec.ts`: "creates with the team and the box on"; "with the box off it says so"; "asks for a team before sending"; "takes both registrations back when it leaves"; "an open orchestration shows its team and cannot change it".
`plugins/board/src/ui/components/lead/lead.component.spec.ts`: "leads to the settings when there is no team".
`src/frontend/src/app/pages/orchestration/OrchestrationPage.spec.ts` (copy the start of `src/frontend/src/app/pages/workspace/WorkspacePage.spec.ts`): "draws the chat and the views in one body".
`tests/integration/core/task/task-service.test.ts` (add): "the filter of a conversation takes its main tasks and all below".

## Checks

```bash
npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/core/src/ui/workspace/*.spec.ts' 'src/app/pages/**/*.spec.ts'   # all pass
npx vitest run tests/integration/core/task tests/unit/structure   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/board/src/ui/components/topbar plugins/board/src/ui/components/lead   # prints nothing
grep -rn "harness-workspaces\|harness-agents" plugins/board/src --include=*.ts   # prints nothing
git diff --name-only <base>..HEAD -- plugins/workspaces/src/ui | grep -v spec   # only the five files of parts 1 and 2
```

## Documentation in the same change

README of `topbar`, `lead`, `orchestration`, of the chat and of the panes of the workspaces plugin (the second address); `plugins/core/AGENTS.md` (the new registry); root `AGENTS.md`, the paragraph "Split view" (one sentence: the same panes serve the orchestration page); `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- A second chat, composer, conversation service or pane service. A copy of the page of the Workspace.
- The board plugin importing another plugin: the page model joins them.
- Moving the conversation of the lead to a worktree.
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
3. Write `workdocs/ai/reports/REPORT-teams-6.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
