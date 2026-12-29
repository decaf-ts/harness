# Implementer, onboarding slice S2: the default provider

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.
Start only when slice S1 is approved: `plugins/core/src/ui/onboarding/` exists. Otherwise change nothing and answer `STATUS: BLOCKED - <what is missing>`.
It may run beside S3, which works in `plugins/workspaces`.

Repository root, branch `refactoring`, in place: no worktree, no other branch. Read first, in full: root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Architecture before tests"); in this folder `plan.md`, `checks.md` and `design/SPEC.md`, and `plugins/providers/AGENTS.md` whole. Build only this slice. Query CodeGraph, or `graphify query`, before `grep`, and trust the code over this page: it was read on 2026-12-27.

## Result

Criteria 24 to 36 of `plan.md`; checks C28 to C46 of `checks.md`. The window gets its first step, and whoever finishes it has a default provider that answered.

## Skills, in this order (`workdocs/ai/skills/<name>/SKILL.md` when the Skill tool does not know the name)

1. `spec-lean`, its `references/build.md`: tests come from the checks.
2. `harness-plugin`, with `references/decorators.md` and `references/feature-end-to-end.md`; then `harness-ui-components`, with its three references. Before any file.
3. `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-code-smells`, `decaf-angular-testing`.
4. `frontend-design`, `accessibility-audit`, `typescript`, `vitest`, `security-check` (the key).

## Files

Yours: `plugins/providers/**`; `tests/integration/server/onboarding.test.ts` only for C45 (S3 does not touch it); `PARITY.md` and the root `AGENTS.md` when no one else has them changed.

- `plugins/providers/src/ui/panels.ts` (new, `providers.onboarding`, order 10, `props.required: true`), `plugin.ts`, `public-api.ts`, `i18n/{en,pt}.json`
- `plugins/providers/src/ui/components/onboarding/` (the step), `plugins/providers/src/ui/services/onboarding.service.ts` (`DcfHarnessProvidersOnboardingService`, all the rules)
- `plugins/providers/src/shared/contracts.ts` and `src/backend/services/connection-test.ts` (`status` and `timedOut` in the list of models)
- the function that makes the provider id of a CLI goes from `src/cli/backend/provider-id.ts` to `src/cli/shared`, so that the screen uses the same

Never: `plugins/core/**`, `plugins/workspaces/**`, `src/frontend/**`, `src/backend/**`. When the contract of S1 does not serve, flag it with the exact change.

## What the code has today

- `PROVIDERS_TRANSPORT` and `CLI_TRANSPORT` have every call needed. `DcfHarnessProvidersService` is not for this step: it creates the provider by itself as soon as the address is valid, before any test.
- `POST /providers/models` takes address, type and key and keeps nothing; some providers answer it with any key. `POST /providers/:id/test-model` sends one short message and works on a provider that is off. So Next is: `POST /providers` with `enabled: false` (or `PUT` when this window, or the person before, already made it), `test-model`, `PUT { enabled: true }`, `PUT /providers/default`. A provider that existed and is on is not turned off for this.
- The server makes the id from the name and answers 409 for one that exists; it makes the first model that is on the default of the provider. Send the chosen one first and on, the others `enabled: false`.
- The key goes with `apiKeyOrigin`, the address it was typed for. `providerAddress` (`src/shared/address.ts`) is the rule of the address. The form needs a key: without one the test of the model always refuses.
- `GET /cli` gives `installed`, `signedIn`, `stale`, `reason`, `signInCommand`. `POST /cli/:id/models` answers 409 while the CLI is off: choosing it is `PUT /cli/:id { on: true }`, which also reads the models the first time and hides a failure (the list comes empty). With `reason: "renewal"` nothing may start the program: no attempt to read models.
- The list of programs comes from the server. Draw one card for each one it gives; today it is one.
- The person leaves with a key after Claude Code was turned on here: `PUT /cli/:id { on: false }`, last, and a failure of it does not hold the page. The same in the hook `closed()`, which the window calls when it is left before that, by "Back to Settings".
- A model of a CLI is on when it is fetched for the first time, but one the person turned off stays off: offer in the list only the ones that are on, or `PUT /providers/default` refuses.
- With no default, start from a stored provider that is off, if there is one: it is what a refused model left before a reload.
- The answer of a test that comes after a change is dropped by its number, not by a flag.

## Steps, one commit at least for each

1. `status` and `timedOut`: C40.
2. The service with a transport of test, no screen: C29, C33, C34, C36, C38, C41 to C43, C45 (second proof), C46.
3. The step and its panel, texts, focus: C28, C30 to C32, C35, C37, C39, C44.
4. On the real server: C45.

The key: in the memory of the service only, never in a signal that a log or a tool of the browser prints, never in the address, dropped after the save and when the window closes. `security-check` over the diff before the last commit; its result goes to the report.

## The real pictures

- Open the drawing first, every state of this slice, in both palettes and at the three widths. `design/onboarding.html` shows each at its real size.
- Demo server of your own: a free port that you ask the system for, never 3080, 3480, 4210, 4220, 6007 or 17480 to 17489; `HARNESS__HOME` and `PERSISTENCE__ROOT` in a folder of `mktemp -d`, empty at the start; `HARNESS__PORT` with the port; `HARNESS__LLM__*` absent from its environment. Build the page to a folder of its own, ignored by git (`cd src/frontend && npx ng build --configuration production --output-path ../../build/onboarding`), and give page and API from one address with `src/backend/server/local/LocalPage.ts`, or with a small server of files in your temporary folder that sets `HARNESS_API_BASE_URL` in the page. Do not run `npm start` nor `patch-env`: they stop servers of others and write a shared file.
- A provider for the tests is a local server of yours that lists 214 models, waits, or answers 401. Claude Code is the program of test of `tests/integration/server/cli-provider.*`, by the `PATH` of your server. Never a real key, provider or account.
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

- `Build` of `checks.md`, and the runs `server`, `provider` and, for C45, `path`.
- `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/plugin-list.test.ts tests/unit/structure/import-boundaries.test.ts tests/unit/structure/tags-held.test.ts`
- `npx vitest run plugins/providers/tests` and `npm run test:frontend -- '../../../plugins/providers/src/**/*.spec.ts'`

## End

Commit everything, then write `workdocs/ai/reports/REPORT-onboarding-s2.md` (ignored by git): base and commits; each file and why; the output line of each check, of `Build` and of the area; the table of the comparison with the drawing; the components reused and from where, and the new ones; the lines other files need, among them the doors of the plan for `workdocs/ai/specs/STATE.md` with the next free number; the flagged decisions. A gate you could not run is said, never taken as passed. Its last line, and the last of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
