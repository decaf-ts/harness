# Implementer, slice 7: the section "Orchestrations" in the side menu of the Workspace

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 6 is approved and merged in your base. Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The list of the Workspace shows the orchestrations apart from the ordinary conversations, with a link to their page.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-28; when a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## Read first

1. `workdocs/ai/specs/features/teams/SCREENS.md`; `plan.md`, criteria 47 to 50 and 189.
2. The component that draws the section, whole: `plugins/workspaces/src/ui/components/pinned/` (component, html, theme, spec, README).
3. `plugins/workspaces/src/ui/components/list/harness-session-list.model.ts` (`IHarnessSessionRow`, `IHarnessSessionGroup`, `buildSessionRow`, `buildGroup`), `list.component.html` (lines 20 to 90), `components/row/row.component.html`, `components/sidebar/sidebar.component.{ts,html}`, `services/session-list.store.ts` (`foldedPinned`, `handleTogglePinned`, `handleOrchestrationClick` at line 1495).

## What to build

**The list is read by page**, 10 rows first, so an orchestration of last week would be in no section. The server gives them apart, as it does with the pinned ones:
- `src/shared/session/page.ts`, `SessionListPage` gains `readonly orchestrations: (Row & { readonly lineage: SessionLineage })[]`: "Orchestrations, with page 1 only and never in `rows` nor in `total`. A search gives them in `rows`."
- `src/backend/server/services/SessionsApiService.ts`, `listPage` (717): with no search, the sessions that `listed` takes and that have `orchestration`, without the pinned ones, are read apart, the newest first; their ids go with the pinned ones in `this.without(listed, "sessionId", ...)`, so `rows` and `total` do not have them. They are answered only with page 1.
- `plugins/workspaces/src/ui/services/session-pages.ts`: `SessionPageAnswer` gains `orchestrations?`; a signal `orchestrations`, filled in `take` when `query.page === 1`, as `pinned` is; `has`, `remove` and `put` look at it too, and `put` of a new row with `orchestration` goes there and does not raise `total`. Where the store joins `rows()` and `pinned()` to make the groups (`session-list.store.ts`), it joins this one.

**`harness-session-list.model.ts`**
- `IHarnessSessionListSession` gains `orchestration?: { teamId: string; worktrees: boolean }`.
- `IHarnessSessionRow` gains `orchestration: boolean`, filled in `buildSessionRow` with `!!session.orchestration`.
- `IHarnessSessionGroup` gains `orchestrationRows: IHarnessSessionRow[]`: in `buildGroup`, the rows of `partitioned.rest` with `orchestration`, and the others stay in `unpinnedRows`, each list through `nestForkedRows`. A pinned orchestration stays only in `pinnedRows`. `rows` does not change.
- A fork of an orchestration is an ordinary conversation: its own row says it, nothing to do.

**`session-list.store.ts`**: `readonly foldedOrchestrations = signal(false)`, `handleToggleOrchestrations()` copied from `handleTogglePinned`; `readonly orchestrationOn = computed(() => isPluginActive("board"))` (`isPluginActive` is already imported); `openOrchestration(row: IHarnessSessionRow)`: with `workspaceId = row.workspaceId ?? this.workspaceId()`, `this.router?.navigate(["/orchestration", workspaceId], { queryParams: { sessionId: row.sessionId } })`; with no workspace, the notice of `openNewWindow` (line 1301).

**`components/pinned/`**, the component that exists (`ngx-decaf-harness-workspaces-pinned`), draws both sections. Five optional inputs, so that a later section is the same component too: `rows = input<readonly IHarnessSessionRow[] | null>(null)` (absent: `group.pinnedRows`), `titleKey = input("harness.sessionsList.section.pinned")`, `folded = input<boolean | null>(null)` (absent: `store.foldedPinned()`), `testId = input("sessions-list-pinned")`, which begins the test ids, and `hideEmpty = input(false)`: with it and no row it draws **nothing**, not even the heading. One output, `toggleEvent = output<void>()`: with `folded` given, the heading gives it in place of calling `store.handleTogglePinned()`. With none of them nothing changes: its spec passes unchanged. The theme does not change.

