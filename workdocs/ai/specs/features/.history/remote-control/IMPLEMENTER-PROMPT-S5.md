# Implementer, remote control S5: good to use every day from the phone

You run alone and nobody answers a question. In a doubt take the more careful way, go on, and write `DECISION FLAGGED FOR REVIEW: <decided> vs <alternative> - <why>`.

## Gate

This page has two parts, sent apart. The message says which; do only that one.
- **Part A**: S1 is approved **with the access choice**: the newest review of remote control S1 in `workdocs/ai/reports/` (`REVIEW-remote-control-1*.md`) covers `RemoteSettings.access` and ends in `APPROVED`, and `git status --short` shows no change left in `plugins/remote`, `src/backend/server/remote`, `src/shared/remote`, `src/backend/core/context`, `harness-plugin-sdk/src/shared/remote-visitor.ts` (changes of the slice that runs beside you, in the files it owns, do not count).
- **Part B**: `workdocs/ai/reports/REVIEW-remote-control-S3.md` ends in `APPROVED`, and S4 is not running.
The orchestrator may open the gate in the message that sends you; then start, and copy its words into the report. Otherwise change nothing and answer `STATUS: BLOCKED - <what is missing>`.

## The decision that wins over the plan

Decision of the owner, 2026-12-26: **a device he admitted has the access of the computer.** `RemoteSettings.access` is `full` (default) or `limited`. Where `plan.md`, `checks.md` or an older report say that a device is refused something, that is true only for `limited`. In practice:

- You add **no** check of "is this a device" to a route, service or screen. `RemoteAccessService` (`src/backend/core/context/remote-access.ts`) owns the choice; the closed list `src/shared/remote/device-routes.ts` refuses with 403 whatever a `limited` device may not call, new routes included, with no line of yours. You add nothing to that list.
- A `full` device gets on your new routes the answer the computer gets, with the same PIN and credential questions.
- The protection is the **entry**: who gets in, how, how many tries, for how long, and how fast he is put out. Never loosen it, not even for a test.

## Read first

Repository root, branch `refactoring`, in place: no worktree, no other branch.
1. Root `AGENTS.md`; `workdocs/ai/project/instructions.md` ("Live connection", "Architecture before tests", "One settings model per plugin").
2. In this folder: `plan.md` (Shape, Surface, Landing, and the criteria named below), `checks.md` (the checks named below), `REPORT.md`.
3. The code as it is now: `plugins/remote`, `src/backend/server/remote`, `src/shared/remote`, `harness-plugin-sdk/src/shared/remote-visitor.ts`. This prompt names symbols, not lines: S1 kept moving after it was written. When the code differs, trust the code and say it.

Skills, in this order: `harness-plugin` with `references/decorators.md` and `references/updates.md`; for part B also `harness-ui-components` with `references/menus-and-dialogs.md`, `decaf-angular`, `decaf-angular-component`, `decaf-angular-styling`, `decaf-angular-testing`; then global `typescript`, `vitest`, `spec-lean` (`references/build.md`) and `security-check` before each commit. The repository ones are in `workdocs/ai/skills/<name>/SKILL.md` and win over the global ones.

License: the code of the reference application is GPL-2.0 and cannot be joined with this repository. Do not open it, copy it, quote it or name it. The plan says what must be done.

## Steps (playbook feature)

1. Build in small slices that each end in a check; verify each before the next; commit per slice. The test comes before the code: see it fail for the reason you expect, and copy that line into the report.
2. Surgical edits; a shared primitive changed for this feature is carried to all its consumers, each verified.
3. Run every proof of this slice and the `Build` line of `checks.md`. The live scenario is the real server and the real entry; the phone and the browser are the owner's.
4. Write the report.

## What the decision of the owner changes here

- Criterion 40 (commit, branch, worktree from a device) needs **no code**: for a `full` device the server already shows the local peer to the local-only rules, `requireLocal` of the git plugin included. `limited` keeps its closed list, where these routes are not. Do not touch `plugins/git` nor `src/shared/remote/device-routes.ts`. Part A only proves it.
- Criterion 42 said "at a device there is no line". That holds for `limited` only. A `full` device sees and uses it.

# Part A - size of the answers, and the proof of the commit

Criteria 40 and 41, check C41.

## A1 - the answers are compressed

New `src/backend/server/remote/compression.ts`, one function called by `RemoteEntry` where it hands over a response. Only `node:zlib`: nothing is installed. Tests first, in a new `tests/unit/server/remote/compression.test.ts`, with the helpers `openEntry` and `call` of `entry.test.ts` moved to a file both import.

