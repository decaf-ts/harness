# Implementer, onboarding slice S4: the first start

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
Start only when slices S2 and S3 are approved and slice S4 of the feature `desktop-linux`, which changes the same settings page, is not running. Otherwise change nothing and answer `STATUS: BLOCKED - <what is missing>`.
Nothing else of this feature runs beside it.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` and `design/SPEC.md`. Build only this slice. Query CodeGraph, or `graphify query`, before `grep`, and trust the code over this page: it was read on 2026-12-27.

## Result

Criteria 43 to 51 of `plan.md`; checks C52 to C57 of `checks.md`. The window opens by itself on the first start, continues where it stopped, ends in the chat, never comes back, and opens again from Settings.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md` when the Skill tool does not know the name)

1. `spec-lean`, its `references/build.md`: tests come from the checks.
2. `harness-plugin`, with `references/decorators.md` and `references/feature-end-to-end.md`; then `harness-ui-components`, with its three references; `harness-settings`, for the row. Before any file.
3. `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-code-smells`, `decaf-angular-testing`, `decaf-angular-pages`, `decaf-angular-route-access`.
4. `frontend-design`, `accessibility-audit`, `typescript`, `vitest`.

## Files

- `plugins/core/src/ui/onboarding/onboarding.service.ts` (does it show, where it continues, what is stored), the window for the reopened state and the end
- `src/frontend/src/app/guards/onboarding.guard.ts` and its spec, `src/frontend/src/app/AppRoutes.ts` (the guard on `home` only)
- `plugins/core/src/ui/components/onboarding-row/`, `plugins/core/src/shared/models/GeneralSettings.ts` (the field drawn as that row, as `logo` is), `plugins/core/src/ui/helpers/settings-tabs.ts` (last of the first group of General)
- `tests/integration/server/onboarding.test.ts` (C57), `src/frontend/src/app/components/main/main.component.spec.ts` (C56)
- Documents: `plugins/core/{AGENTS,README}.md`, root `AGENTS.md`, `PARITY.md`, `README.md` (one line in the first steps)

## Rules of the decision, all in the service

- Read once at the start of Home: `HarnessPreferencesService.loaded`, then `onboarding`. `done`: Home, no request. The id of a step: the window. Empty: `HARNESS_PROVIDERS_API.aiProviders()`; none is the window, one is Home, and that answer is remembered for this load of the page.
- `loaded` ends also when the settings could not be read, and then the values are the defaults: an unread setting must not look like an empty one. Find how to tell them apart in that service, and make the smallest change there.
- Whatever fails leads to Home. The window opens by itself only while a panel with `props.required` is on, known from the registry of the slot after `DcfHarnessNoticesService.ready`. Name no plugin: C6 reads these files.
- First run or reopened is decided when the window opens, and does not change after. `/onboarding` typed in the address on an install that does not need it counts as reopened: it stores nothing.
- First run: the id of the first step is stored before the first `complete()`; since choosing Claude Code already turns it on, store it when the window opens. Refused (403, a device with limited access): Home, and the service does not lead back in this load.
- Each next id when Next shows its page. A failure there is only logged. Back stores nothing.
- The end: `complete()`, then `done`, then the address of `leave()`. `done` refused: stay, with the text, and the next press tries only what is missing.
- Reopened: step 1, `done` stays; "Back to Settings" calls `closed()` of each step and leaves; finishing or skipping leaves in the same way.

## The proof on the real server

C57 has two parts: the routes in the integration test, in the order the window calls them, with a restart; and the walk in the browser on your demo server, twice, as the check says. Write in the `Walked` line of `checks.md` what you did and what the page showed.

## The real pictures

- Open the drawing first, every state of this slice, in both palettes and at the three widths. `design/onboarding.html` shows each at its real size.
- Demo server of your own: a free port that you ask the system for, never 3080, 3480, 4210, 4220, 6007 or 17480 to 17489; `HARNESS__HOME` and `PERSISTENCE__ROOT` in a folder of `mktemp -d`, empty at the start; `HARNESS__PORT` with the port; `HARNESS__LLM__*` absent from its environment. Build the page to a folder of its own, ignored by git (`cd src/frontend && npx ng build --configuration production --output-path ../../build/onboarding`), and give page and API from one address with `src/backend/server/local/LocalPage.ts`, or with a small server of files in your temporary folder that sets `HARNESS_API_BASE_URL` in the page. Do not run `npm start` nor `patch-env`: they stop servers of others and write a shared file.
- A provider for the tests is a local server of yours that lists 214 models, waits, or answers 401. Claude Code is the program of test of `tests/integration/server/cli-provider.*`, by the `PATH` of your server. Never a real key, provider or account.
- For each `browser` check: the window of the browser at the size in the name of the picture (390 with a touch screen, as the drawing), the same data, the picture saved beside the drawing with `.running.png` before the extension, for **every** `browser` check of `checks.md`, the ones of S1 to S3 too: only now the window has the three steps. Never resize an image. Commit them.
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

- `Build` of `checks.md`, and the runs `first`, `window` and `path`, then every run of `checks.md`.
- `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/plugin-list.test.ts tests/unit/structure/import-boundaries.test.ts tests/unit/structure/tags-held.test.ts`
- `npm run test:frontend -- '**/*.guard.spec.ts' '**/main.component.spec.ts'` and `python3 <spec-lean>/scripts/check_proofs.py onboarding`

## End

Commit everything, then write `workdocs/ai/reports/REPORT-onboarding-s4.md` (ignored by git): base and commits; each file and why; the output line of each check, of `Build` and of the area; the table of the comparison with the drawing; the components reused and from where, and the new ones; the lines other files need, among them the doors of the plan for `workdocs/ai/specs/STATE.md` with the next free number; the flagged decisions. A gate you could not run is said, never taken as passed. Its last line, and the last of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
