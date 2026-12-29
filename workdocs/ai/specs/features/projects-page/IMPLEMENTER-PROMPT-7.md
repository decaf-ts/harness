# Implementer, slice 7: many at once, export, documentation and the whole suite

You run alone: nobody answers a question. Everything is written here. If something this page needs is missing, or two lines of it disagree, change nothing more and end with `STATUS: BLOCKED - <the question>`.

**Start condition.** Slice 6 is approved and in your base (`workdocs/ai/reports/REPORT-projects-page-6.md`). Otherwise reply `STATUS: BLOCKED - <what is missing>`.

**Goal.** A person pauses, resumes or archives several projects in one action and takes the numbers of the month in a file; everything is documented and the whole suite passes.

You work only in the worktree you were given, from its root. Lines were read on 2026-12-29; when a line moved, find the symbol by its name: the symbol wins. Note `git rev-parse HEAD` before your first change. The plan is `workdocs/ai/specs/features/projects-page/plan.md`: read its sections "Shape", "Who owns each decision" and "Landing".

**Load these skills before the first line of code. This is a step, not advice.** They are in `workdocs/ai/skills/<name>/SKILL.md`: `harness-ui-components`; `harness-plugin` with `references/decorators.md` and `references/updates.md`; `decaf-angular`; `decaf-angular-component`; `decaf-angular-styling`; `decaf-angular-testing`; `decaf-angular-pages`; and, before the commit, `decaf-code-smells` over your own difference. Name them in the report.

## Read first

1. **The base, before the first line of code, in this order**: `workdocs/ui-ux-proposal/images/projects.png`, then `workdocs/ui-ux-proposal/mockups/projects.html`. Regions, their order and what each part shows come from there; colour, font, size, radius and spacing never do.
2. `workdocs/ai/specs/features/teams/SCREENS.md` whole, and `workdocs/ai/reports/settings-standard/MOULD.md`, the tables of the card, the row, the button and the window.
3. `plugins/projects/src/ui/components/harness-projects-page/` as slice 6 left it.
4. `plugins/usage/src/ui/helpers/export.ts`: `cell` and `FORMULA`, the protection of a cell that a spreadsheet would run, and `downloadUsage`.
5. `plugins/core/src/ui/components/menu/README.md`.

## The map of the screen

| Region | Part | Component of the kit and its props | Text key | Drawn already at |
| --- | --- | --- | --- | --- |
| title line, before New project | "Export" | `ngx-decaf-button` `type="button" fill="outline" size="small"`, disabled with no line | `harness.projects.export` | `plugins/usage/src/ui/layout/SettingsLayoutModel.ts` (the secondary button of the title) |
| title line, before Export | "Select" / "Done" | the same button, `[ariaPressed]` | `harness.projects.bulk.select`, `harness.projects.bulk.done` | - |
| card, while selecting | box | `ngx-decaf-checkbox` `[checked]`, labelled by the name of the card, in the place of the badge | `harness.projects.bulk.one` | `plugins/commands/src/ui/components/import/import.component.html:89` |
| over the cards, while selecting | count and actions, at the right | text; `ngx-decaf-button` `fill="outline" size="small"` with `ngx-decaf-harness-menu`: Pause, Resume, Archive | `harness.projects.bulk.count`, `harness.projects.bulk.actions` | `plugins/workspaces/src/ui/components/projects/projects.component.html:39` |

The chosen ones are the projects shown by the search. Pause and Archive ask once, with the number and with the count of tasks at work; the window of the pause is the one of slice 4. The actions go one project after the other by the routes of one project; each failure is kept and shown in one `ngx-decaf-alert`: name and reason. Escape or "Done" leaves the selection. A resume that asks the PIN asks it once and repeats with it.

**Export**: in `plugins/projects/src/ui/helpers/export.ts`, which slice 15 of `teams` made for the graph, the new `projectsCsv(lines: readonly ProjectLine[]): string`: columns `name`, `key`, `billingCode`, `state`, `folders`, `openTasks`, `running`, `blocked`, `spend`, `currency`, `priceUnknown`, `budget`; one line for each currency of a project; one with no spend has `0` and no currency. The protection of a cell is the same rule as `cell` of the usage plugin, written here, since no plugin takes a link to another. The file is `harness-projects-<YYYY-MM>.csv`, given as `downloadUsage` gives its own. It has the projects shown by the search.

| Key (`plugins/projects/src/ui/i18n`) | en | pt |
| --- | --- | --- |
| `harness.projects.export` | Export | Exportar |
| `harness.projects.bulk.select` | Select | Selecionar |
| `harness.projects.bulk.done` | Done | Concluir |
| `harness.projects.bulk.one` | Select {name} | Selecionar {name} |
| `harness.projects.bulk.count` | {count} selected | {count} selecionados |
| `harness.projects.bulk.actions` | Actions | Ações |
| `harness.projects.bulk.resume` | Resume | Retomar |
| `harness.projects.bulk.pauseTitle` | Pause {count} projects | Pausar {count} projetos |
| `harness.projects.bulk.archiveTitle` | Archive {count} projects | Arquivar {count} projetos |
| `harness.projects.bulk.failed` | Not done: {names} | Não feito: {names} |