- Compress when all hold: the request accepts `gzip` (read the `q` values: `gzip;q=0` is a no); the method is not `HEAD`; the status has a body and is not `204`, `206` or `304`; the type is `text/*` except `text/event-stream`, or JSON (`+json` too), JavaScript or SVG; there is no `Content-Encoding`, no `Content-Range`, no `no-transform`; the **whole** body came in one `end(body)` with no `write` before; it has 1 KiB or more.
- A body sent in pieces passes as it is. That is what keeps every stream whole: never decide by address. (Ceiling: a large file sent by a stream is not made smaller. Say it in a comment and flag it. When a route that the page uses often sends text in pieces, name it in the report.)
- Use the asynchronous `gzip`. When it is done: `Content-Encoding: gzip`, the new `Content-Length`, `Vary` gains `Accept-Encoding` without losing what it had, a strong `ETag` becomes weak. Closed before the end: write nothing. Failure: send the original.
- A type that qualifies but was not compressed also gets `Vary`.
- Routes under `/sign-in` are left alone.
- The files of the page are the same for everybody: keep their compressed form in memory by `ETag`, for as long as the entry is open. `index.html` is changed for each answer: do not keep it.
- `guardSse` also replaces `writeHead`, `write` and `end`. Keep one order, written in a comment, and prove that the comment of a silent stream (C26) still arrives, at once and not compressed.

Cases, each seen failing: JSON of 1023 and of 1024 bytes; page script; an event stream whose first event arrives before the stream ends; `206`; `304`; `HEAD` with the right headers and no body; an image; no `Accept-Encoding`; `gzip;q=0`; a client that leaves in the middle.
Commit: `DECAF-895 feat(remote): send a device smaller answers`

## A2 - a device commits

Test only, in `tests/integration/server/remote-access.test.ts` (its `bootAll` and `addDevice`), with a repository made in the temporary folder of the test and its own `user.name` and `user.email`:

| Who | `POST /workspaces/:id/git/commit` |
| --- | --- |
| device, `full` | 200, and `git log` shows the commit |
| device, `limited` | 403, no commit |
| entry, no device | 401 |
| another computer by the main port, no device | 403 as today: show the existing test that proves it, or add one |

Also one branch and one worktree with `full`. It should pass at once: see it fail first with the device of the first row missing. When `full` does **not** pass, the fault is in the owner of the access: write a `BUG-*.md` through the skill `handoff`, report it, and do not add an exception in the git plugin.
Commit: `DECAF-895 test(remote): prove that a device commits`

While S2 runs, `PARITY.md` and everything in `plugins/remote` are its files: the lines they need go in your report.
Regression of part A: `tests/unit/server/remote`, `remote.test.ts`, `remote-access.test.ts`, `updates.test.ts`. Report: `REPORT-remote-control-S5A.md`.

# Part B - the line of the session info

Criteria 42 and 43, check C42.

- Analog to copy: `GitInfoBranchPanel` in `plugins/git/src/ui/panels.ts` and `plugins/git/src/ui/components/branch-line/`. New `plugins/remote/src/ui/panels.ts` with a `@panel` in the slot `workspace.info.environment`, **with no `settingsKey`**: with it, a plugin that is off would leave a line, and the criterion wants none. `RemotePlugin.panels` lists it. New component `components/line/`.
- Row: `harnessInfoRowTheme`; the name, the state in words, and the library switch (`ngx-decaf-checkbox` with `switcher`, as in the panel). Address, "missing" and "failed" lead to Settings > Remote control by a link.
- It reads `RemoteTransport.state()` and follows `observe("Remote", "all", ...)` of `HARNESS_UPDATES`, from the injector of the plugin. Nothing is drawn until the first answer. A `403` (a `limited` device) draws nothing.
- On: the helper `ui/helpers/start.ts` of S3, which asks the notice for a public address. Do not write the question again.
- **The box closes when the focus leaves it**, and a dialog takes the focus: the line is destroyed while the question is open. So the start and its question live in a service of the plugin (listed in `providers`), not in the component; opening the box again shows the state.
- The confirmation PIN is on (401): the line says so and leads to the settings, which already have the dialog. No second PIN dialog.
- Off, on a device (`state.device`): ask first, saying that this device loses its connection at once and that only the computer can turn it on again. On the computer: no question.
- No file outside `plugins/remote` names the plugin; `npm run plugin-list` changes nothing by hand.

Spec first, `components/line/line.component.spec.ts`: each state; on by Tailscale with no question; on by Cloudflare with the question, a no, and a yes after the component was destroyed; 401; 403; a device that turns it off; a change that arrives by itself. And one case with the plugin off: no line in the box (`info-entries.component.spec.ts` shows how).
Proof: `npm run test:frontend -- '../../../plugins/remote/src/ui/components/line/line.component.spec.ts'`, the specs of the panel, the structure tests, frontend typecheck, lint. Looked at on the screen: say it was not; the owner does it (wide, 390 px, light, dark).
Commit: `DECAF-895 feat(remote): turn remote control on from the session info`
Report: `REPORT-remote-control-S5B.md`.

