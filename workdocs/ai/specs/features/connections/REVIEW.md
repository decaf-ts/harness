# Review: every live connection of the browser goes through the one entry

## Step 0

Commits judged: `d0954209`, `8eb1c11f`, `4f25adf8`, `24500163`. Tests in the tree, with the uncommitted work of another session present; breaks in a copy of `24500163`.

**Verdict: REJECTED**, for the text of the skills only. The code, the guard and the tests are right and need no change.

### Finding that refuses

**F1. With only the skill, whoever makes a plugin cannot decide alone for a heavy flow.** `workdocs/ai/skills/harness-plugin/references/updates.md:9-18`; the last two parts also in
`plugins/creator/skills/creator/harness-ui-contrib/SKILL.md:34-48`. The proof is the text itself; the rule is the one of `REVIEWER-PROMPT.md`: "a doubt is a finding", and the log of a build is one of its three cases.

- **Two rules for `type`.** Line 10 always gives `WEBSOCKET` to a heavy flow. Line 17 says to give it only when the flow cannot work with the other one. Today an update carries no data, so every flow works by SSE, and by line 17 nobody would give it.
- **The log of a build fits two rows.** "The progress of a job" (line 9) shares; "output of a program" (line 10) has its own WebSocket. Line 14, "the output after the last position it has", leans to the second, but no line says it.
- **The harm of line 10 is not one of today.** "Above 1 MiB not read the connection is cut" needs updates with data, which come in step 2. An update of today is under 100 bytes for a short id. So the harm does not help to choose.
- Fix, a few lines of text: one rule for `type`; progress is a state (a number, a phase) and a log is output; which harm exists today and which one comes with step 2.

DECISION FLAGGED FOR REVIEW: REJECTED for the text of a skill, by the refusal rule of `REVIEWER-PROMPT.md`, vs APPROVED with the reviewer correcting the text - the task forbids me to edit those files, and the skill is part of what step 0 delivers (AC 6).

### The two flagged decisions

- **The guard counts classes by AST, on both sides: right.** It caught a nameless class and a class with no `name`, which the list of names alone does not see. No list or rule got looser.
- **An update only says "changed": right to write it**, and better than teaching what does not exist. Whoever makes a plugin decides alone for a badge (no constructor). For a log, not yet (F1). For a video, the page gives a clear way out: the last image by its route, or, if each frame must be pushed, stop and ask the owner. Step 2 must rewrite this paragraph in both skills.

### Questions of the prompt

| Question | Answer |
| --- | --- |
| A screen or plugin that opens a connection, or knows an address or type | none new; the choice is only in `connection.service.ts:49-79` |
| An old path beside the new one | no: `connection?: ConnectionType` left `plugin.ts` in the same commit |
| Class, option or file the plan does not name | none. `connectionKey` is the key of the plan's item 3 |
| A structure rule that got looser | none; two were added |
| Private name, outside path, secret, line naming an AI in the commits | none |
| No constructor shares, by the stored type; `own` without `type` follows the setting | yes, C01, C02; `plugin.ts:74`, `connection.service.ts:56` |
| `own` made only when it observes, closed with its last item | yes, C01, C18, C32. The adapter object stays in the map, with no connection |
| The breaks | each one failed. The messages say what to do: `evidence/review-head-breaks.txt` |
| The documents say the same | yes for the skill, `transport.md`, the dummy, the creator skill and `plugin-development.md`; two parts of F1 are in both skills, and the two rules for `type` only in `updates.md` |

### Notes, which refuse nothing

1. `new ConnectionAdapter(...)` written in a plugin passes the structure test (tried in the copy). AC 5 does not list it, and the class is not exported by the core plugin. One pattern in the test would close it, before step 5.
2. These still offer `enableSse()` with no "not for new code": `README.md:970` and `:2219`, `workdocs/5-HowToUse.md:862` and `:2123`, `workdocs/architecture.md:731`, `src/backend/server/AGENTS.md:197`.
3. The WebSocket and the version of Node, older than this step and already decision 1 of `REPORT.md`. `package.json:159` allows `>=22.0.0`. On 22.17.0 the server leaves the door off (`LiveDoor.ts:78`), there is no fallback, and a page by WebSocket is told nothing: `websocket > C32` fails there.
   But "it needs 24.9" in `plan.md` and `REPORT.md` is not exact: 22.22.0 has the callback and C32 passes on 22.23.2, so the minimum may stay in Node 22. `evidence/review-head-node-versions.txt`. One line about it in the skill would help, in the same edit as F1.
