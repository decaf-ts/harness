# Implementer, workflow-triggers slice 7: the page: list, runs and versions

You run alone: nobody answers a question. Everything is decided here. If something needed is missing or two lines of this page disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slices 1 and 2 of this spec are approved and merged in your base (`workflowRunsPage`, `restoreWorkflowVersion` and the trigger overview exist). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** The page of the workflows has the arrangement of the base: list and runs at the left, canvas in the middle, block at the right; a person sees what started each run and what waits for him, brings more runs, and restores a version.

You work only in the worktree you were given, from its root. Symbols were read on 2026-12-29, in the branch of the slices 1 to 4 of Teams; what another slice makes is named with its number. When a line moved, find the symbol by its name. The symbol wins. `<base>` in a command is the commit you started from: note `git rev-parse HEAD` before your first change.

## First step, before the first line

1. Open the base of this screen, both files of each: `workdocs/ui-ux-proposal/images/workflow.png` with `workdocs/ui-ux-proposal/mockups/workflow.html`, and `workdocs/ui-ux-proposal/images/studio.png` with `workdocs/ui-ux-proposal/mockups/studio.html`. The base says what the screen has and where; colours, fonts, sizes and components are the ones of our kit. The left rail and the page frame of the images are not drawn: the application has its own.
2. Read `workdocs/ai/specs/features/teams/SCREENS.md` whole.
3. Load these skills of `workdocs/ai/skills/`, and follow them: `harness-ui-components`; `harness-plugin` with `references/decorators.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`. Before the commit, `decaf-code-smells`.
4. Read `workdocs/ai/reports/settings-standard/MOULD.md` when it is in your checkout, for the exact props of buttons, badges, menus and windows; the ones you need are also in the map below. Tokens: `plugins/core/src/ui/styles/TOKENS.md`.

## Read first

1. `workdocs/ai/skills/decaf-angular-pages/SKILL.md`. `src/frontend/src/app/pages/workflows/WorkflowsPage.ts` (Teams 17).
2. `plugins/studio-workflows/src/ui/components/harness-workflow-canvas/` whole: it already draws almost every part; this slice puts them in their place and adds what the map names. `harness-block-inspector/`, `block-mix.ts` (`BLOCK_PALETTE`, `newBlock`), `workflow-stage.ts`.
3. The routes and types of the slices 1 and 2: `workflowRunsPage`, `restoreWorkflowVersion`, `workflowTriggers`; `HarnessUiApi.workflowVersions`.
4. `plugins/core/src/ui/components/menu/README.md`; `plugins/core/src/ui/api/types.ts` (the types of a workflow); how a page reads again: `HARNESS_PAGE_UPDATES.observe` in the board page.

## Map of the page (`harness-workflow-canvas.component.html`)

The body becomes three columns: the slot `body` of the theme, today `md:grid-cols-[minmax(8.5rem,10rem)_minmax(0,1fr)_minmax(11rem,14rem)]`, takes the list where the palette is. Under `md` the three go one under the other, list first.