## Beside whom you may run

| Slice | Starts after | May run at the same time as | Owns |
| --- | --- | --- | --- |
| S2 QR code and PIN | S1 with the access choice approved | S5A | `plugins/remote/**`, `package.json`, `package-lock.json`, `tests/unit/plugins/remote/**`, `tests/integration/server/remote.test.ts` |
| S5A size of the answers, commit proof | S1 with the access choice approved | S2 | `src/backend/server/remote/**`, `tests/unit/server/remote/**`, `tests/integration/server/remote-access.test.ts` |
| S3 own domain | S2 and S5A approved | nobody of this plan | all of the above |
| S5B line of the session info | S3 approved | nobody of this plan (never S4) | `plugins/remote/src/ui/**` |
| S4 temporary address | S3 approved, step 5 of `connections` approved | nobody of this plan (never S5B, never step 6 of `connections`) | all of the above, and the connection files its page names |

A row owns files, not test runs or builds: those are one at a time for everybody. `PARITY.md` and `plugins/remote/AGENTS.md` belong to S2 while S2 and S5A run together.

## Rules

- The owner refuses excess: no option, class, file or setting that this page does not name. He also refuses a caller that goes around the owner of a decision.
- Failures are `BaseError` subclasses (`RemoteError` and its children); never a raw `Error`, never `console.*`. Services are `@service`, take trailing contextual arguments, use `logCtx`, and are exported from `plugins/remote/src/backend/index.ts` (imported only as a type, a service is never registered). Every registration goes through `ctx.effect(...)`. State only through the decaf persistence; secrets only in the vault.
- Texts in `en` and `pt`. Component rules: `harness-ui-components`; library components first, tokens with their `dark:` pair, no `style`, names without `harness` or `remote` in the folder.
- Update the documentation comments of what you touch and give each new public symbol its own. Update `plugins/remote/AGENTS.md`, the README of each component and `PARITY.md` when what they say changes.
- Others work in the same tree. Commit only your own paths, `git commit -- <paths>`. When `.git/index.lock` exists, wait for it, never delete it. Never `git stash`, `reset`, `restore`, `checkout` of a file, `rebase` or `amend`. Read a shared document again just before you edit it. A file that has a change of somebody else is not edited: write the exact lines it needs in the report, for the orchestrator.
- One build and one test run of this repository at a time, by anybody: look for another first (`ps`), and wait.
- Before a `Run` that boots the server build what you changed: `npm --prefix harness-plugin-sdk run build`, `npm run build`, `npm --prefix plugins/remote run build`. Without `build/client/browser/index.html` the integration files skip: run `npm run build:client` first and never report a skipped test as passed.
- After each commit that touches the plugin: `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts tests/unit/structure/remote-policy.test.ts`. Never loosen a structure rule nor add to its table of pending work.
- Tests use the fake programs of `tests/unit/plugins/remote/`: no real `tailscale`, no real `cloudflared`, no network, no download. Free ports only.
- Commits: exactly `DECAF-895 kind(scope): summary`, with no line that names an AI. Before each one run `graphify update .` in the foreground.
- Forbidden: browser, push, `npm install` or `npm ci` in any form, `rm -rf` (use `git rm`), opening `.env*`, `.npmtoken` or `.token`, stopping the ports 3080, 3480, 4210, 4270 or 6007.
- The repository is public: no private name, token, path outside it, name of a reference application, or recipe of a security fault in a committed file or message. Say what now holds.
- Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.

## End

Commit everything first. Then write `workdocs/ai/reports/REPORT-remote-control-S5A.md`, or `-S5B.md` for part B (ignored by git): base commit and commits; each file and why; for each check the failing line seen first and the passing line; the result of `Build` and of the regression runs; what differs from the plan; what the owner must try; documented symbols; flagged decisions; tokens or `not available`. A gate you could not run is said, never taken as passed. Its last line, and the last line of your answer, is `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.

## Files to change

It guides, it does not restrict: one outside it is changed when needed, and flagged.

Part A
- src/backend/server/remote/compression.ts
- src/backend/server/remote/RemoteEntry.ts
- src/backend/server/AGENTS.md
- tests/unit/server/remote/compression.test.ts
- tests/unit/server/remote/entry.test.ts
- tests/unit/server/remote/entry-support.ts
- tests/integration/server/remote-access.test.ts

Part B
- plugins/remote/src/ui/panels.ts
- plugins/remote/src/ui/plugin.ts
- plugins/remote/src/ui/public-api.ts
- plugins/remote/src/ui/components/line/
- plugins/remote/src/ui/services/
- plugins/remote/src/ui/i18n/en.json
- plugins/remote/src/ui/i18n/pt.json
- plugins/remote/README.md
- plugins/remote/AGENTS.md
- PARITY.md