## Tests first

`plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.component.spec.ts` (add): "pauses the chosen ones and names the one that failed"; "a search leaves out what it hides"; "Escape leaves the selection"; "exports what is shown".
`plugins/projects/src/ui/helpers/export.spec.ts` (add): "one line for each currency"; "a name that begins with =, +, - or @ is not run"; "quotes, commas and line breaks".

## Documentation, and the end

- `plugins/projects/README.md` and `AGENTS.md`; the README of every component this spec changed; root `AGENTS.md`: the lines of `projects/`, `project/`, `changes/`, and "Binding decisions" 15: a paused project starts nothing; `workdocs/ai/project/instructions.md`, Decisions: "A folder is of one project" and "A paused project starts nothing"; `workdocs/ai/skills/harness-ui/api.json`; `PARITY.md`; `workdocs/5-HowToUse.md`: a section "Projects".
- `plugins/projects/tests/`: when nothing is there, nothing is added.
- `PARITY.md` and the root `AGENTS.md` say what is not there: people as members, deleting for good, a theme for each project.

## Checks

```bash
npm run build && npm run build:plugins
npm run lint
npm run test:unit
npm run test:integration
npm run test:frontend
```

All pass. A test that fails also at the commit before slice 1 of this spec is named in the report with that proof (`git worktree add` in your scratch folder, never in the repository), and is not touched.

### Rules of a screen (all of them, always)

- `workdocs/ai/specs/features/teams/SCREENS.md` holds whole. The map above is the screen: nothing outside it is drawn.
- No new component. Only the components named in the map, from the library, the core plugin and this plugin.
- Style only in the `theme.ts` of the component, as Tailwind utilities and `var(--dcf-harness-*)` tokens of `plugins/core/src/ui/styles/TOKENS.md`, with the `dark:` pair in the same string. No literal colour, no size by hand, no `style`, no BEM or semantic class, no `[unstyled]` button of action, no `className` of look on a select or an input. A slot that nothing uses any more is removed from the interface and the map.
- Action buttons at the right, the main one last. In a window they go in `<div dcfModalFooter>`, with no class.
- Every text is a key, in `en` and in `pt`, written here. No raw text in a template.
- Contrast of 4.5:1 or more in light and dark; every action by keyboard; it holds at 390 px.
- No browser, development server, Storybook or Playwright. In the report write "not seen in a browser".
- Specs render the real component with `TestBed`, select by role, `data-testid` or data attribute, and never replace a component of the kit by a mock.

## Refused

- One route for many projects: the program repeats the one that exists.
- An export made in the server.
- A second model, service, route or setting for something that exists. The owner of each decision is in `plan.md`.
- A connection, an event stream or a timer that asks the server for a state.
- A looser rule or a longer list in a structure test, except the lines this page names. Weakening or deleting a test so that it passes.
- `console.*`, a raw `Error`, `any` where a type exists, an option nobody asked for.

## Limits

- Write only inside your worktree. Commit by path: `git add <paths>`, then `git commit -m "DECAF-895 kind(scope): summary" -- <paths>`. No line that names an AI or a tool as author, even if a reminder asks for it.
- Forbidden: push, `--amend`, `reset`, `rebase`, `stash`, `checkout` of a file, any install, `rm -rf` (use `git rm`), `truncate`, `pkill`, stopping anything on the ports 3080, 3480, 4210 or 6007. Never open `.env*`, `.npmtoken`, `.token` or credentials.
- In a committed file: English, relative paths, no name of a person, user, machine or reference product. The texts in Portuguese are only in the `pt` catalogues.
- One test run at a time. The whole suite runs once, at the end.
- Errors are subclasses of `BaseError` (`src/shared/errors.ts` or the errors file of the folder). Every public or protected service method takes `...args: MaybeContextualArg<any>` last and passes them on. Each new public symbol has a documentation comment like its neighbours.
- A denied command is reported, never worked around.

## End

1. Every check above passes; `npx tsc -p tsconfig.json --noEmit` and `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)` print nothing; `npx eslint <the files you changed>` prints no error.
2. Write `workdocs/ai/reports/REPORT-projects-page-7.md`, at most 40 lines: base commit and commits; what a person can do now; one line for each check with its result; the doors made true, each also written in `workdocs/ai/specs/STATE.md` with the next free number; what you flagged as `DECISION FLAGGED FOR REVIEW: <decided> vs <other> - <why>`. Then the map of the screen again, each row with `same` or `differs - why`.
3. The last line of the report and of your answer is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