| Part of the base | Region | Component and exact props | Style | Text (`harness.workflow.*`) | Drawn today at |
| --- | --- | --- | --- | --- | --- |
| "Studio / Workflows /" | - | not drawn: the application has its own menu and title | - | - | - |
| name of the workflow | head, left | `h1`, the name; the field of the name stays over the canvas | `theme.title` | - | `harness-workflow-canvas.component.html:4` |
| badge "LLM + agents" | head, after the name | the badge of the mix, as it is | `theme.badge` | as it is | the same, `:8` |
| "draft v7", "Draft, saved 12s ago" | head, right, 1 | `ngx-decaf-button type="button" fill="outline" size="small"`: `versions.published` or `versions.draft`; it opens `ngx-decaf-harness-menu` with the versions | of the kit | `versions.*` | - |
| New, Save, Validate | head, right, 2 to 4 | the buttons of today, as they are | as they are | as they are | the same, `:27` |
| "Run test" | head, right, 5 | `ngx-decaf-button type="button" fill="outline" size="small"`: runs the draft, with the input of the field of today | of the kit | `run.test` | the same, `:396`; the button at the field goes away |
| "Publish" | head, right, last | the main button of today | `theme.buttonPrimary` | as it is | the same, `:56` |
| "workflow · 7 nodes · 2 human gates · cap" | bar over the canvas, left | the line `workflow-meta` of today, moved here | `theme.meta` | as it is | the same, `:15` |
| "1 run held at gate" | bar, right, 1; only above 0 | `ngx-decaf-button type="button" fill="outline" size="small"` with `ngx-decaf-badge color="warning" size="small" [content]="n"` | of the kit | `held` | the second line of the page of the orchestration (Teams 12), "waiting for your answer" |
| switch of the trigger | - | drawn by slice 7B | - | - | - |
| "+ node" | bar, right, 3 | `ngx-decaf-button type="button" fill="outline" size="small"` that opens `ngx-decaf-harness-menu`, one row for each entry of `BLOCK_PALETTE` in its order | of the kit | `toolbar.addBlock`; the labels of the palette | `:130`, the select and button of today, which go away with the palette |
| "fit", small map | - | drawn by slice 14 | - | - | - |
| "Agents", "Workflows", "Deterministic", as tabs | - | not drawn: there is one editor and no mode to choose (product plan 5.15.1), and the agents have their page in the settings; the list of the agents at the left is drawn by slice 14 | - | - | - |
| "Filter agents & flows" | left, 1 | `ngx-decaf-input type="search"`, over the list that was read | no `className` | `list.filter` | `plugins/board/src/ui/components/harness-board-page/harness-board-page.component.html`, the search of `board-columns` 5 |
| "Workflows": name, mix | left, 2 | the chips of today, one under the other, the chosen one marked; a click calls `choose` (Teams 17), so the address follows | `theme.list` with `flex-col`, `theme.chip`, `theme.chipActive`, `theme.chipMeta` | `trigger.kind.*` | `:85` |
| "Runs": state, hour, time | left, 3 | the list of today, moved here; each row gains `cause.text`, or `cause.*`; at the end `ngx-decaf-button fill="outline" size="small"` "Show more" | `theme.runList`, `theme.runChip`, `theme.runChipActive` | `runs.*`, `cause.*` | `:451` |
| note "This workflow may call models...", "last run passed" | - | drawn by slice 14 | - | - | - |
| canvas, blocks, wires, legend | middle | as they are | as they are | as they are | `:170` |
| connections, validation, run and its detail, logs | middle, under the canvas | as they are | as they are | as they are | `:297` to `:659` |
| inspector | right | `ngx-decaf-harness-block-inspector`, as it is; the first block is of slice 7B | as it is | as it is | `:663` |

The palette component stays in the repository with its spec, drawn by nobody: move its folder with `git mv` to `plugins/studio-workflows/src/ui/undrawn/harness-block-palette/`, with the `package.json` of `plugins/core/src/ui/undrawn/package.json`, and keep its export.

States: loading and failure as today, the failure with `ngx-decaf-button` Retry; no workflow yet: `ngx-decaf-empty-state [title] subtitle` in the place of the canvas with the button New; filter with no result: `list.none`; no run: the text of today; plugin off: the page is not reachable.

## Build

- The canvas keeps the state; it reads `workflowTriggers()` at start and at each `WORKFLOWS_UPDATES` (item `all`), for the runs that wait and for how each workflow starts.
- "held": the number of `waitingRuns`; a click opens the oldest: its workflow is chosen, the address follows, and its run is open at the gate, by `openRun`.
- No workflow: `list.empty` and `list.emptyHint`. The runs of the draft show `runs.test` in a `ngx-decaf-badge color="light" size="small"`; the two lists at the left have the titles `list.title` and the one of the runs of today; the menu of the versions has the name `versions.menu`, its button `versions.never` with no published version, and after a restore `workflow-status` says `versions.restored`.
- Versions menu: one row for each version, the newest first, `v<revision>, <date>`; the present one `checked`. A choice asks with `presentModalConfirm` when the draft is not saved or differs from the last published one; then `restoreWorkflowVersion`, and the workflow is read again.
- Runs: `workflowRunsPage(id, 1)`; "Show more" the next page, joined by id; at each update the first page is read again and joined.