4. `REPORT.md` has `not available` for the tokens, which the rules accept.

### Gates

| Gate | Result |
| --- | --- |
| `tsc`, server | exit 0 |
| `tsc`, application | exit 0 |
| `eslint`, line of `checks.md` | exit 0 |
| C1, C2, C5, C6: `Run zero` | in the tree 34 files, 424 passed; in the clean copy 416 passed and 8 failed, all `not a git repository` |
| C3: `plugin.spec.ts` | 7 passed |
| C4: `Run entry` | 28 passed, 1 skipped (the same as in `REPORT.md`) |
| C7 | exit 0 |
| Regression test | `updates.test.ts` present, C32 passes by both types |
| Scripts of `code-reviewer` | 95/100, approve, no critical issue |

The gates ran in the working tree, where the files of the step equal `24500163`. Not run: builds, full lint, full suite, browser.

Tokens of the reviewer: not available.

REJECTED

STATUS: DONE

### Re-review of step 0

Only `54e61230` and `d3c6c47c`. **Verdict: APPROVED.**

- **F1 is closed.** Read again as a newcomer, `updates.md:7-21` alone: a badge is a state, no constructor, read the count by its route; the log of a build is in one row only, own WebSocket, read the output after the last position; a video is in the same row, read the last image, and ask the owner if each frame must be pushed. One rule for `type`, and the harm of today is apart from the one that comes with data in an update. The creator skill gives the same three answers.
- **The guard refuses what it should.** In a copy: the adapter imported under another name, and a dynamic `import()` of its file, each fail (1 failed, 16 passed); a comment that names it and a class `GitConnectionAdapterView` pass (17 passed).
- **`type` only together with `own`: contradicts neither the constructor nor the owner's rule.** The constructor still takes each one alone, and C02 proves it; "both optional" says what is accepted, and the skill says what to use. It is narrower than the rule, though: `updates.md` no longer says that `type` alone or `own` alone work. The flagged decision goes to the owner as it is.
- **The documents agree**: `instructions.md`, `SKILL.md`, `transport.md`, the dummy, the creator skill and the six places of `enableSse`.
- **Note, refuses nothing.** "Node 22.22 or later" (`updates.md:17`, creator skill line 48) is not exact: 23.11.0 has no `shouldUpgradeCallback` (22.22.0, 24.18.1 and 26.11.1 have it), and by `plan.md` the 24 line has it only from 24.9, which was not tried here. Better: "22.22 or later of the 22 line, or 24.9 or later".
- Gate: `tests/unit/structure` in the tree, 33 files, 421 passed. Nothing else was run.

APPROVED

STATUS: DONE

## Step 1

Commits judged: `d4ad391e`, `03133faa`, `4819db4c`. Probes in a clean copy of `03133faa` (`4819db4c` only adds text), against the real server. No browser was used.

**Verdict: REJECTED**, for two small things: one condition in the rule of the hidden page, and one unit test of Git that the step left red.

### Findings that refuse

**F1. An item asked for while the page is hidden for a moment is never followed.** `plugins/core/src/ui/connection/connection.service.ts:86`, with `:100-104`. AC 11, and the question "does an item get lost?" of `REVIEWER-PROMPT.md`.

- What happens: a new adapter rests at once when the page is hidden (`:86`), also in the 250 ms in which the others still wait. If the page is seen before the wait ends, `visibility(false)` only clears the timer and returns, so nobody calls `rest(false)`.
  The tab stays with no connection: no change of files or of branch arrives, until it is hidden for more than 250 ms and seen again. Nothing shows it. All plugins that share the connection are in the same adapter.
- When: the first item of the page (or of a plugin with its own connection) is asked during a fast change of tab, for example while the Workspace page loads.
- Proof: `evidence/review-head-1-probe.txt`, P2. Page hidden, item asked, page seen after 100 ms. Expected `open 1, polls 1, told true`; printed `{"open":0,"polls":0,"times":false,"told":false}`. The stream of before had no such rule.
- Fix, tried in the copy: `if (this.document.hidden && this.hiddenTimer === undefined) adapter.rest(true);`. With it P2 passes, and P1 and P3 still pass. It needs a case in `connection.test.ts`: no case there makes an adapter with the page hidden.

