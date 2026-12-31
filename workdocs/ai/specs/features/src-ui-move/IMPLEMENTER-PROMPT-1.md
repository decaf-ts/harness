# Implementer, part 1: the side menu of the Workspace goes to its plugin

You run alone: nobody answers a question. In a doubt decide, go on, and flag it.
Start only when `connections` step 4 is committed and approved (`workdocs/ai/specs/features/connections/REVIEW.md`). Otherwise change nothing and reply `STATUS: BLOCKED - <what is missing>`. Step 5 of `connections` may run beside you.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md`; in this folder `plan.md`, `checks.md`, `REPORT.md`, `evidence/MAP.md`, `evidence/TRIAL.md`; the ticket
`workdocs/ai/artifacts/TICKET-26-12-2026-02-move-what-is-left-of-src-ui-to-the-plugins.md`. The code may have moved since 2026-12-26: search again (CodeGraph, or `graphify query`, before `grep`) and trust the code.

Nothing a person sees or does changes: same look, texts, shortcuts, test ids, behaviour.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md`)

1. `harness-plugin`, with `references/decorators.md`
2. `harness-ui-components`, with `references/which-component.md` and `references/menus-and-dialogs.md`
3. `decaf-angular`, `decaf-angular-component`, `decaf-angular-testing`, `decaf-code-smells`
4. global, when your harness has them: `typescript`, `vitest`, and `spec-lean` (its `references/build.md`)

## Steps of the playbook (refactoring)

1. Commit the pin first; it passes on the base.
2. Subtraction commit: delete what the list names.
3. Reshape in small behaviour-preserving steps, the pin green after each. For an API reshape, migrate every caller and delete the old API in the same wave: no shims, no parallel old and new paths. Spot-check each rename against the files (strings, prose, back-references).
4. Equivalence proof on the real artifact: the pin, plus for a larger reshape a script that diffs old and new outputs or a recorded baseline replayed against the new code.
5. Report in `REPORT.md`: the structure that changed, the pin, the equivalence proof, what got simpler (fewer layers, fewer branches, smaller mutable scope), `## Tokens`.

Here the subtraction list is empty, and your report goes to `workdocs/ai/reports/` (see End), not to `REPORT.md`.

## Commit 1 - the pin

- `git rev-parse HEAD > workdocs/ai/specs/features/src-ui-move/evidence/part-base` after this commit (do not commit that file). Build the client: `cd src/frontend && npx ng build --configuration production --output-path ../../build/part-before --stats-json`. `build/` is ignored by git.
- Three components of the side menu have no spec. Write them beside the component, on the code as it is, and see them pass:
  - `src/frontend/src/app/components/shell-menu-actions/shell-menu-actions.component.spec.ts`: the actions in the order of `order`, in icons, in a list and in the rail, with their test ids and accessible names; the fifth action goes to the overflow; a route navigates, a handler runs; a shortcut with keys shows them at the end of the row
  - `workspace-sidebar-host.component.spec.ts`: three actions appear when it is created and leave when it is destroyed; each calls the sidebar
  - `src/ui/harness/workspaces/harness-workspace-sidebar/harness-workspace-sidebar.component.spec.ts`: choosing a conversation, a workspace, a new one and an archived one reach the page service; `init` runs once; a change of `sessions()` reads the list again
- Run them and the 95 tests of the list. Write the numbers in the report.

`DECAF-895 test(workspaces): pin the side menu of the Workspace`

## Commits 2 and 3 - what the scripts write

Read `evidence/move-ui.mjs` and `evidence/move-table.mjs` whole first. From the repository root, with `E=workdocs/ai/specs/features/src-ui-move/evidence`:

```bash
node $E/move-ui.mjs --root . --part 0 && node $E/wire-entry.mjs --root . testing
# commit 2: DECAF-895 refactor(ui): give the test support a place and an alias of its own
node $E/move-ui.mjs --root . --part 1 && node $E/wire-entry.mjs --root . workspaces/menu
# commit 3: DECAF-895 refactor(workspaces): move the side menu to its plugin
```

- Two commits, in this order: the second script refuses files the first one changed until they are committed. For any other file with edits that are not committed, wait for their author, never put them away. A line `look:` is a thing it could not decide: solve it in commit 4. `nothing at <path>` for a file that is there means the table is old: correct the table, and say it.
- Your three new specs move with their folder; the table has the row of the actions one already.
- The four type checks of `Build` pass after each. Commit these files and nothing else, with an edit of the scripts, when one is needed, in a commit of its own before: the reviewer runs the same commands on each parent and compares the trees.

## Commit 4 - what the scripts leave