| Key (`src/frontend/src/assets/i18n`, under `harness.workflow`, beside the ones of today) | en | pt |
| --- | --- | --- |
| `run.test` | Run test | Testar |
| `versions.published` / `versions.draft` | Published v{n} / Draft over v{n} | Publicada v{n} / Rascunho sobre v{n} |
| `versions.never` / `versions.menu` | Not published / Versions | Não publicado / Versões |
| `versions.row` | v{n}, {date} | v{n}, {date} |
| `versions.question` | Bring version {n} back as the draft? The changes you did not publish are lost. | Trazer a versão {n} de volta como rascunho? As alterações não publicadas se perdem. |
| `versions.restored` | Version {n} is the draft now. Publish it to use it. | A versão {n} é agora o rascunho. Publique para usá-la. |
| `list.title` / `list.filter` / `list.none` | Workflows / Filter / None with this name. | Fluxos / Filtrar / Nenhum com este nome. |
| `list.empty` / `list.emptyHint` | No workflow yet / Make one with New. | Ainda não há fluxos / Crie um em Novo. |
| `runs.more` | Show more ({shown} of {total}) | Mostrar mais ({shown} de {total}) |
| `runs.test` | test | teste |
| `cause.person` / `cause.task` / `cause.schedule` | Started by you / By a card / By time | Iniciado por você / Por um cartão / Por horário |
| `cause.ticket` / `cause.github` | By a ticket / By GitHub | Por um ticket / Pelo GitHub |
| `held` | waiting for you | à sua espera |
| `trigger.kind.manual` / `trigger.kind.schedule` | By hand / By time | À mão / Por horário |
| `trigger.kind.task` / `trigger.kind.ticket` / `trigger.kind.github` | By a card / By a ticket / By GitHub | Por um cartão / Por um ticket / Pelo GitHub |

(Where a row has more than one key, the texts are in the same order. The keys stay in the application catalogue because all the ones of this page are there today.)

## Tests first

`harness-workflow-canvas.component.spec.ts` (add): "draws the parts of the map in order"; "the runs say what started them and come by page"; "leads to what waits for the person"; "restores a version, asking when something would be lost"; "adds each of the nine kinds from the menu"; "with no workflow it offers to make one".
`plugins/studio-workflows/src/ui/components/i18n.spec.ts` passes with the new keys. The specs that looked for the palette in the canvas look for the menu: list them in the report.

## Checks

```bash
npm --prefix plugins/studio-workflows run build
npm run test:frontend -- '../../../plugins/studio-workflows/src/ui/**/*.spec.ts' 'src/app/guards/*.spec.ts'   # all pass
npx vitest run tests/unit/structure tests/integration/server/workflow-triggers.test.ts   # all pass
git diff <base>..HEAD -- plugins/studio-workflows/src/ui | grep -E '^\+.*<(input|select|textarea|button)[ >]'   # prints nothing
```

## Documentation in the same change

README of the canvas and of the inspector; `plugins/studio-workflows/README.md` and `AGENTS.md`; a README in `undrawn/`; `PARITY.md`.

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

- A new component. A change of the look of the blocks, the wires or the legend.
- A second model, service, tool or route for something that exists. The owner of each decision is in `workdocs/ai/specs/features/workflow-triggers/plan.md`, "Who owns each decision".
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
3. Write `workdocs/ai/reports/REPORT-workflow-triggers-7.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true; the map of the screen; anything you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`.
4. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