**F2. A unit test of the Git plugin that was green in the baseline is red because of the step, and the report does not say so.** `plugins/git/src/backend/bundle.ts:136`, seen by `tests/unit/plugins/git/settings.test.ts:49`.

- What happens: the bundle now asks for `harness-update-sources` always, where the old registration was skipped when the host had no live channel. The test registers the bundle with a small context, with no such service: `No Service found for harness-update-sources`.
- Proof: `npx vitest run tests/unit/plugins/git/settings.test.ts` gives 1 failed, 1 passed in the working tree and in the copy, and 2 passed with the plugin of `d4ad391e`. `tests/unit/plugins/git` is in the baseline gates of `REPORT.md` (500 passed); the report of the step lists no run of it.
- The server is not affected: the service is always there, in every profile. Fix: the test imports the service, or the registration goes behind the same condition as the controller, as the files plugin does. Then run the whole baseline line again.

### Questions of the prompt

| Question | Answer |
| --- | --- |
| A screen or plugin that opens a connection, or knows an address or type | no: `branch.component.ts` only calls `HARNESS_UPDATES.observe` |
| An old path beside the new one | no. `git/events` answers `404`; nothing is left of `shared-events.ts`, `subscribeChanges` or `GitChangesStream` in the code |
| Class, option or file the plan does not name; something of a later step | none. `bootGitServer` has a new `profile`, only for tests, because `/updates` exists only in the profile `web` |
| A structure rule that got looser | none; three lists got shorter, and the word that left the pattern has no code any more |
| Private name, outside path, secret, line naming an AI | none |
| Hidden by SSE: 0 connections and 0 watches | yes (P1, P3, C33) |
| Seen again: one message for each item | one from the entry, and for Git a second one at the first run of the poll (note 1) |
| Hide and show quickly, 12 times, from 10 to 400 ms | nothing lost and no connection behind (P1), except F1 |
| An item observed and another left while hidden | the list is right when seen (P3) |
| WebSocket with the page hidden | nothing changes (C33) |
| Change of workspace | the same connection, one poll, for the new one only (P4, both types) |
| One poll for two pages, none after both left | yes (C17) |
| The case of the plugin turned off in `live-phase2.test.ts` | keeps what it proves: `404`, and opened again on the same socket, now with the files extras |
| The Git plugin off and on, seen by the page | the item is asked again and told, both types (P6) |
| A folder that is not a repository | accepted, and polled. A `git init` made outside may take up to about 90 s to show (by reading `workspace-gate.ts:35`, where the list of repositories is kept 60 s, plus the poll; no run waited that long), and that code did not change |
| Return of the focus | not touched: reads again, at most once each 5 s |

### Notes, which refuse nothing

1. After each return the first run of the Git poll, 30 s later, tells once more even with nothing changed (P8: 2 messages). It is one extra read, it is written in `watchEvents`, and it was so before.
2. With a token configured, one `POST /updates/subscribe` without the token is refused with `401`, and written as an error, when a page with two items or more is hidden (P9). `rest` takes the items out one by one and decaf sends the list after the adapter left. The return works. Look at it before step 3, when most pages have more items.
3. Outside the step, in the entry: a plugin turned off and on so fast that a page never sees it off (another tab, or the agent updating it) leaves the item dead (P7). By SSE it comes back when the page is hidden and seen; by WebSocket only when the page is loaded again. The Git stream of before did the same, and by the code Files does too. It deserves a `BUG-*.md`; I may not write one here.
4. `branch.component.spec.ts:194` has two statements on one line.
5. The five flagged decisions are right. The one about resting an adapter made while hidden is right too, but not during the wait: that is F1.

### Gates

Files of the step are the same in the working tree, at the head and in the copy.

| Gate | Result |
| --- | --- |
| `tsc` server, `tsc` application, `eslint` line | exit 0, working tree |
| `Run entry` (C13, C14, C15) | 30 passed, 1 skipped, working tree. The boot failure that the report names is gone |
| `Run git` (C8 to C11, C16) | `git-branches` and `live-phase2`: 29 passed, in the copy with the plugin built there. The worker of `live-door` died in that run, cause not found; alone, in the working tree, 22 passed |
| C12 | 13 passed, in the copy. In the working tree it does not compile, because of specs of `plugins/side-panel` of another session |
| `Run zero` (C13, C16) | working tree: 389 passed, 3 failed (`own-texts`, `slots-entry`), on files other sessions are changing. Copy: 422 passed, 4 failed (`chat-move`, `chat-plugin-structure`), which need the history and the full front end folder and pass in the working tree. No failure is of the step |
| Baseline: unit tests of Git, `updates` and `update-source-service` | copy: 79 passed, **1 failed** (F2) |
| Baseline: front end, all of `plugins/git/src/ui` and `plugins/core/src/ui/plugin` | 13 files, 83 passed, in the copy |
| C7 | exit 0 |
| Regression test | C33 and C17 present and passing |
| Scripts of `code-reviewer` | 100/100 for each commit, no critical issue |

