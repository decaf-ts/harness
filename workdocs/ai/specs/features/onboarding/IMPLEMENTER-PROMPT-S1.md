# Implementer, onboarding slice S1: the window, its contract and the step of the plugins

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
Start only when slice S0 is approved and the library is here: `grep -c CRUD_WIZARD_PAGE_CHANGE_HANDLER angular-lib/types/decaf-ts-for-angular.d.ts` is not 0 and `wizardActions` is found in `angular-lib/fesm2022`. Otherwise change nothing and answer `STATUS: BLOCKED - the library was not synced`.
Nothing else of this feature runs beside it.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` and `design/SPEC.md`; skill `decaf-angular-renderer` before the wizard. Build only this slice. Query CodeGraph, or `graphify query`, before `grep`, and trust the code over this page: it was read on 2026-12-27.

## Result

Criteria 4 to 23 of `plan.md`; checks C4 to C27 of `checks.md`. At the end `/onboarding` opens by its address, with the window complete and one step, the one of the plugins, which really turns them on. Nobody is led there yet, and nothing decides when it shows: that is S4. Finishing here leads to Home and stores nothing about progress. With one step the bar has one part and the last button says "Create and start": that is right for now.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md` when the Skill tool does not know the name)

1. `spec-lean`, its `references/build.md`: tests come from the checks.
2. `harness-plugin`, with `references/decorators.md` and `references/feature-end-to-end.md`; then `harness-ui-components`, with its three references; `harness-settings`, `references/{model,saving}.md`, for the field. Before any file.
3. `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-code-smells`, `decaf-angular-testing`, `decaf-angular-renderer`, `decaf-angular-pages`.
4. `frontend-design`, `accessibility-audit`, `typescript`, `vitest`.

## Files

- Field: `plugins/core/src/shared/{settings,constants/general}.ts`, `plugins/core/src/shared/models/GeneralSettings.ts`, `plugins/core/src/ui/preferences/harness-preferences-api.ts`, `tests/unit/plugins/core/general-settings.test.ts`
- Manifest: `src/backend/plugins/{types,PluginLoaderService}.ts`, `plugins/core/src/ui/services/notices.service.ts` (the type of a status), the `package.json` of the 20 plugins of `design/SPEC.md` section 6, `tests/unit/plugins/plugin-onboarding.test.ts`, `tests/integration/server/onboarding.test.ts` (C27)
- Window: `plugins/core/src/ui/plugin.ts` (`CorePlugin`: texts, slot in `start()`, its panel), `plugins/core/src/ui/panels.ts`, `plugins/core/src/ui/shell.ts`, `plugins/core/src/ui/public-api.ts`, `plugins/core/src/ui/i18n/{en,pt}.json`, `plugins/core/src/ui/onboarding/` (contract with `skippable` and `required`, slot and registry, `onboarding.service.ts`, `onboarding-plugins.service.ts`), `plugins/core/src/ui/components/{onboarding,onboarding-plugins}/`, `src/frontend/src/app/plugins/plugins.generated.ts` by `npm run plugin-list`
- Route: `src/frontend/src/app/AppRoutes.ts`, `src/frontend/src/app/pages/onboarding/OnboardingPageModel.ts`
- `tests/unit/structure/onboarding.test.ts` (C6, C14, C15)
- Documents: `plugins/core/{AGENTS,README}.md`, `workdocs/ai/skills/harness-plugin/SKILL.md` (table of slots, manifest, and that the core names this one slot), `src/backend/plugins/AGENTS.md`, `workdocs/plugin-development.md`, root `AGENTS.md`, `PARITY.md`

Never: `plugins/providers`, `plugins/workspaces` beyond their `package.json`, `desktop/**`, `src/frontend/src/app/guards`.

## What the code has today

- `DcfCrudWizardComponent`: `pages`, `children` and `startPage` are read once in `ngOnInit`; the children of a page are published 25 ms after the move and destroyed at the next one; `handlers.pageChange` runs bound to the wizard and may answer a promise; `pageEvent` with `completed: true` comes before that answer. `validateFields` throws with no form: give `parentForm` a `FormArray` with an empty `FormGroup` for each page, and prove in the spec that an empty group is valid.
- The words of the wizard in Portuguese are European and "submit": give `locale` a prefix of ours with `previous`, `next`, `submit`, `saving`. The name of the bar is `component.crud_wizard.steps`, fixed in the template: check that the application shows it translated, and flag it if not.
- `registerPanelSlots`, `registerPluginPanels` and `PluginPanel` (`plugins/core/src/ui/plugin/panels.ts`): panels and owner arrive in any order, `injector` is `null` while the plugin is off. Hosts to copy: `plugins/workspaces/src/ui/components/bottom` and `plugins/providers/src/ui/components/tabs`.
- The core is the only plugin with no `src/ui/plugin.ts`; `bin/plugin-list.mjs` takes it as soon as the file exists. A folder `plugin/` is beside it: import with the full path. Its texts are in the i18n of the application today; put only the new ones in the plugin.
- `DcfHarnessNoticesService`: `ready`, `statuses`, `setPluginEnabled(id, enabled)`, which rejects with the reason of the server.
- `GeneralSettings`: a new option needs the field, `DEFAULT_GENERAL_SETTINGS`, its reader in `READERS`, `GeneralSettingsField`, and the type in `harness-preferences-api.ts`. `logo` shows how a field with a row of its own is declared; the row itself is of S4, so hide the field for now.
- The loader reads `decaf.plugin.settings` near line 5901 and builds a status near line 5695: the block goes the same way.
- `login` in `AppRoutes.ts` is a route with no menu and no header.
- The application sets its font on every element with a rule out of any layer: a command needs `font-mono!`.