**`list.component.html`**: between `<ngx-decaf-harness-workspaces-pinned>` and `<ngx-decaf-harness-workspaces-conversations>`, in the mode of one workspace, `<ngx-decaf-harness-workspaces-pinned [sessionGroup]="group" [rows]="group.orchestrationRows" titleKey="harness.sessionsList.section.orchestrations" [folded]="store.foldedOrchestrations()" (toggleEvent)="store.handleToggleOrchestrations()" testId="sessions-list-orchestrations" [hideEmpty]="true" />`.

**`row.component.html`**, only when `row.orchestration`:
- before the title, the mark, in the two places where `forkMark` is drawn (the ordinary row and the result of a search): copy the template `forkMark`, with the icon `sitemap` and the text `harness.sessionsList.session.orchestration`, `data-testid="sessions-list-orchestration-icon"`;
- inside `theme.rowActions`, before the button of the menu, the same `ngx-decaf-button` of the button of the menu beside it, with its props and slot, the icon `external-link`, `[ariaLabel]` = `harness.sessionsList.session.openOrchestration`, `data-testid="'sessions-list-open-orchestration-' + row.sessionId"`, `(clickEvent)="store.openOrchestration(row)"`, only while `store.orchestrationOn()` and the row is not archived.
A click on the row does what it does today.

**`sidebar.component`**: `[showOrchestration]="orchestrationOn()"` and `(orchestrationClick)="handleOrchestration($event)"`, which navigates to `/orchestration/<workspaceId>` with the `Router` the component injects; `orchestrationOn = computed(() => isPluginActive("board"))`.

| Key (`src/frontend/src/assets/i18n`, beside the ones of the list) | en | pt |
| --- | --- | --- |
| `harness.sessionsList.section.orchestrations` | Orchestrations | Orquestrações |
| `harness.sessionsList.session.orchestration` | Orchestration | Orquestração |
| `harness.sessionsList.session.openOrchestration` | Open the orchestration page | Abrir a página da orquestração |

## Map of the screen

Base: `workdocs/ui-ux-proposal/images/workspace-dark.png`, the list of conversations at the left, `mockups/workspace-dark.html`. The list is delivered; this adds a section and a mark to it.

| Part, in order | Component | Exact props | Slot | Text | Example |
| --- | --- | --- | --- | --- | --- |
| button of the page, in the head of the list | the one that exists, `showOrchestration()` | `[showOrchestration]`, `(orchestrationClick)` | - | exists | `plugins/workspaces/src/ui/components/list/list.component.html` |
| section "Pinned" | `ngx-decaf-harness-workspaces-pinned` | as today | - | exists | the same file |
| section "Orchestrations", heading that folds | the same component | the inputs written above | the ones of `pinned/theme.ts` | `harness.sessionsList.section.orchestrations` | `components/pinned/pinned.component.html` |
| its rows | `ngx-decaf-harness-workspaces-row` | `[sessionRow]="row"` | - | - | the same file |
| section of the ordinary ones | as today | - | - | - | `list.component.html` |
| mark on a row, before the title | the template `forkMark` | icon `sitemap` | the ones of `forkMark` | `harness.sessionsList.session.orchestration` | `components/row/row.component.html` |
| link of a row, before its menu | `ngx-decaf-button` | as written above | `theme.rowActions` | `harness.sessionsList.session.openOrchestration` | the same file |

States: with none, the section is absent; loading, failure and the search with no result are of the list, as today; with the board plugin off there is no button and no link, and the section stays.

## Decisions already taken

- The menu has no archived conversation: an archived orchestration is in the archived list of the settings, and in the History of slice 16.
- In the mode of all workspaces there is no section, only the mark on the row.
- The section does not limit the number of rows.

## Tests first