Not run: full lint, full suite, browser. The builds on disk of the working tree were not touched. Evidence: `evidence/review-head-1-probe.txt`, `evidence/review-head-1-gates.txt`.

### What the owner must try

Restart the server first; network tab open, filter `updates`.

1. `git switch -c test` in a terminal outside: the chip changes in up to 30 s, with no `git/events` in the list.
2. Another browser tab for some seconds, then back: the `updates` line ends and a new one opens; branch and files are right.
3. The same workspace in two tabs, and a change of workspace: each chip is right.
4. Settings > General, connection by WebSocket, load again, and repeat 1 and 2: the connection stays open while hidden.
5. With the terminal plugin off, eight Workspace tabs and Settings in a ninth: everything loads.

What no test here proves: that the browser says "hidden" in each case (window covered, minimised, computer that slept), and the limit of six connections, which exists only in a real browser.

Tokens of the reviewer: not available.

REJECTED

STATUS: DONE

### Re-review, step 1

Only `a85b4316` and `d3b7ee67`, in a clean copy of `d3b7ee67` with the Git plugin built there. **Verdict: APPROVED.**

- **F1 is closed at the cause.** `connection.service.ts:87`: a new adapter rests at creation only when no wait is running. The new case of `connection.test.ts` fails without the fix (`expected [ true ] to deeply equal []`). By the real server, P2 now gives 1 connection, 1 poll and the change told; hiding and showing many times (P1), and changing workspace while hidden (P3), still lose nothing.
- **F2 is closed.** The source is registered behind the same condition as the controller, as in the files plugin. `settings.test.ts` fails without the fix (`No Service found for harness-update-sources`) and passes with it.
- **The 401 when a page is hidden is gone.** With two items, hiding sent `subscribe 401` and `unsubscribe 201`; now only `unsubscribe 201`, and both items are told after the return. The new case of `updates.test.ts` passes. Its failure without the fix was seen by my probe P9, not by that test, which does not run in the copy.
- **The bug is filed**: `BUG-26-12-2026-10`, with the cause and how to see it.
- **Note, refuses nothing.** The same `401` still appears in the log of the server tests, outside `rest`; by reading, when several items leave one by one. It was so before the step.

| Gate | Result |
| --- | --- |
| Baseline unit line of Git, `connection`, `updates` and `persistent-connections` | 13 files, 103 passed, copy |
| `Run entry` and `live-door` | 53 passed, 1 skipped, working tree. In the copy their worker dies, also without the fixes; cause not found |
| `git-branches` and `live-phase2` | 29 passed, copy |
| `tsc` server, `tsc` application, `eslint` of the core and Git plugins and the tests touched | exit 0, working tree |

Not run again, as the difference does not touch them: front end specs, the rest of `tests/unit/structure`. What the owner must try is the same as above.

APPROVED

STATUS: DONE

## Step 2

Commits judged: `e9259154`, `49cc2724`, `d028e3ec`, `6b1563f4`, `1e84a649`, in a clean copy of `1e84a649` (git archive, own `node_modules` copied, root/SDK/plugins built there; Git metadata fetched read-only for the git-dependent structure tests). Other sessions' later commits (`65ad27fa` and after) and their edits to `notices.service.ts`/`notices.service.spec.ts` (`cb524351`) are not of this step. No browser was used.

**Verdict: APPROVED.** No refusing finding. Full report: `workdocs/ai/reports/REVIEW-connections-2.md`; evidence: `evidence/review-head-2-*`.

### Questions of the prompt