- `component-selector`, `component-dynamic`, `component-readme`, `public-api` of `tests/unit/structure/plugin-structure.test.ts`, for the moved components: `app-shell-menu-actions` becomes `ngx-decaf-harness-workspaces-actions`, `app-workspace-sidebar-host` goes away in the split. Export the actions from `public-api.ts` too: the rule reads that file; the application keeps `ui/menu`.
- `plugin-list.test.ts`: the shell and the Settings menu take `@decaf-ts/harness-workspaces/ui/menu`. Give that one import its named exception, as `CHAT_CONTRACT` has. `WORKSPACE_PAGE_CONTRACT` takes the sidebar.
- `settings-empty-state.test.ts` refuses the library's empty state in a plugin, because of the border it draws inside a settings card. The list is not a settings screen: name its template, with this reason, in the list of the test (its rule for settings screens stays whole).
- `menu-overrides.test.ts` reads the theme of the actions by its old path.
- **A trap.** The tests `b1` to `b18` of `tests/unit/frontend/harness-ui` count test ids in an old commit, by folder. The scripts give them the new folder, which that commit does not have, so they count zero and pass with nothing proven. `move-ui` writes `moved-folders.json` (new folder to old one): make `baselineOf` of `chat-moved-folders.ts` read it,
  use `baselineOf` in every one of these tests that reads the old commit, and add one expectation in the shared helper: the old folder has files in the old commit.
- `own-texts.test.ts` reads the file of the time buckets by a path made of parts.

`DECAF-895 refactor(workspaces): give the moved side menu its names and its tests`

## Commits 5 and on - each section a component

Target: the table "The side menu after part 1" of `plan.md`, in `plugins/workspaces/src/ui`. Folders and files with the short name, classes `DcfHarnessWorkspaces<Name>Component`, selectors `ngx-decaf-harness-workspaces-<name>`, each with `theme.ts`, template, styles when it has any, spec and README, exported by `public-api.ts`. One commit for each step, the pin green after each:

1. **The state first**: `services/session-list.store.ts`, `DcfHarnessWorkspacesListStore`, a plain `@Injectable()` given by the list in its `providers`, so each list has its own. It takes from the class, with no change of logic: load with its generation and its replayed changes, notices, reads joined by conversation, archive and restore, pins, query, folds, groups. The order of calls and effects stays: an answer older than a notice is
   still ignored. The component keeps its inputs, its outputs and what needs the element (focus, dark class, the click it blocks while the question is busy).
2. **The row**: `row` replaces the templates `sessionRow`, `statusSlot` and `forkMark`, and draws a search result with an input. Its menu stays `ngx-decaf-harness-menu`, whose rows come from one function of the store: `conversation-menu` adds rows there and nowhere else.
3. **`archive-dialog`**, then **`filter`** (button, menu, search box), **`folder`**, **`pinned`** and **`conversations`**.
4. **`list`** puts them together, in one workspace and in all of them: what is left of `harness-workspace-sessions-list`, renamed. `sidebar` joins the two hosts of today in one component. Both wrappers `data-testid="workspace-sidebar-host"` and `"workspace-sidebar"` stay in the page: specs and the owner's styles find them.

Rules of the split:

- The elements in the page do not change: a new host element takes `class="contents"`, and nothing that measures or scrolls (`theme.list`, `min-h-0 flex-1`) gets a box around it. `tests/unit/frontend/harness-ui/sessions-list-host-layout.test.ts` guards it.
- One copy of the menu of archived rows: today its markup is written twice. `compare-ui` then says 2 -> 1 for its test ids: write each such line in `evidence/meant.txt` (its form is in the header of the script), with the reason. Any other difference is an error.
- The specs of the list move to the component that has the behaviour, with title and expectations. None is deleted, none is loosened. What needs the whole list stays with `list`.
- A shared class map goes to the component that uses it. No class changes.
- No component of 300 lines, no input that only passes another one through three levels: the sections read the store.

## Before the end

- `evidence/compare-ui.mjs`, the checks C1 to C8, the whole `npm run test:frontend` once, `Build`, and `ng build` to `build/part-after` with `first-load.mjs`.
- `AGENTS.md` (module map), `plugins/workspaces/AGENTS.md` and `README.md`, `src/frontend/AGENTS.md`, `tests/unit/structure/ui-homes.test.ts` with "the side menu of the Workspace is in its plugin", and the documentation comments of what moved: `@module`, and the lines that say where a thing lives. `PARITY.md` when it names a moved file.

## Frontend prompt

It holds for the split. Where it asks for a screenshot, BROWSER below decides.

### Slots