## Steps, one commit at least for each

1. The field: C23.
2. The block of the manifest, read, checked and answered, then the 20 manifests: C14, C15, C22, C27.
3. Contract, slot, service of the window, `CorePlugin`: C5, C6, C7.
4. The window with the wizard, language and theme: C4, C8 to C11. The service has already the methods S4 needs only if this slice calls them; else leave them out.
5. The step of the plugins: C12, C13, C16 to C21, C24 to C26.

A test of the window uses panels of test, not the ones of the plugins that do not exist yet.

## The real pictures

- Open the drawing first, every state of this slice, in both palettes and at the three widths. `design/onboarding.html` shows each at its real size.
- Demo server of your own: a free port that you ask the system for, never 3080, 3480, 4210, 4220, 6007 or 17480 to 17489; `HARNESS__HOME` and `PERSISTENCE__ROOT` in a folder of `mktemp -d`, empty at the start; `HARNESS__PORT` with the port; `HARNESS__LLM__*` absent from its environment. Build the page to a folder of its own, ignored by git (`cd src/frontend && npx ng build --configuration production --output-path ../../build/onboarding`), and give page and API from one address with `src/backend/server/local/LocalPage.ts`, or with a small server of files in your temporary folder that sets `HARNESS_API_BASE_URL` in the page. Do not run `npm start` nor `patch-env`: they stop servers of others and write a shared file.
- The states 11 and 12 need a server that waits and one that refuses: hold or change the answer in the browser (`page.route`), never the code.
- For each `browser` check: the window of the browser at the size in the name of the picture (390 with a touch screen, as the drawing), the same data, the picture kept in your temporary folder. The drawing has the three steps and your slice does not: compare the content of the step (from its title to the last field or row, the extra button and the status line), and leave out the bar, Back, Skip and the words of Next. S4 takes the pictures that stay. Never resize an image.
- Compare item by item and write the table in the report, one line for each: position and size of the card, bar, title, each text letter by letter, each control (height, border, radius, distance), icon, colours, and what is not in the drawing. `same`, or `differs: <drawing> / <application>`. A difference is corrected in the code; one you cannot correct is flagged with its cause. The font of the system in a command and the caret may differ.
- Then look at the same states at 1024 and 390, dark and English, and at the keyboard path of `design/SPEC.md`, section 8. Read the console: 0 errors of ours.

## Working rules

- See each test fail once for the right reason, before the code. The title of each test is the one in `checks.md`.
- No option, class or file the plan does not name; no copy of the template of the wizard; no CSS where a token or a utility exists; no `!important` but where `design/SPEC.md` says it.
- The contract of the plugins is never loosened, nor is a row added to the table of pending work of the structure test. Where it does not fit, stop that part and flag it.
- Commits: exactly `DECAF-895 kind(scope): summary`, by path, `git commit -- <paths>`, with no line that names an AI. No push. Before each commit run `graphify update .` in the foreground. When `.git/index.lock` exists, wait. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`.
- Others work in this checkout. Read a shared file again just before you edit it. A file with a change that is not yours is not edited: write in the report the exact lines it needs. When you cannot do without it, wait for its commit, and flag it.
- One test run of this repository at a time, by anybody: look with `ps` and wait. A failure that was there before you is proven at your base and said, not fixed.
- No install and no change in `node_modules`: `node_modules/@decaf-ts/for-angular` must stay a link; look at it before and after. Never run `bin/lib-sync.sh`: the coordinator does. The one exception is the form with `DECAF_LIB_SYNC_RESOLVE_ONLY=1` in `checks.md`, which only prints a folder.
- Never open `.env*`, `.npmtoken` or `.token`. Never stop or use the ports 3080, 3480, 4210 and 6007. End only the processes you started, by their id.
- Temporary files go to `mktemp -d`; remove them, and `build/onboarding`, with `npx --no-install rimraf <path>`, never `rm -rf`.
- The repository is public: no private name, path, token or name of a reference application in a versioned file. English in every file, except the Portuguese texts, which are Brazilian.
- Failures are `BaseError` subclasses; no raw `Error`, no `console.*`. Services of the server take trailing contextual arguments and `logCtx`. Each new public symbol has its documentation comment; each new component its README and spec.
- Work found outside the slice becomes a file in `workdocs/ai/artifacts/`. A choice of yours: `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## Gates

- `Build` of `checks.md`, and the runs `server`, `window` and, for C27, `path`.
- `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/plugin-list.test.ts tests/unit/structure/import-boundaries.test.ts tests/unit/structure/tags-held.test.ts`
- `npx vitest run tests/unit/plugins/core plugins/voice/tests plugins/browser/tests tests/unit/plugins` and `npm run test:frontend -- '../../../plugins/core/src/ui/**/*.spec.ts'`

## End

Commit everything, then write `workdocs/ai/reports/REPORT-onboarding-s1.md` (ignored by git): base and commits; each file and why; the output line of each check, of `Build` and of the area; the table of the comparison with the drawing; the components reused and from where, and the new ones; the lines other files need, among them the doors of the plan for `workdocs/ai/specs/STATE.md` with the next free number; the flagged decisions. A gate you could not run is said, never taken as passed. Its last line, and the last of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