| Question | Answer |
| --- | --- |
| Values `{}`, `"123"`, `null`, nothing, by both types; one place takes it out | Yes (`evidence/review-head-2-probe.txt`): both types deliver same value and type, `undefined` for `changed()`; wire `[name,"update",id,{"data":…}]` / `[name,"update",id]`; `updatePiece` (`src/shared/updates.ts:159`) used at `ConnectionAdapter.ts:128` and `WebSocketUpdates.ts:125` |
| Entry taken only in `start()`, no injector circle | Yes (`notices.service.ts:169-178` via `Injector`); C24 passed |
| Slow page that reads left alone; silent page dropped and promise ends | Yes: C37 WebSocket passed |
| README still promises `/notices/stream` | No (`README.md:456`, `5-HowToUse.md:367`); old paths only in removal statement, 404 test, structure pattern |
| Deleted/emptied cases: every true claim still proved | Yes; hide/show and reconnect moved to the entry (C33/C19/C05, `session-list-live` "is right after coming back to the tab"); old poll and old notices stream deleted by plan and replaced by C38/C39 |
| `changed()` twice or another tab joined | Idempotent in notices (`resync` shares a read) and install clients (version counter, piece wins) |
| Later step touched or old reader left | None |

### Notes, which refuse nothing

1. `plugins/gen-ui/src/ui/transport/engines.client.ts:51-87`: rewritten `events()` has no spec of its own (files' twin has three in `extras.client.spec.ts`); C22/C39 proves the entry and routes with its own helper.
2. `tests/parity/ui/capture.e2e.ts:776-784`: `GET /updates` mocked, `POST /updates/subscribe` unmocked; parity UI capture not run (no browser).
3. Stale "stream" wording in untouched files: `extras.component.ts:6,111,239,253`, `engines.component.ts:7,234`, `app.config.ts:116-117`. Not edited: this review may write only this section, the report and the evidence.
4. A notice arriving while a `plugins` burst is delivered is not lost, by code and probe, not by a delivered test.
5. `code-reviewer` scripts: 70/100 BLOCK by one "critical" `hardcoded_secrets` that is the invented loopback test token `install-updates.test.ts:21`; 0 structural issues on changed source files; no real secret, private name, outside path or AI line in the five commits.

### Gates

| Gate | Result |
| --- | --- |
| `tsc` server, `tsc` application, `eslint` line of `checks.md` | exit 0, exit 0, exit 0 (44 warnings) |
| `Run entry` (C17–C20) | 1 file, 38 passed, 2 skipped |
| `Run notices` (C21–C23) | 5 files, 35 passed (`session-list-live` 13/13) |
| C24 `notices.service.spec.ts` | 16 passed |
| `Run git` baseline | 3 files, 49 passed |
| Baseline unit `structure`, `connection`, `core/updates`, `plugins/git` | 45 files, 657 passed with Git metadata in the copy (8 git-dependent structure failures in the plain archive) |
| Baseline frontend `plugin`, `git` UI | 16 files, 87 passed |
| Angular specs touched | 5 files, 90 passed |
| Regression test | `updates.test.ts` present and passing; C34–C37 both types |

What the owner must try: the two rows of step 2 in `plan.md` (restart the server; two windows for notices and plugin toggle; Settings > Files and Settings > GenUI install in two tabs).

Tokens of the reviewer: not available.

APPROVED

STATUS: DONE

## Step 3

Commits judged: `bc3bfe0e`, `3a987144`, `35aa4bae`, `035585a2`, `54c35658`, `bd7126c0`, in a clean copy of `bd7126c0` (git archive, own `node_modules` and `angular-lib` hard-linked inside the copy, SDK/root/core/plugins built there, git metadata read-only afterwards). Other sessions' commits in the range (`2d78201b`, `34ba0bba`, `da598ba8`) and after `bd7126c0` are not of this step. No browser was used.

**Verdict: APPROVED.** No refusing finding. Full report: `workdocs/ai/reports/REVIEW-connections-3.md`; evidence: `evidence/review-head-3-*`.

### Questions of the prompt

| Question | Answer |
| --- | --- |
| `await` between log read and text read; message written in the middle: twice or missing | No `await` (`sessions.controller.ts:438-443`); `attachPartial` (`frames.ts:436-459`) omits when answered/`hasMore`/empty/step after the log. Probe on the real route, 25 turns, 207 responses across the release: `twice=0 missing=0 partialOnly=31` |
| Count after a fall; every turn end cleans it | `resetPartial` clears blocks only (`AgentLoopService.ts:987-991`); `clearPartial` before each `step/end` and in `finally` (`:1598`); agent-loop tests and C42 fall/cancel/failure pass |
| What the page receives, against the history route, provider replay | Only `session/event` and `llm/stream`; `withoutProviderReplay` (`SessionSource.ts:77-80`); probe with a `providerReplay` marker: `replayLeaked=false`, `sameAsHistory=true` |
| Deleted or emptied cases | None deleted; `updates.test.ts` gained two cases and tightened one assertion (`not.toContain(401)` -> `toEqual([])`); notes commit closes step 2 notes 1, 3 and 4 |
| Later step touched, old reader left | None; no screen change; `SessionSource` registered/unregistered in `bootstrap.ts` |
| Structure rule looser; unnamed class/option/file | None; `UpdateOptions` (`src/shared/updates.ts:110`) flagged and accepted |
| Hidden item (C43) | `ConnectionAdapter.ts:99-171`; C43 both cases and the two token subscribe cases pass |

### Notes, which refuse nothing

1. `code-reviewer` scripts: 70/100 BLOCK by one critical `hardcoded_secrets` at `tests/integration/server/session-updates.test.ts:31` — invented loopback test token, not a credential (`engines.client.spec.ts:17` `"secret-token"` the same); no `secret-allowlist.md`; owner may list them. No structural issue on the changed source files; no real secret, private name, outside path or AI line.
2. `src/frontend/src/app/app.config.ts:116-117` still has step 2 note 3's wording; prompt-3 forbids `src/frontend` (flagged by the implementer).
3. `Run entry` in the plain archive failed until `npm run build:plugins` (plugins are booted from the builds on disk); green after.
4. Flagged decisions accepted (shared `UpdateOptions`, snapshot copy from `partialText`, whole-log check in `attachPartial`, one sync from `rest(true)`, pure `attachPartial` cases complementing C42).
5. Provider `llm/stream` frames without `sessionId` are dropped by `SessionSource`; only the loop's numbered pieces reach the page.

### Gates

| Gate | Result |
| --- | --- |
| `tsc` server, `tsc` application, `eslint` line | exit 0, exit 0, exit 0 (44 warnings) |
| builds (`npm run build`, `plugins/core`, `build:plugins`) | exit 0 each |
| `Run session` (C25–C27, C29) | 3 files, 17 passed |
| `Run entry` (C28) | 1 file, 41 passed | 4 skipped |
| Baseline unit (`structure`, `connection`, `core/updates`, `plugins/git`) | 45 files, 659 passed |
| Unit of touched folders (`plugins/core`, `server`, `core`) | 204 files, 1629 passed | 1 expected fail |
| Angular specs touched (notes commit) + baseline frontend | 4 files 27 passed; 17 files 97 passed |
| Regression test | `updates.test.ts` passing; C40–C43 pass |
| Scripts of `code-reviewer` | 70/100 BLOCK by the test fixture only |

What the owner must try: restart the server; step 3 has no screen change (send a message, everything as before); the step's scenario is tried in 3B.

Tokens of the reviewer: not available.

APPROVED

STATUS: DONE

## Step 4

Commits judged: `6dac8473`, `8e7ce59f`, `8119c389`, in a clean copy of `8119c389` (git archive in a temp folder outside the repo; own `node_modules`, `angular-lib`, `plugins/*/node_modules` and `.git` hard-linked inside the copy; SDK, root and plugins built there). Base `d9fee458` in a second clean copy for the stories comparison. No browser was used.

**Verdict: REJECTED.** Three refusing findings (F1, F2, F3). Full report: `workdocs/ai/reports/REVIEW-connections-4.md`; evidence: `evidence/review-head-4-gates.txt`, `evidence/review-head-4-probe.txt`.

### Findings that refuse

**F1. Every workflow canvas Storybook story fails to mount: `HARNESS_PAGE_UPDATES` has no provider.**
- Where: `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.component.ts:175` injects `HARNESS_PAGE_UPDATES`; `src/ui/harness/workflow/harness-workflow-canvas/harness-workflow-canvas.stories.ts:28,169,198,207,220` still uses `harnessStoryProviders(...)`, which supplies only `ActivatedRoute` and `HarnessUiApi` (`src/ui/stories/harness-story-data.ts:2687-2702`). The agentic page stories got the provider (`src/ui/harness/studio/harness-agentic-run-page.stories.ts:74`); the canvas stories did not.
- Proof at head: `npm run test:frontend -- 'src/stories.spec.ts'` → `Tests 15 failed | 462 passed | 3 skipped (480)`; every one of the 15 canvas stories fails with `NG0201: No provider found for InjectionToken HARNESS_PAGE_UPDATES. Source: Standalone[StorybookWrapperComponent]`.
- Proof at base: the same command in a clean copy of `d9fee458` → `Test Files 1 passed (1)` · `Tests 477 passed | 3 skipped (480)`.
- Required: green. Fix: provide a `HARNESS_PAGE_UPDATES` stub in the canvas stories (the `storyUpdates` pattern of `harness-agentic-run-page.stories.ts:67-77`) or in `harnessStoryProviders`.

**F2. Remote devices lose the three moved items, and the device allowlist still names the deleted streams.**
- Where: `src/shared/remote/device-routes.ts:349-357` (`DEVICE_UPDATE_SOURCES`) has no `WorkflowRun`, `AgenticRun` or `Recovery`; `:360-364` (`DEVICE_LIVE_STREAMS`) still lists `agentic.run`, `workflow.run`, `recovery`, all deleted by `6dac8473`/`8e7ce59f` (`src/backend/server/live/streams.ts`, `plugins/session-auto-resume/src/backend/live/RecoveryStream.ts`). Commit `08f0de12` allowed a device those three streams; `deviceMayObserveTopic` (`:431-437`) filters every device topic to `DEVICE_UPDATE_SOURCES`.
- Proof at head (`evidence/review-head-4-probe.txt`): a device visitor gets `Session/Notice/WorkspaceFolder/GitWorkspace/FilesExtra/GenuiEngine/SessionTasks: true`, `WorkflowRun/AgenticRun/Recovery: false`; `DEVICE_LIVE_STREAMS` returns `[agentic.run, workflow.run, recovery]`.
- Failure: a device that follows any of the three items has the topic dropped by `UpdatesController.subscribe` and receives nothing; before this step a device could open all three streams. Move the three names to `DEVICE_UPDATE_SOURCES` and drop the dead stream names.

**F3. A claim was deleted without a replacement: `streamFrom(runId, after)` and the `agentic/state` first frame.**
- Where: the removed `live-phase2.test.ts` case `streams an agentic run transcript and end, each order once` (base `d9fee458` lines 422-456) asserted the `agentic/state` first frame, only `seq > cursor` after `streamFrom(runId, cursor)`, and `agentic/run-end`, and completion. At head no test mentions `streamFrom(` or `agentic/state`, while `AgenticRunService.streamFrom` was refactored (`src/backend/core/agentic/AgenticRunService.ts:739,850-910`; `after` filter `:874`, state frame `:900`) and stays the product of `/agents/runs/:id/stream` (`src/backend/server/controllers/agentic.controller.ts:81-94`). The report does not mention the lost claim; the prompt says to bring the moved cases with their claims.
- Proof: grep and base lines in `evidence/review-head-4-probe.txt`; the old test must be brought to `run-updates.test.ts` or `agentic-run.test.ts` with its claims.

### Questions of the prompt

| Question | Answer |
| --- | --- |
| Agentic run with a child whose `seq` is lower than the parent's, cut in the middle | Yes, both carriers: child `seq` 0-12 against root `seq` 0-24, page entries each pair once and none missing, cut while the run ran and a failed read while events waited (`evidence/review-head-4-probe.txt`) |
| The three with a token configured, and the answer without it | With token: workflow and agentic follow their runs by SSE and WebSocket (C40/C41, 10 passed); `Recovery` told on watch and after `decide` (`toldWithToken=2`). Without token: `/updates` and `/updates/subscribe` answer 401, the adapter is told 0 times; `/workflows/runs/:id/events` and `/agents/runs/:id` answer 401 without the token and 404 with it (probe) |
| `changed()` twice, or another tab joins | Idempotent by reading: canvas reads `events?after=<lastSeq>` and `applyWorkflowRunEvent` ignores `seq <= lastSeq`; the agentic page re-reads the run and each conversation and dedupes entries by `${sessionId}:${seq}`; the recovery service calls `refresh()` again. The failed-read and cut cases drive a second `changed()` |
| Deleted/emptied files: every true claim proved | Mostly: recovery and run cases moved to C42 / `run-updates.test.ts`; the 4401 token case is in `live-door.test.ts:329`; the bad-parameter case kept for the browser view; old live-phase2 plugin-off case is C42's refused item. Lost: `streamFrom` cursor and `agentic/state` (F3) |
| Later step touched, old reader left | No later-step code touched; no old reader left (`streamWorkflowRun`, `workflowRunStreamUrl`, `agenticRunStreamUrl`, `harness-agentic-sse`, `HARNESS_LIVE_STREAMS`, `RecoveryStream` all gone). Old names left in `DEVICE_LIVE_STREAMS` (F2) |
| Screen/plugin opens a connection, knows an address or type; old path beside new | None; canvas and agentic page observe through `HARNESS_PAGE_UPDATES` bound to `HARNESS_UPDATES` at `app.config.ts:103`; the recovery service observes through `HARNESS_UPDATES`; no address or type in `src/ui` |
| Class, option, parameter or file the plan does not name | `page-updates.ts` / `HARNESS_PAGE_UPDATES` (named by the prompt; flagged), local `REFUSED_STATUSES`/`isRefusedRead` duplicated in canvas and agentic page, mirrors of `RECOVERY_UPDATES` (flagged). No other |
| Structure test list or rule looser | No; `persistent-connections.test.ts` only lost 7 entries; `Run zero` passes except 2 pre-existing `own-texts` failures |
| Private name, outside path, secret, AI line in the committed files | No real secret; the one token is the invented loopback test token `run-updates-token` (`tests/integration/frontend/run-updates.test.ts:50`). The moved BUG history file keeps its pre-existing frontmatter (`author: claude-code/claude-opus-5-6`, `session: ...`), not new text. No outside path or private name |

### Notes, which refuse nothing

1. `code-reviewer` scripts: 0/100 BLOCK by the critical `hardcoded_secrets` flag on the invented `run-updates-token` fixture and by structural heuristics on pre-existing large files (2,700-line `bootstrap.ts`, god classes `AgenticRunService`/`WorkflowService`); the new `RunSources.ts` scores 100/A. No `secret-allowlist.md`; the owner may list the test token.
2. `own-texts.test.ts` fails 2 cases in a clean copy of `8119c389` and of `d9fee458`: `settings.workspace.deleteConversations.label/.description` are used by base commit `d9fee458` (`plugins/workspaces/src/shared/models/WorkspaceSettings.ts:253-254`) with no texts. The report calls them uncommitted work; they are in the base. Pre-existing, out of this step.
3. The refused-read branch (`isRefusedRead`, 400/401/403/404) of canvas and agentic page has no test; the prompt's scenarios cover the failed read (502) and the cut.
4. `REFUSED_STATUSES`/`isRefusedRead` is duplicated in the canvas and the agentic page.
5. `HarnessRecoveryService.refresh()` on a 401 logs at debug and keeps the last view; the card shows no reason (existing behaviour before the step).
6. The flagged decisions are accepted.

### Gates

| Gate | Result |
| --- | --- |
| `tsc` server, `tsc` application, `tsc` specs | exit 0 each |
| `eslint` line of `checks.md` | exit 0 (41 warnings, 0 errors) |
| builds in the clean copy (`harness-plugin-sdk`, `npm run build`, `plugins/session-auto-resume`, `build:plugins`) | exit 0 each |
| `Run runs` (C40–C42) | 2 files, 10 passed |
| `Run zero` | 34 files, 559 passed; 2 failed (`own-texts`, pre-existing at base) |
| Related (`live-phase2`, `updates`, `workflow-run-stream`, `agentic-run`) | 4 files, 57 passed | 4 skipped |
| Affected Angular specs (`harness-fixtures`, `workflow-live-run`, `harness-api.service`, `harness-recovery.types`, `harness-agentic-run.page`, `harness-workflow-canvas.component`) | 6 files, 91 passed |
| `src/stories.spec.ts` at head | 15 failed (all canvas stories, NG0201), 462 passed | 3 skipped |
| `src/stories.spec.ts` at base `d9fee458` | 1 file, 477 passed | 3 skipped |
| Regression test (`run-updates.test.ts`) | present; C40/C41 both carriers with token pass |
| Scripts of `code-reviewer` | 0/100 BLOCK by the invented test token and pre-existing structural heuristics |

Not run: browser, full suite, `build:prod`, `Run git`/`notices`/`session`/`follow`/`heavy`/`door` (their steps were not touched).

What the owner must try: nothing on screen (these pages have no route in the application today); after the fix, open the canvas stories in Storybook and restart the server.

Tokens of the reviewer: not available.

REJECTED

STATUS: DONE

## Step 3B

APPROVED at `b8f4e6ef`, after two rounds of fixes (`84a9baf2`, `b8f4e6ef`).

## Step 4, second review

APPROVED at `8e1737ef`: the three findings of the first review are closed.
