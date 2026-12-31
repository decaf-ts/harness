# Implementer, onboarding slice S3: the first workspace

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
Start only when slice S1 is approved: `plugins/core/src/ui/onboarding/` exists. Otherwise change nothing and answer `STATUS: BLOCKED - <what is missing>`.
It may run beside S2, which works in `plugins/providers`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` and `design/SPEC.md`. Build only this slice. Query CodeGraph, or `graphify query`, before `grep`, and trust the code over this page: it was read on 2026-12-27.

## Result

Criteria 37 to 42 of `plan.md`; checks C47 to C51 of `checks.md`. The window gets its last step: a workspace is created and its chat opens, or the person skips.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md` when the Skill tool does not know the name)

1. `spec-lean`, its `references/build.md`: tests come from the checks.
2. `harness-plugin`, with `references/decorators.md` and `references/feature-end-to-end.md`; then `harness-ui-components`, with its three references. Before any file.
3. `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-code-smells`, `decaf-angular-testing`.
4. `frontend-design`, `accessibility-audit`, `typescript`, `vitest`.

## Files

Yours: `plugins/workspaces/**`; `PARITY.md` when no one else has it changed.

- `plugins/workspaces/src/ui/components/folder-browser/` (`DcfHarnessWorkspacesFolderBrowserComponent`), taken out of `components/harness-new-workspace-dialog/`, which draws it. `folder` is another component, of the side menu: do not touch it
- `plugins/workspaces/src/ui/components/onboarding/` (the step), `plugins/workspaces/src/ui/services/onboarding.service.ts` (`DcfHarnessWorkspacesOnboardingService`, all the rules)
- `plugins/workspaces/src/ui/{panels,plugin,public-api}.ts` (`workspaces.onboarding`, order 30, `props.skippable: true`), `i18n/{en,pt}.json`

Never: `plugins/core/**`, `plugins/providers/**`, `src/frontend/**`, `src/backend/**`, `tests/integration/server/onboarding.test.ts` (of S2 now). When the contract of S1 does not serve, flag it with the exact change.

## What the code has today

- `HarnessUiApi`: `createWorkspace({ path, title })`, `workspacePickerList(path?)`, `workspacePickerCreate(path, name)`. Creating is safe to repeat: a folder that already is a workspace gives that one.
- The server refuses protected folders (403) and folders that do not exist or are files (400), with an English sentence: the screen speaks by status, with the texts of `design/SPEC.md` section 7.
- The approval mode is `sessionPermission` of the general settings, by `HarnessPreferencesService.saveGeneral`. Empty means the one of the server: the step starts at `edits` then. Names and texts: `harness.workspace.approval.{mode,description}.*`, already in the application; the modes are the constant of `@decaf-ts/harness-core/shared`.
- Order of "Create and start": mode, workspace, address. The window stores `done` and leaves; the step does not navigate. `leave()` of the hooks gives `/workspace/<id>`, and when skipped the workspace in use or `/home`: a new server has no workspace at all, and `/workspace` alone leads to Home.
- After creating, the list that the Workspace page keeps has to know it: look at how the dialog of the list does it, and use the same way.
- The browser of folders shows folders only, starts at the path typed or at the root the server chooses, and its Escape closes it alone.

## Steps, one commit at least for each

1. The folder browser out of the dialog, with the specs of the dialog unchanged and green: C51.
2. The service, no screen: C48, C49, C50.
3. The step and its panel, texts, focus: C47, the pictures of C49.

## The real pictures

- Open the drawing first, every state of this slice, in both palettes and at the three widths. `design/onboarding.html` shows each at its real size.
- Demo server of your own: a free port that you ask the system for, never 3080, 3480, 4210, 4220, 6007 or 17480 to 17489; `HARNESS__HOME` and `PERSISTENCE__ROOT` in a folder of `mktemp -d`, empty at the start; `HARNESS__PORT` with the port; `HARNESS__LLM__*` absent from its environment. Build the page to a folder of its own, ignored by git (`cd src/frontend && npx ng build --configuration production --output-path ../../build/onboarding`), and give page and API from one address with `src/backend/server/local/LocalPage.ts`, or with a small server of files in your temporary folder that sets `HARNESS_API_BASE_URL` in the page. Do not run `npm start` nor `patch-env`: they stop servers of others and write a shared file.
- Folders for the demonstration: some empty ones in your temporary folder; the server allows that place. `/etc` is refused.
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

- `Build` of `checks.md`, and the runs `workspace`.
- `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/plugin-list.test.ts tests/unit/structure/import-boundaries.test.ts tests/unit/structure/tags-held.test.ts`
- `npx vitest run tests/unit/plugins/workspaces` and `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts'`

## End

Commit everything, then write `workdocs/ai/reports/REPORT-onboarding-s3.md` (ignored by git): base and commits; each file and why; the output line of each check, of `Build` and of the area; the table of the comparison with the drawing; the components reused and from where, and the new ones; the lines other files need, among them the doors of the plan for `workdocs/ai/specs/STATE.md` with the next free number; the flagged decisions. A gate you could not run is said, never taken as passed. Its last line, and the last of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