- ANALOG: the component being split is its own source, and binding: `src/ui/harness/workspaces/harness-workspace-sessions-list/harness-workspace-sessions-list.component.html` (header and folder selector from line 32, sections from the pinned header, rows at the template `sessionRow`, question at line 689). For the folder of a component: `plugins/core/src/ui/components/settings/tabs/`.
- SKILLS: the list at the top of this prompt.
- FACTS: `forgetRightPanelSession` comes from `@decaf-ts/harness-side-panel/ui/registry`; `rowMenuItems` is at line 791 of the component, `activityLines` at line 999; the shell draws the actions in `src/frontend/src/app/components/shell/root-shell.component.html`, and Settings in `settings-menu-top`.
- BROWSER: not opened, by order of this flow. No rendered screen may change: `compare-ui.mjs` and the specs prove it, and the report lists what the owner must look at.
- GATES: scoped specs with `npm run test:frontend -- <globs>`, the structure tests, the `Build` line of `checks.md`, and the whole `npm run test:frontend` once at the end. Not yours: a development server, Storybook, the integration suite beyond the files named here.

### Frontend rules (mandatory)

1. **Read first.** The repository `AGENTS.md` and the files it imports (imports are not expanded for you: project instructions), then the known pitfalls in ai-memory (`memory_query` with the area terms, `path_prefix: "gotchas/"`, then `_rules/`; read the top hits and check them against the code), then each skill in SKILLS by path (when the Skill tool answers "Unknown skill", read its `SKILL.md`). `frontend-design` serves craft only: repository skills, the analog and the existing kit win over any aesthetic preference.
2. **Reference Map before the first edit**, printed in your report: target, analog, kit primitives used, styles and tokens inherited, repository rules applied, gaps. Every line is a `file:line` of a file you opened in this run.
3. **Copy the analog.** ANALOG is the source: mirror its structure, primitives, props, spacing and class conventions. Do not choose between sibling patterns. What the analog does not cover is a `DECISION FLAGGED FOR REVIEW`, never a silent choice.
4. **Kit first.** Search the kit's barrel and exports by use-case name (confirm, risk, empty state, status) before composing generic primitives. Compose the ready sibling component through its props: no inline stand-in, no new host method, no new primitive, wrapper or stylesheet when the kit or the analog has one. A kit component you need that does not exist: stop and report.
5. **Tokens only.** No hard-coded colour, size or spacing where a token exists; classes live where the repository keeps them (theme file, CSS module); dark variants included.
6. **Labels never wrap** on tabs, segments and buttons; at narrow widths change the layout (stack), not the label.
7. **Accessibility, WCAG 2.2 AA, without being asked.** Semantic HTML before ARIA; accessible names unique per row (include the item name); an icon-only button has a translated `aria-label` and a visible tooltip; visible focus, and focus lands on a sensible control after an action removes or changes the focused one; contrast at least 4.5:1, dimmed states included; targets at least 24x24 CSS px; full keyboard operation; `prefers-reduced-motion` respected.
8. **Cursor.** `pointer` on enabled clickable controls, `not-allowed` on disabled ones, through shared styling where practical.
9. **States and feedback.** Loading, empty, error and success for every data-driven view; destructive actions confirm; forms validate inline, message tied to the field. Copy is for the end user: a button names its action, an error says what happened and how to fix it.
10. **Localization.** Every new or changed string in every locale catalogue the repository ships; no raw enum or status value on screen, and an unknown value falls back safely.
11. **No reflex decoration:** no tracked-out caps eyebrow, middle-dot meta string, trailing arrow on links, numbering on non-sequences, gradient wash, identical cards with one radius and one grey shadow.
12. **Scope.** Edit only where the task names. Public API, events and timing stay as they are unless the task says otherwise.
13. **Tests and docs travel with the change.** Component tests follow the repository's test skill: render for real, never mock the framework's hooks, a test changes only with the claim it proves. Update the component README and story where the repository keeps them; doc comments follow the common rule on code documentation.
14. **Gates.** Run only GATES, in the foreground, one at a time, and report each duration. Run them only when the implementation is finished, not during the work. When a gate fails, fix the cause and run it again, repeating until it passes; a gate that cannot be made to pass is reported as failing with its output, never skipped or weakened. The package manager comes from the lockfile, never assumed. The full suite, heavy builds and the owner's dev server are not yours to run unless GATES lists them.
15. **Visual verification, per BROWSER.** A task that changes a screen is delivered with BEFORE and AFTER screenshots.
    - `delegate verifies`: check for a live dev engine first and never start a second one on the same data. BEFORE the first edit, screenshot the area to be changed (BEFORE); after the change, screenshot the same states again (AFTER), plus the analog. Each at a wide and a 390 px width, light and dark (a "dark" screenshot must be dark: check it), plus a keyboard walk; stop what you started, by PID only. Save every screenshot and other task evidence in the flow folder's `evidence/` directory (the spec folder's `<spec>/evidence/`, or in the bug/ticket route the task folder's `workdocs/ai/tasks/<task>/evidence/`; create it when missing): they travel with the flow folder, archive move included. A new screen has no BEFORE: say so. If the BEFORE shot was missed, take it from the base revision, never by discarding work in the tree. If the app cannot be run, stop short of claiming done: report `not visually verified` with the reason.
    - `not opened`: say plainly that the page was not opened in a browser and list the URLs and states the owner must check.
    - Typecheck and tests passing is not visual verification.

