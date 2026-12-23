# REPORT: `refactoring` into `spec/usage-and-claude-cli`

Task: ai-memory page `prompts/usage-cli-integration.md` (`01a2a2e2-10f3-7b12-98ca-e9c38b6ddc1b`, not truncated).
Local branch only, nothing pushed. The main checkout was not written.

## Commits

| Commit | What |
| --- | --- |
| `78802cb9` | the merge of `30591320` (base `e7e010fa`) |
| `ba57a0dc` | our screens on the new contract |
| `30c1506c` | voice: no recording id left behind (step 4) |
| `ec209667` | hashes in the documents (step 5) |
| `edcbf717` | the three expectations of `places.spec.ts` (step 3) |
| `56d3a6a3` | two style tests that the merged tree broke or left stale |

## Conflicts

| File | Solution |
| --- | --- |
| `AGENTS.md` | default plugins: `skills` (theirs) and `usage` (ours); module map: `voice/` (ours) and the new `webhook/` line (theirs) |
| `package.json` | build list: `skills` in; `cost` out; `usage` and `voice` in |
| `src/backend/core/config.ts` | the two comments as the list, which has `skills` and `usage`; `voice` is not a default |
| `plugins.generated.ts` | `npm run plugin-list`: 16 plugins, `usage`, `voice` and `skills` among them |
| `tests/unit/structure/plugin-list.test.ts` | the union of the packages, and both contracts (`USAGE_CONTRACT`, `WEBHOOK_CONTRACT`) |
| spec files of the two specs | ours |

What the other side of the spec files has and ours has not: only an older text, committed there with `ef03e28e`, before
the owner's approval ("Approved: pending"). It has the usage screens as a section `/settings/usage` with no route
`/usage`, the gate of the CLIs by sandbox mode (criteria 20 to 24, 53, 54 before track K), the exact two tabs of C51 and
the `Run ui` lines with the glob that finds nothing. Nothing in it is new work.

Old name: no `@decaf-ts/harness-cost` or `plugins/cost` in code or configuration, but the test that proves the old name
still starts (`usage-accounts.plugin.test.ts`). The service `harness-cost` keeps its name (plan). One open ticket
(`TICKET-19-12-2026-01`) now says `plugins/usage`. `workdocs/ai/project/.codebase-scan.txt`, a generated scan, and the
analyses, reports and specs were left as they are.

Dependencies: no package was missing. The other side added one workspace, `plugins/skills`; its link
`node_modules/@decaf-ts/harness-skills -> ../../plugins/skills` was made by hand, as it is in the main checkout.

## Adapted to the new contract

- **Tab CLIs** (`CliLayoutModel`): `@uichild(X.name, ...)` and `@uislot(X, "main", ...)` became `@uislot(X, props, options)`,
  as `ProvidersLayoutModel`. `settings-layouts.test.ts` refuses the old form outside its pending list.
- **Page `/usage`** (`UsagePageModel`): extends `HarnessPageModel`, the new base of a routed page.
- **Tab By key**: the other side converted it; it merged with our tabs as it is.
- **Tab Usage**: a `@panel` in the slot `settings.providers.tab`; nothing in it uses what changed.
- **Voice settings**: a cleared select goes back to its default through the new `withDefaults` (before, the server
  refused it), and a cleared number is left out also when it is `null`. The default of `enabled` is now `true`:
  see the first decision.
- `agents-module-map.test.ts`: 35 plugin folders (`skills` is new).
- `layout-styles.test.ts` read `ProvidersLayoutModel` in its old form as text. It fails the same way at `30591320`; its
  expression now reads the new form, and the checks are the same.

## The three expectations (`TICKET-23-12-2026-10`, moved to `.history/`)

Each claim was made false in the product code, the spec was run, and the code was put back:

| Claim made false | Output |
| --- | --- |
| C42: a tab Usage with the plugin off | `AssertionError: expected [ 'By key', 'CLIs', 'Usage' ] to not include 'Usage'` |
| C44: another tab is first | `AssertionError: expected 'CLIs' to be 'By key' // Object.is equality` |
| C44: another tab is open | `AssertionError: expected [ 'CLIs' ] to deeply equal [ 'By key' ]` |
| C44: no tab Usage | `AssertionError: expected [ 'By key', 'CLIs' ] to include 'Usage'` |
| C45: the slot draws nothing | `AssertionError: expected -1 to be greater than 0` |
| C45: the slot comes before "By key" | `AssertionError: expected 0 to be greater than 1` |

With the code as it is: `Tests  6 passed (6)`.

## Voice, REVIEW-3 note b

`finishByLimit()` clears `recordingId` when the transcription fails, and also when it was cancelled, which left the same
stale id. Before the fix: `Tests: 2 failed, 71 passed, 73 total`; after: `Tests: 73 passed, 73 total`. The sentence of
note a is corrected in the voice `REPORT.md`, and so is its step about the `Enabled` switch.

