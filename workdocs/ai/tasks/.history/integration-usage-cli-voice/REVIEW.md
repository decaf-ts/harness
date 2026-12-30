# REVIEW: `refactoring` merged into `spec/usage-and-claude-cli`

Reviewer of the ai-memory page `prompts/usage-cli-integration-review.md`
(`01a2a30e-e76c-7983-ac57-d1ffdf187746`, not truncated). Scope: the merge
`78802cb9` (parents `0e2eb1dc` × `30591320`) and the five commits after it
(`ba57a0dc`, `30c1506c`, `ec209667`, `edcbf717`, `56d3a6a3`; `e688e3f2` is the
task report). Tracks A–K and the voice plugin were approved alone and are not
re-reviewed. Read-only: no product file was changed; the only file written is
this one.

## Gates (rerun, all under `flock /tmp/claude-1000/s/125786440501/scratchpad/build.lock`)

| Gate | Real result |
| --- | --- |
| `npx tsc -p tsconfig.json --noEmit` | exit 0 |
| `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | exit 0, `ERRORS_NON6059=0` |
| `npx eslint` on the 165 TS files changed since `0e2eb1dc` | `12 problems (0 errors, 12 warnings)`; every warning is `File ignored because of a matching ignore pattern` (generated files) |
| usage unit (`plugins/usage`) | `Test Suites: 1 passed`, `Tests: 8 passed` |
| providers unit (`plugins/providers`) | `Test Suites: 20 passed`, `Tests: 363 passed` |
| voice unit (`plugins/voice`) | `Test Suites: 4 passed`, `Tests: 73 passed` — the number the report names |
| `tests/unit/structure` | `Test Suites: 16 passed`, `Tests: 89 passed` |
| Angular specs usage + providers cli + voice (`npm run test:frontend`) | `Test Files 7 passed (7)`, `Tests 67 passed (67)` |
| Angular specs core settings components | `Test Files 7 passed`, `Tests 28 passed`, `Errors 3 errors` — the three known `No Component registered under span`, see notes |
| settings registry spec (`plugin-settings.registry.spec.ts`) | `1 passed`, `Tests 8 passed` |
| extra: `tokens-css.test.ts` | `Tests: 39 passed` (C12 included) |
| extra: `checkbox-switch-css.test.ts` | `Tests: 1 failed, 1 passed` — the known open BUG-23-12-2026-04, present at `30591320` too |

## The merge

`git show --remerge-diff 78802cb9` names exactly 12 files where the recorded
merge left git's automatic result: `AGENTS.md`, `package.json`,
`src/backend/core/config.ts`, `src/frontend/src/app/plugins/plugins.generated.ts`,
`tests/unit/structure/plugin-list.test.ts` and the four plus three spec files
of the two specs. Everything else auto-merged. Per file:

- `AGENTS.md`: default plugins list carries `harness-skills` (theirs) **and**
  `harness-usage` (ours) — same two names the shipped array has
  (`src/backend/core/config.ts:293,296`). Module map keeps our `voice/` line
  and their `webhook/` line, and theirs is the right one: the webhook plugin
  has no section of its own, its form is a tab of the Git page
  (`plugins/webhook/src/ui/plugin.ts:4`). `LOCKED_PLUGINS` text untouched.
- `package.json`: `build:plugins` has `skills`, `usage`, `voice`; `cost` is out.
- `config.ts`: both doc-comment blocks read the merged list;
  `DEFAULT_ENABLED_PLUGINS` has skills and usage; `LOCKED_PLUGINS` unchanged.
- `plugins.generated.ts`: 16 plugins — the union, `usage` and `voice` among
  them.
- `plugin-list.test.ts`: the union package list, and both contracts
  (`USAGE_CONTRACT`, `WEBHOOK_CONTRACT`) applied in the no-plugin-naming check.
- The six spec files: ours, with the owner approval lines intact
  (`**Approved**: 2026-12-23`), not the other side's older texts
  (`Approved: pending`).

Nothing of either side was lost. `PARITY.md` carries both sides (vs
`30591320` +6 lines, vs `0e2eb1dc` +28/−23). The tsconfig paths of the three
new `ui` entries (`skills`, `webhook`, `usage`, `voice`) are in all three
files; `tailwind.css` sources list every plugin plus
`plugins/providers/src/cli/ui`. Texts: voice and skills carry
`settings.off.about.<id>`; usage needs none — it has no section of its own.
Old name: `@decaf-ts/harness-cost`/`plugins/cost` appears in code only as
`OLD_PACKAGE` in `tests/integration/server/usage-accounts.plugin.test.ts:13`
(the C37 proof that the old configuration name still boots); every other hit
is the service key `harness-cost`, the table `harness_cost_rows`, the
`/harness-cost-rows` routes, or doc text.

## Adaptation to the new contract

- `CliLayoutModel` now declares every position with `@uislot` in the same
  shape as `ProvidersLayoutModel` (model arg + props, widths in props), no
  `@uichild` left; `settings-layouts.test.ts` (structure suite, green) covers
  `plugins/providers/src/cli/ui/layout`.
- `UsagePageModel` extends `HarnessPageModel`; the route `/usage` keeps its
  `usageGuard` (`src/frontend/src/app/AppRoutes.ts:62-69`).
- Voice settings: cleared selects fall back through the new
  `withDefaults` (`plugins/core/src/ui/plugin/plugin.ts:82`); a cleared number
  is left out also when `null`. The spec proves the third PUT row
  (`{ backend: "native", language: "auto" }`).
- Nothing the approved specs ask was dropped: the run gates above cover the
  checks of both specs that are runnable; the walks (C18, C41, C58, C46) stay
  open for the owner, as the report already states.

## Changed tests

- C42/C44/C45 of `plugins/usage/src/ui/places.spec.ts` still fail when their
  claim is false: the report shows each claim made false with its
  `AssertionError`, and with the code as it is the suite passes (this review's
  frontend run included it: 67/67). The rewritten assertions keep each
  criterion's own claim — C42 (usage tab absent while off, `By key` present),
  C44 (`By key` first and the only selected tab, usage tab present), C45 (the
  slot tab renders after `By key`; a missing `Other` gives `-1` and fails).
  No expectation of another plugin was weakened.
- `tokens-css.test.ts` C12: the new regex accepts exactly
  `plugins/providers/src/cli/ui` beside `<plugin>/src/ui` — not a general
  loosening. That folder is a second screen source of the providers plugin and
  is already a first-class layout folder in
  `tests/unit/structure/settings-layouts.test.ts:82`. The @source line exists
  only on our side of the merge; C12 passes at HEAD (39/39).
- `layout-styles.test.ts`: the regex now reads the new `@uislot(X, {}, { layout: N })`
  form of `ProvidersLayoutModel`; the extracted checks (`cols`, `layout`,
  `col`, theme) are the same. Providers unit suite green.

## Voice

- `enabled` now defaults `true` in `DEFAULT_VOICE_SETTINGS` while the plugin
  itself is off by default (not in `DEFAULT_ENABLED_PLUGINS`). Turning the
  plugin on starts nothing: the only contribution is the microphone seat
  (`plugins/voice/src/ui/panels.ts`, slot `chat-region.composer.microphone`);
  recording starts on the person's action. The flagged decision is coherent
  and stays flagged for the owner.
- `finishByLimit()` (`plugins/voice/src/backend/services/VoiceService.ts:418-439`)
  clears `recordingId` on the cancelled path and on engine failure; the
  success path keeps the id until `stop()` (line 244) or `cancel()` (line 291)
  consumes the pending text — the state machine stays closed. Nothing of the
  REVIEW-2/REVIEW-3 fixes broke: voice unit 73/73, the two new tests of
  `30c1506c` are in that count.

## Failures called older — verified by running at `30591320`

A detached scratch worktree of `30591320` was built under the scratchpad with
its own links (plugins pointing into that tree), the three failure sets were
run there, and the tree was removed afterwards:

| Failure | Result at `30591320` |
| --- | --- |
| `checkbox-switch-css.test.ts` | `Tests: 1 failed, 1 passed`, missing `--dcf-control-height: 1.5rem` at `:25` — confirmed |
| `chat-message-editor` + `harness-path-input` specs | `Tests 4 failed, 143 passed (147)`, failing at `chat-message-editor.component.spec.ts:434` and `harness-path-input.component.spec.ts:182,645,858` — confirmed |
| settings `section` spec | `Unhandled Errors`: 3 × `No Component registered under span`, test file passes — confirmed |

## Commits

All seven subjects read `DECAF-895 …`; no AI attribution line in any body; no
commit touches `src/frontend/src/environments/environment.ts` (0 files in the
range diff); the secret scan over the whole `0e2eb1dc..HEAD` diff found only
false positives (class names containing `Token`, doc text about the secrets
policy). The dirty `environment.ts` in the working tree is the local build
value and the untracked task/spec/proof files stay untracked for the
orchestrator, as the report says.

## Findings

None refusing. No behaviour lost at the merge, no broken requirement, no
weakened test, no security problem found.

## Notes (do not refuse)

- The report's proof run of the older frontend failures counts 148 tests;
  this review's run of the same command at `30591320` counted 147 with the
  same 4 failures at the same lines. The four failures are what matters and
  they match; the one-test difference is not explained by the report.
- `plugins/providers` jest prints `A worker process has failed to exit
  gracefully` while all 363 tests pass — teardown noise, worth a look some
  day, not this delivery.
- The three unhandled `section` spec errors and the one
  `checkbox-switch-css` failure reproduce at HEAD exactly as at `30591320`;
  they are the open BUG-23-12-2026-17 and BUG-23-12-2026-04, older than the
  merge and already filed.
- The five flagged decisions of the report (voice `enabled` default, voice
  settings routes ticket, C12 folder, the cancelled path of `finishByLimit`,
  the three excluded integration suites) were each verified as implemented
  coherently; they stay flagged for the owner, none blocks.
- The walks C18, C41, C58 and C46 are open; nothing was opened in a browser —
  nothing here is visually verified. That is the report's own statement,
  confirmed: the owner walks the screens.

APPROVED

Tokens: input and output: not available.

STATUS: DONE