### Frontend report (added to the completion summary)

Reference Map; deviations from the analog and why; quality checklist (decoration, states, accessibility), each `verified` or `not checked`; BEFORE and AFTER screenshot paths in the flow folder's `evidence/` directory (`<spec>/evidence/`, or `workdocs/ai/tasks/<task>/evidence/` on the bug/ticket route), paired by state, or `not visually verified - check <list>`; kit findings worth a ticket; flagged decisions.

## Working rules

- The owner refuses excess: no option, class or file the plan does not name. A rename that no structure rule asks for is not made.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file with a change that is not yours: leave it out, or commit only your part, and flag it.
- One test run of this repository at a time, by anybody: look for another one before you start (`ps`), and wait. Between commits run only what you touched.
- Never loosen a rule of a structure test nor add to its table of pending work; the exceptions named above are the only ones. After each commit run `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts`.
- What failed before you is in `evidence/TRIAL.md`, "What fails without the move": compare by name, and run it at your base when a failure is not there.
- Update the documentation comments of what you touch, and give each new public symbol its own.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each commit run `graphify update .` in the foreground; `graphify-out/` is ignored by git.
- Forbidden: browser, push, any install, `rm -rf` (use `git rm`), `amend`; opening `.env*`, `.npmtoken` or `.token`; stopping the ports 3080, 3480, 4210, 4270 or 6007; changing `node_modules`; editing `src/ui/agent` beyond the import lines the script writes.
- The repository is public: no private name, token or path outside it in a committed file. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
- A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-src-ui-move-1.md`: base commit and commits, and which one is only the script; what moved and what was split; the full output of `compare-ui.mjs` and `first-load.mjs`; the output line of each check C1 to C8 and of `Build`; number of specs and tests before and after; what got simpler; what the owner must look at (the side menu open, collapsed, in
icons and in a list, light and dark, wide and 390 px, a long list; not opened in a browser by you); documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged. The files the scripts change are the ones they print.

- src/frontend/src/app/components/shell-menu-actions/*
- src/frontend/src/app/components/workspace-sidebar-host/*
- src/frontend/src/app/components/shell/root-shell.component.ts
- src/frontend/src/app/components/shell/root-shell.component.html
- src/frontend/src/app/components/settings-menu-top/settings-menu-top.component.ts
- src/frontend/src/app/components/settings-menu-top/settings-menu-top.component.html
- src/frontend/src/app/pages/workspace/WorkspacePageModel.ts
- src/frontend/src/app/plugins/tsconfig.browser-app.json
- src/frontend/tsconfig.json
- src/frontend/tsconfig.spec.json
- src/ui/harness/public-api.ts
- src/ui/harness/testing/*
- src/ui/harness/workspaces/harness-workspace-sessions-list/*
- src/ui/harness/workspaces/harness-workspace-sidebar/*
- src/ui/harness/workspaces/workspace-session-notices.ts
- src/ui/harness/workspaces/fallback-pipe.spec.ts
- plugins/workspaces/src/ui/menu.ts
- plugins/workspaces/src/ui/public-api.ts
- plugins/workspaces/src/ui/components/{actions,sidebar,list,folder,filter,pinned,conversations,row,archive-dialog}/*
- plugins/workspaces/src/ui/services/session-list.store.ts
- plugins/workspaces/src/ui/helpers/workspace-session-notices.ts
- vitest.config.ts
- tests/integration/frontend/session-list-live.test.ts
- tests/unit/frontend/harness-ui/*.test.ts
- tests/unit/frontend/harness-ui/chat-moved-folders.ts
- tests/unit/frontend/harness-ui/moved-folders.json
- tests/unit/structure/{plugin-list,settings-empty-state,own-texts,ui-homes}.test.ts
- tests/unit/plugins/workspaces/workspace-settings.test.ts
- AGENTS.md
- src/frontend/AGENTS.md
- plugins/workspaces/AGENTS.md
- plugins/workspaces/README.md
- workdocs/ai/project/CONVENTIONS.md