## Hashes

127 places of 49 old hashes, in 20 files, by script; a second run finds 0, and a grep of the 53 old prefixes finds none.
Seven of the files are tracked and committed. The other 13 are untracked and were left for the orchestrator; two are the
`proofs.md`, which the last run wrote again.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `npx tsc -p tsconfig.app.json --noEmit` (client) | exit 0 |
| `npm run build` | exit 0, `Scripts built successfully.` |
| `npm run build:plugins` | exit 0, `Scripts built successfully.` |
| `npm run lint` | exit 1, `7854 problems (7843 errors, 11 warnings)`: every error is in `angular-lib/`, a build copied into this worktree and ignored by git |
| the same without `angular-lib` | exit 0, `1 problem (0 errors, 1 warning)` |
| `npm run test:unit`, first run | `Tests: 2 failed, 11 skipped, 3961 passed, 3974 total`, 3 suites failed |
| `npm run test:unit`, last | exit 1, `Tests: 1 failed, 11 skipped, 3965 passed, 3977 total`: the one below |
| `npm run test:frontend` | exit 1, `Test Files 2 failed, 291 passed (293)`, `Tests 4 failed, 3831 passed (3835)`, `Errors 3 errors`: all below |
| integration, 95 suites by name | exit 0, `Test Suites: 95 passed, 95 total`, `Tests: 320 passed, 320 total` |
| production build of the client (`ng build`; `npm run build` does not build it) | exit 0, output in the scratchpad |
| `check_proofs.py usage-accounts` | `Result: 55 pass, 0 fail`, exit 1 for the dirty tree |
| `check_proofs.py claude-cli-provider` | `Result: 75 pass, 0 fail`, exit 1 for the dirty tree |

- The tree is dirty by `environment.ts` (build) and the untracked prompts, reviews and proofs.
- **The walks C18, C41, C58 (CLI) and C46 (usage) are open.** Their rows read `pass (Walked)` only because of a marker line;
  nobody walked them. No screen was opened in a browser: nothing here is visually verified.
- After the front-end, integration and build runs only two jest tests changed (`56d3a6a3`).
- `CLAUDE_CONFIG_DIR` was not set in any run.

## Failures proven older

Run in a detached worktree of `30591320` with its own links to its plugins, removed afterwards:

| Failure | Output at `30591320` | Record |
| --- | --- | --- |
| `checkbox-switch-css.test.ts`, "sizes the library switch" | `Expected pattern: /--dcf-control-height:\s*1\.5rem/` | `BUG-23-12-2026-04` |
| `chat-message-editor` spec, one test; `harness-path-input` spec, C1, C40, C27 | `Tests 4 failed, 144 passed (148)`, with the same messages | `BUG-23-12-2026-02` |
| settings `section` spec, 3 unhandled errors | `Errors 3 errors`, `No Component registered under span` | `BUG-23-12-2026-17` |

`tokens-css.test.ts` C12 was ours, older than the merge: see the third decision.

## Decisions

- DECISION FLAGGED FOR REVIEW: the voice setting `enabled` is `true` by default vs `false` as built, or never stored as in
  modlens - the settings page keeps that name for the switch of the plugin and shows its state there, so with the plugin
  on the switch was on while the microphone said "Voice dictation is off" until a save. The plugin itself stays off
  by default. The expectation of the default in `voice-settings.test.ts` changed with it.
- DECISION FLAGGED FOR REVIEW: the voice settings routes still stop with the plugin (`TICKET-23-12-2026-16`) vs
  `registerAlways`, as the other settings plugins now do - it needs the controller split in two.
- DECISION FLAGGED FOR REVIEW: C12 of `tokens-css.test.ts` accepts one more folder, `plugins/providers/src/cli/ui`, vs moving
  the screen of the CLIs - it allows only the source lines of plugin screens, and that folder is one, as
  `settings-layouts.test.ts` already says.
- DECISION FLAGGED FOR REVIEW: the cancelled path of `finishByLimit()` was fixed too vs the error path only - same defect.
- DECISION FLAGGED FOR REVIEW: three suites that match the names were left out of the integration run:
  `custom-provider-chat.live` calls a real provider, and `browser-plugin-real-chrome` and `browser-plugin-real-install`
  open or download a real browser.

## Deviations

- The first start of the integration run had an empty list, so jest began the whole suite. It was stopped after a few
  minutes at most and run again with the list. There is no key file in this worktree, so no provider could be called.

## Documented symbols

`VoicePlugin.saveSettings`, the comment of `DEFAULT_VOICE_SETTINGS.enabled`, the comment of the width in `CliBodyModel`.

## Tokens

Input and output: not available.

STATUS: DONE
