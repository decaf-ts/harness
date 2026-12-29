# Implementer, slice 4: the tab of the right panel, and the log in the card

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 3 of this spec is approved and in your base.  Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** Beside a conversation, the person runs the checks of its folder and sees their results, the runs of before and their logs. In the card of a task, each check opens its whole log.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name. The symbol wins. A symbol said to be "of teams N" was made by slice N of `workdocs/ai/specs/features/teams/plan.md`. Note `git rev-parse HEAD` before your first change: it is the base commit of the report.

## Read first

1. Load, as the first step and in this order, from `workdocs/ai/skills/`: `harness-ui-components`, `harness-plugin` with `references/decorators.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; `decaf-code-smells` before the commit; and the global `accessibility-audit`. And `references/updates.md` of `harness-plugin`.
2. `workdocs/ai/specs/features/teams/SCREENS.md`, whole. Then open the base, in this order: `workdocs/ui-ux-proposal/images/workspace-light.png`, `workspace-dark.png`, and `workdocs/ui-ux-proposal/mockups/workspace.html`, lines 230 to the end: the inspector, its fourth tab "Checks" (235), and its cards with a heading, a number and rows. For the drawer, `images/board.png` and `mockups/board.html`, 218 to 226.
3. `workdocs/ai/specs/features/workspace-checks-screen/plan.md`: criteria 22 to 26, "Screens".
4. `plugins/workspaces/src/ui/components/checks/` (slice 3). `plugins/workspaces/src/ui/panels.ts` and `plugin.ts`. `plugins/dummy/src/ui/panels.ts`, line 13: a tab of the right panel. `plugins/side-panel/src/ui/components/tabs/README.md`.
5. `plugins/workspaces/src/ui/services/session-pages.ts` and the end of `plugins/workspaces/src/ui/components/archived/archived.component.html`: 10 first, "Show more", then the scroll, with the failure of a page.
6. `plugins/board/src/ui/components/harness-board-page/`, the evidence of the drawer (`board-drawer-evidence`, teams 11), and `plugins/board/src/ui/services/task.service.ts`, what the drawer reads.

## The panel

In `panels.ts`, listed in `panels` of `plugin.ts`:
```ts
/** The checks of the folder of the conversation. */
@panel({
  id: "workspaces.checks",
  pluginId: "workspaces",
  slot: "sidebar.right.pane.tab",
  title: "settings.menu.checks",
  description: "harness.workspaces.checks.panel",
  order: 120,
  component: "ChecksComponent",
  props: { icon: "checklist", hostInputs: ["workspaceId"] },
})
export class ChecksPanel {
  static readonly components = {
    ChecksComponent: () => import("./components/checks/checks.component").then((m) => m.DcfHarnessWorkspacesChecksComponent),
  };
}
```
It is the component of slice 3, with no second one: the host gives it only the inputs of `hostInputs`, so `place` keeps its default, `"panel"`; the layout of the settings gives `"settings"`.

## Map of the tab

The base has cards one under the other in the inspector. Root: a `div` with a new slot `panel: "flex h-full min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain p-3"`: the one scroll of the tab.

| Part of the base, in this order | Component | Exact props | Text | Delivered one |
| --- | --- | --- | --- | --- |
| card head: heading and number ("Changed files", 3) | `ngx-decaf-harness-settings-card` with `title`; the number is of the rows under it, not repeated | `title="settings.menu.checks"`, and the states of slice 3 | - | the first card of slice 3 |
| rows of the card | the same rows of slice 3, with the menu of only `run` and `log` | the same | the same | the same |
| - (the base draws no action) Run all, or Stop, at the right | the same of slice 3 | the same | the same | the same |
| - why nothing may run: the file waits or is wrong | `p` with the slot `hint`, `role="status"`, and the link of the next row | - | `...filePending`, `...fileWrong` | `worktrees.component.html:8` |
| - where they are changed | `a` with `routerLink="/settings/checks"`, `[queryParams]="{ workspace: view().ownerWorkspaceId }"`, slot `link` copied from `worktrees/theme.ts` | `data-testid="checks-edit-link"` | `...editLink` | `worktrees.component.html:4` |
| second card ("Cost this run" in the base): the runs of before | `ngx-decaf-harness-settings-card title="harness.workspaces.checks.history"` with a `ul` of `harnessSettingsRowsClass`; each `li` an item with the name as label, `...ran` and the title of the task in `itemText`, the badge of the result, and one icon button `ngx-decaf-icon name="file-text"` with `harnessSettingsRowButtonClass` and `[ariaLabel]` = `...log` and the name | `data-testid="checks-history"`, `checks-history-row` | `...history`, `...ofTask`, `...ofPerson` | the rows of slice 3 |
| "Show more", the wait and the failure of a page | the block of `archived.component.html`, lines 82 to 114, as it is | the same, with `data-testid` `checks-more`, `checks-more-loading`, `checks-more-error` | `...showMore`; `settings.rows.moreError`, `settings.retry` | `plugins/workspaces/src/ui/components/archived/archived.component.html:86`, `:110` |
| no run of before | the second card is not drawn | - | - | - |
| no check | the empty state of slice 3 in the first card, with the link under it | the same | `...empty`, `...editLink` | - |

Not drawn in the panel: the cards of the preparation and of the file, the windows of a check and of the suggestion, Suggest and Add: they are of the page.
The tabs "Run graph", "Files" and "Usage" of the base are of other plugins and are not touched. With no conversation, `workspaceId` is the one of the page; when it is `undefined`, draw the empty state with `...noWorkspace` and no link.

The pages: `SessionPages` is written for conversations. Take its type out: `SessionPages<Row = SessionSummary>` with a third argument of the constructor `keyOf: (row: Row) => string`, whose default reads `sessionId`; `has`, `remove`, `put` and `take` use it, which are all the places that read `sessionId` today. Its callers and its spec do not change. The history uses it with `workspaceCheckRuns` and `keyOf` = `id`, and reads again (`reload`) at each `changed`.
The title of a task: `HarnessUiApi.tasks({ workspaceId })`, read once when a row has a `taskId` that is not known, only while the board plugin is on (`isPluginActive("board")`); not found → `...ofTask` with the first 8 characters of the id.
Another conversation comes on screen: the input changes, and the component leaves the old workspace as slice 3 does. A window with a log stays only for its own workspace: it closes.

## The log in the card

Base: `images/board.png` and `mockups/board.html`, "Activity" and what is above it. No new component, and no new region: a part more in the evidence of teams 11.

| Part, in order | Component | Exact props | Slot | Text | Delivered one |
| --- | --- | --- | --- | --- | --- |
| badge of a check | `ngx-decaf-badge`, as teams 11 drew it | nothing changes | - | - | `harness-board-page.component.html`, `board-drawer-evidence` |
| after it, only when the check has `run`: open its log | `ngx-decaf-button` with `ngx-decaf-icon name="file-text" size="small" aria-hidden="true"` | `type="button" fill="outline" color="default" size="small"`, `[className]="harnessSettingsRowButtonClass"`, `[ariaLabel]`, `data-testid="board-check-log"` | - | `harness.board.checks.log` | `plugins/workspaces/src/ui/components/projects/projects.component.html:37` |
| window of the log | `ngx-decaf-harness-settings-preview` (`@decaf-ts/harness-core/ui`) | `[open]`, `[heading]`, `[path]`, `[content]`, `closeLabel="harness.board.checks.logClose"`, `testId="board-check-log-text"`, `(closed)` | - | `[heading]` = `harness.board.checks.log`; `[path]` = `harness.board.checks.logCut` when it was cut; `[content]` = the log, or `harness.board.checks.logEmpty` | `plugins/commands/src/ui/components/list/list.component.html:136` |

| State | What is drawn |
| --- | --- |
| reading | the button is disabled and the window opens with the answer |
| the run is no longer kept (`404`) | the window with the text of the row in the thread, its last lines, and `[path]` = `harness.board.checks.logGone` |
| another failure | the alert `board-alert` of the page, with the reason |
| another task opens | the window closes, and a late answer is dropped |

`DcfHarnessBoardTaskService` gains `checkLog(run: string)`, which calls `workspaceCheckLog(task.workspaceId, run)`. `evidence.checks` (`TaskFlowService.evidence`, teams 11) carries `run` when the row has it.

| Key | File | en | pt |
| --- | --- | --- | --- |
| `harness.workspaces.checks.panel` | workspaces | Run the checks of this folder and read their logs | Rode as verificações desta pasta e leia os logs |
| `harness.workspaces.checks.editLink` | workspaces | Change the checks | Mudar as verificações |
| `harness.workspaces.checks.history` | workspaces | Runs of before | Execuções anteriores |
| `harness.workspaces.checks.ofTask` | workspaces | Task: {title} | Tarefa: {title} |
| `harness.workspaces.checks.ofPerson` | workspaces | Run by you | Rodada por você |
| `harness.workspaces.checks.showMore` | workspaces | Show more | Mostrar mais |
| `harness.board.checks.log` | board | Log of {name} | Log de {name} |
| `harness.board.checks.logClose` | board | Close | Fechar |
| `harness.board.checks.logCut` | board | The beginning was cut: only the last part is kept. | O início foi cortado: só a última parte fica guardada. |
| `harness.board.checks.logEmpty` | board | It printed nothing. | Não imprimiu nada. |
| `harness.board.checks.logGone` | board | The whole log is no longer kept. These are its last lines. | O log inteiro não está mais guardado. Estas são as últimas linhas. |

**States**: loading, failure with Retry, empty and a refused order are the ones of slice 3. A limited device: `Run`, `Run all` and `Stop` answer `403`, and the alert of slice 3 says it; the results and the logs are read. Plugin off: the workspaces plugin is locked; with the board off there is no drawer.

## Tests first

`checks.component.spec.ts` (add): "in the panel it draws the results and the runs, and nothing of the page"; "the parts of the panel are in the order of the map"; "10 runs first, then Show more, then the next pages, and a page that fails keeps the rows"; "a change with more than 60 runs on screen reads them all again in one request"; "a run of a task has its title, and one of the person says so"; "with no check it leads to the page with the workspace chosen"; "a file that waits says why nothing runs"; "another conversation shows its own checks and drops the late answer".
`plugins/workspaces/src/ui/components/archived/archived.component.spec.ts` passes unchanged.
`plugins/workspaces/src/ui/plugin.spec.ts` (add): "the tab of the checks is of the workspaces plugin".
`harness-board-page.component.spec.ts` (add): "opens the whole log of a check"; "a log no longer kept shows its last lines"; "a check with no run has no button".
`tests/integration/core/task/task-decision.test.ts` (add): "the evidence of a check has its run".

## Checks

```bash
npm --prefix plugins/workspaces run build && npm --prefix plugins/board run build && npm run build
npx vitest run tests/integration/core/task tests/integration/server/workspace-checks.test.ts   # all pass
npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' '../../../plugins/board/src/ui/**/*.spec.ts' '../../../plugins/side-panel/src/ui/**/*.spec.ts'   # all pass
npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/plugin-links.test.ts tests/unit/structure/plugin-list.test.ts tests/unit/structure/own-texts.test.ts tests/unit/structure/tags-held.test.ts   # all pass
grep -rnE '<(input|select|textarea|button)[ >]' plugins/workspaces/src/ui/components/checks plugins/board/src/ui/components --include=*.html   # prints nothing
```

## Documentation in the same change

README of the component and of the board page; `plugins/workspaces/README.md` and `AGENTS.md`; the examples of `sidebar.right.pane.tab` in `workdocs/ai/skills/harness-plugin/SKILL.md`; `workdocs/5-HowToUse.md`, "Checks of a repository"; `PARITY.md`.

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

- A second component for the panel, or a link of the workspaces plugin to another one that `tests/unit/structure/plugin-links.test.ts` does not have.
- Editing the checks in the panel.
- Output while a command runs.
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
3. Write `workdocs/ai/reports/REPORT-workspace-checks-screen-4.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, written in `workdocs/ai/specs/STATE.md` with the next free number; The map of the screen, one line for each part, with `same` or `differs - <why>`. anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