`plugins/workspaces/src/ui/components/pinned/pinned.component.spec.ts` (add): "lists the orchestrations and folds"; "draws nothing when there is none".
`plugins/workspaces/src/ui/components/list/harness-session-list.model.spec.ts` (add): "an orchestration is in its own list, and not in the ordinary one"; "a pinned one is only in the pinned list"; "a fork of it is ordinary"; "a conversation of a task is in no list" (origin `agentic`).
`tests/integration/server/session-pages.test.ts`, or the file that tests `GET /sessions/page` today (`grep -rln 'sessions/page' tests`; add): "an orchestration older than the first page is in its own list"; "the total and the pages do not count it, and a search finds it".
`plugins/workspaces/src/ui/services/session-pages.spec.ts` (add, or new): "the total and Show more do not count an orchestration"; "a new orchestration goes to its list".
`components/list/list.component.spec.ts` (add): "the section is between the pinned and the ordinary ones".
`components/row/row.component.spec.ts` (add): "marks an orchestration, and its link opens the page without opening the conversation"; "no link while the board plugin is off".
`components/sidebar/sidebar.component.spec.ts` (add): "the button opens the page of the workspace, and is absent while the plugin is off".

## Checks

```bash
npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'   # all pass
npx vitest run $(grep -rln 'sessions/page' tests)   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/workspaces/src/ui/components/pinned plugins/workspaces/src/ui/components/row/row.component.html   # prints nothing
git diff --name-only <base>..HEAD -- plugins/workspaces/src/ui | grep -vE "components/(list|row|sidebar|pinned)/|services/session-list.store.ts|services/session-pages|public-api.ts"   # prints nothing
```

## Documentation in the same change

README of `pinned` (its two sections), `list`, `row`, `sidebar`; `PARITY.md`.

### Rules of a screen (all of them, always)

- **First step, before the first line of code:** read `workdocs/ai/specs/features/teams/SCREENS.md` whole, and open the image and the mockup named in "Map of the screen". The base says what the screen has and where; our kit says how it looks.
- **Load the skills, in this order**, from `workdocs/ai/skills/`: `harness-ui-components` with its references; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells` over the whole difference.
- Only the components of the map, the library `@decaf-ts/for-angular` and the core plugin. No new component besides the ones this page names. Never a native `<input`, `<select`, `<textarea` or `<button`.
- Style only in `theme.ts`, as a class map of Tailwind utilities and `var(--dcf-harness-*)` tokens (`plugins/core/src/ui/styles/TOKENS.md`), copied from the example of the row, with the dark pair in the same class string. No colour literal, no size you made up, no `style` attribute, no `styles:`, no class name as a hook. A button of yours never has `[unstyled]` with a class string, and a select or an input takes only a width.
- A window: `<div dcfModalFooter>` **with no class**, only buttons in it, Cancel first and the main action last; the window puts them at the right. Every other row of actions takes `justify-end`, the main action last.
- Every text is a key in `en` and in `pt`, both written here. No raw text in a template. Text keeps 4.5:1 in light and dark; everything works by keyboard; it holds at 390 px.
- Do not open a browser, a development server, Storybook or Playwright. In the report write "not seen in a browser". When a part of the kit does not look right, leave it and say it.
- Component specs render the real component (`TestBed`), select by role, `data-testid` or data attribute, and never replace a kit component with a mock. The spec of the arrangement reads the `data-testid` of the map in the order of the document.
- The report has the map again, each row with `same` or `differs - <why>`. A part that is not in the map is not drawn.

## Refused

- Any other change of the Workspace page.
- Asking the server for the board or for the tasks from this list.
- A new theme: `helpers/session-list-theme.ts` has the classes of a section.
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
3. Write `workdocs/ai/reports/REPORT-teams-7.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the map of the screen with `same` or `differs - <why>`; the doors made true; the lines for `PARITY.md`, `workdocs/ai/specs/STATE.md` and `AGENTS.md` that you could not write because another slice was at work; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
