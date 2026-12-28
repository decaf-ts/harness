# Implementer, slice 7: the section "Orchestrations" in the side menu of the Workspace

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 6 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The list of the Workspace shows the orchestrations apart from the ordinary conversations, with a link to their page.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. Skills: `harness-ui-components`, `decaf-angular-component`, `decaf-angular-testing`, in `workdocs/ai/skills/`.
2. The example to copy, whole: `plugins/workspaces/src/ui/components/pinned/` (component, html, theme, spec, README).
3. `plugins/workspaces/src/ui/components/list/harness-session-list.model.ts` (`IHarnessSessionRow`, `IHarnessSessionGroup`, `buildSessionRow`, `buildGroup`), `list.component.html` (lines 20 to 90), `components/row/row.component.html`, `components/sidebar/sidebar.component.{ts,html}`, `services/session-list.store.ts` (`foldedPinned`, `handleTogglePinned`, `handleOrchestrationClick` at line 1495).

## What to build

**`harness-session-list.model.ts`**
- `IHarnessSessionListSession` gains `orchestration?: { teamId: string; worktrees: boolean }`.
- `IHarnessSessionRow` gains `orchestration: boolean`, filled in `buildSessionRow` with `!!session.orchestration`.
- `IHarnessSessionGroup` gains `orchestrationRows: IHarnessSessionRow[]`. In `buildGroup`: from `partitioned.rest`, the rows with `orchestration` that are **not archived** go there and the others stay in `unpinnedRows` (the section hides with the filter "only archived", and an archived orchestration would be in no list), each list through `nestForkedRows`. A pinned orchestration stays only in `pinnedRows`. `rows` does not change: the search and the mode of all workspaces go on as today.
- A fork of an orchestration is an ordinary conversation: its own row says it, nothing to do.

**`session-list.store.ts`**: `readonly foldedOrchestrations = signal(false)`, `handleToggleOrchestrations()` copied from `handleTogglePinned`; `readonly orchestrationOn = computed(() => isPluginActive("board"))` (`isPluginActive` is already imported); `openOrchestration(row: IHarnessSessionRow)`: with `workspaceId = row.workspaceId ?? this.workspaceId()`, `this.router?.navigate(["/orchestration", workspaceId], { queryParams: { sessionId: row.sessionId } })`; with no workspace, the notice of `openNewWindow` (line 1301).

**New component** `plugins/workspaces/src/ui/components/orchestrations/`: `DcfHarnessWorkspacesOrchestrationsComponent`, `ngx-decaf-harness-workspaces-orchestrations`. Copy the folder `pinned` file by file and change only: the names, the test ids (`sessions-list-orchestrations-toggle`, `sessions-list-orchestrations-list`), the text key, the list (`group.orchestrationRows`), the fold, and the empty case: with no row it draws **nothing**, not even the heading. Its `theme.ts` is the one of `pinned` with other names: it picks slots of `helpers/session-list-theme.ts` and writes no class.

| Part of the section | Component that exists | Inputs |
| --- | --- | --- |
| heading that folds | `ngx-decaf-button` with `ngx-decaf-icon` | as in `pinned.component.html` |
| each row | `ngx-decaf-harness-workspaces-row` | `[sessionRow]="row"` |

**`list.component.html`**: between `<ngx-decaf-harness-workspaces-pinned>` and `<ngx-decaf-harness-workspaces-conversations>`, in the mode of one workspace, `<ngx-decaf-harness-workspaces-orchestrations [sessionGroup]="group" />`.

**`row.component.html`**, only when `row.orchestration`:
- before the title, the mark, in the two places where `forkMark` is drawn (the ordinary row and the result of a search): copy the template `forkMark`, with the icon `sitemap` and the text `harness.sessionsList.session.orchestration`, `data-testid="sessions-list-orchestration-icon"`;
- inside `theme.rowActions`, before the button of the menu, `ngx-decaf-button` with `[unstyled]="true"`, `[className]="theme.iconButtonCompact"`, the icon `external-link`, `[ariaLabel]` = `harness.sessionsList.session.openOrchestration`, `data-testid="'sessions-list-open-orchestration-' + row.sessionId"`, `(clickEvent)="store.openOrchestration(row)"`, only while `store.orchestrationOn()` and the row is not archived.
A click on the row does what it does today.

**`sidebar.component`**: `[showOrchestration]="orchestrationOn()"` and `(orchestrationClick)="handleOrchestration($event)"`, which navigates to `/orchestration/<workspaceId>` with the `Router` the component injects; `orchestrationOn = computed(() => isPluginActive("board"))`.

| Key (`src/frontend/src/assets/i18n`, beside the ones of the list) | en | pt |
| --- | --- | --- |
| `harness.sessionsList.section.orchestrations` | Orchestrations | Orquestrações |
| `harness.sessionsList.session.orchestration` | Orchestration | Orquestração |
| `harness.sessionsList.session.openOrchestration` | Open the orchestration page | Abrir a página da orquestração |

## Decisions already taken

- With the filter "only archived" the section hides, as the pinned one does.
- In the mode of all workspaces there is no section, only the mark on the row.
- The section does not limit the number of rows.

## Tests first

`plugins/workspaces/src/ui/components/orchestrations/orchestrations.component.spec.ts` (copy the spec of `pinned`): "lists the orchestrations and folds"; "draws nothing when there is none"; "hides with the filter of the archived".
`plugins/workspaces/src/ui/components/list/harness-session-list.model.spec.ts` (add): "an orchestration is in its own list, and not in the ordinary one"; "a pinned one is only in the pinned list"; "a fork of it is ordinary"; "an archived one is in the ordinary list"; "a conversation of a task is in no list" (origin `agentic`).
`components/list/list.component.spec.ts` (add): "the section is between the pinned and the ordinary ones".
`components/row/row.component.spec.ts` (add): "marks an orchestration, and its link opens the page without opening the conversation"; "no link while the board plugin is off".
`components/sidebar/sidebar.component.spec.ts` (add): "the button opens the page of the workspace, and is absent while the plugin is off".

## Checks

```bash
npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/workspaces/src/ui/components/orchestrations plugins/workspaces/src/ui/components/row/row.component.html   # prints nothing
git diff --name-only <base>..HEAD -- plugins/workspaces/src/ui | grep -vE "components/(list|row|sidebar|orchestrations)/|services/session-list.store.ts|public-api.ts"   # prints nothing
```

## Documentation in the same change

README of `orchestrations` (new), `list`, `row`, `sidebar`; root `AGENTS.md`, the entry of `workspaces/` in the module map (one name in the list of components); `PARITY.md`.

### Rules of a screen (all of them, always)

- Kit only: the components named in this page, the library `@decaf-ts/for-angular`, the core plugin. Never a native `<input`, `<select`, `<textarea` or `<button`. Never a new component this page does not name. Never a class name of your own as a styling hook.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens, copied from the component named as the example. No colour literal, no size you made up, no `style` attribute, no `styles:`. The dark pair is in the same class string.
- Action buttons (footer of a window, form, drawer, panel or menu) are aligned to the RIGHT, never to the left: the row takes `justify-end`, as the footer of `plugins/agents/src/ui/components/notes/notes.component.html` (`<div dcfModalFooter ... justify-end>`), with the main action last.
- When a kit part does not look right, leave it: the owner corrects the look in one round after the last slice. Do not polish.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser".
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock.

## Refused

- Any other change of the Workspace page.
- Asking the server for the board or for the tasks from this list.
- A new theme: `helpers/session-list-theme.ts` has the classes of a section.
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
3. Write `workdocs/ai/reports/REPORT-teams-7.md`, at most 30 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
