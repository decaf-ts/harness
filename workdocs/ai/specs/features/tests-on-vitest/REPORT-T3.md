# REPORT T3 — Vitest for the Node tests, second step (structure and style)

- Branch: `tmp/tests-vitest`
- Starting commit: `9892b45b`
- Commits:
  - `513f6db3` `DECAF-895 test(tests): convert structure and frontend unit tests to Vitest`
  - `1191bed3` `DECAF-895 docs(tests): point the structure test command to Vitest`
- Result: `tests/unit/structure` (29 files) and `tests/unit/frontend` (52 files), with their support files, run on Vitest 4.1.12. Same 81 files and same 691 tests as the Jest baseline, all passing. `tests/unit/plugins/gen-ui`, `tests/integration`, `tests/parity` and `plugins/*` tests stay on Jest.
- Baseline JSON: `/home/demerson/development/pdm/harness/workdocs/ai/specs/features/tests-on-vitest/baseline-t3-jest.json` (Jest, both folders).

## 1. Files and tests before and after

| Scope | Before (Jest) | After (Vitest) |
|:--|:--|:--|
| `tests/unit/structure` | 29 files, 307 tests, 307 passed | 29 files, 307 tests, 307 passed |
| `tests/unit/frontend` | 52 files, 384 tests, 384 passed | 52 files, 384 tests, 384 passed |
| Total converted folders | 81 files, 691 tests, 691 passed, 0 failed, 0 skipped | 81 files, 691 tests, 691 passed, 0 failed, 0 skipped |
| Per-file comparison | — | 0 missing, 0 extra, 0 per-file count mismatches against `baseline-t3-jest.json` |
| Partition test | 1 file, 2 tests | 1 file, 2 tests, 2 passed (reads `vitest.config.ts`) |
| Full `test:unit` (both runners) | T2: 4 known failures; 4357 tests total | Jest remaining 88 suites / 1183 tests + Vitest 439 files / 3178 tests; same 4 known failures (`creator-scaffold` x3 in Vitest, `chart-presets` GU32 in Jest), same 5 skipped + 1 expected fail (`it.fails`), plus 4 T2 proof tests |

The baseline run command was:
`NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="/tests/unit/(structure|frontend)/" --json --outputFile=.../baseline-t3-jest.json`
It reported:
```text
Test Suites: 81 passed, 81 total
Tests:       691 passed, 691 total
Time:        5.03 s
```

## 2. Conversion changes

- Every converted test imports its helpers from `vitest` (`describe`, `it`, `expect`, `beforeAll`, `vi`), so the partition guard holds. `jest.fn` -> `vi.fn`; `jest.Mock` -> `Mock` from `vitest` in `tests/unit/frontend/support.ts` and `pipeline-support.ts`.
- `tests/unit/frontend/gen-ui/sanitize.test.ts`: `@jest-environment ./tests/unit/frontend/jsdom.environment.cjs` -> `@vitest-environment jsdom` (built-in jsdom environment; package `jsdom` 28.1.0 is installed).
- Removed the two Jest-only jsdom environment wrappers (`tests/unit/frontend/jsdom.environment.cjs`, `tests/unit/frontend/jsdom-web-streams.environment.cjs`); no test references them after the docblock change (grep confirmed).
- `tests/unit/frontend/harness-ui/font-size-css.test.ts` and `select-list-css.test.ts`: `require("postcss")` -> `createRequire(import.meta.url)("postcss")` for ESM Vitest.
- `tests/unit/frontend/harness-ui/at-file-utils.test.ts`: imports `describe`, `it`, `expect` from `vitest` (with one documented `eslint-disable-next-line @typescript-eslint/no-unused-vars`) so the partition import guard holds; the imported `src/ui/files/utils.spec.ts` uses the Vitest globals from `globals: true` and was not edited.
- Comments in `skill-row-model.test.ts`, `reference-tokens.test.ts`, `field-projection.test.ts` and `at-file-utils.test.ts` updated from Jest/ts-jest wording to the current runner facts.
- `vitest.config.ts` exclude no longer lists `tests/unit/structure/**` or `tests/unit/frontend/**` (only `tests/unit/plugins/gen-ui/**` remains excluded among unit folders).
- `tsconfig.vitest.json`: removed the `structure`/`frontend` excludes and added `vitest/globals` to `types` (needed by the imported `src/ui/files/utils.spec.ts`, which uses runner globals).
- `tests/unit/test-runner-partition.test.ts` now imports `vitest.config.ts` and derives the Vitest selection from its `test.include` and `test.exclude` using Node's `matchesGlob` (relative paths, `/` separators); the duplicated folder list is gone. The Jest selection still comes from `jest.config.cjs` (`testRegex` + `testPathIgnorePatterns`), so both configs are the single source and cannot drift.
- Config-reading guards updated to cover the new config with the same strength:
  - `tests/unit/structure/src-boundaries.structure.test.ts` C18: now checks `tsconfig.json`, `jest.config.cjs` and `vitest.config.ts` do not cite `src/client`.
  - `tests/unit/structure/slots-entry.test.ts`: config list now includes `vitest.config.ts` alongside `jest.config.cjs`, `eslint.config.js`, `src/frontend/angular.json`, so no old `@harness/slots`/`src/ui/slots` alias can live in the new resolver config.
  - `tests/unit/frontend/gen-ui/genui-plugin-shape.test.ts` GU37: scans `vitest.config.ts` together with `jest.config.cjs` for old gen-ui aliases/imports.

## 3. zone.js isolation evidence

Probe (temporary files, removed after the run; `npx vitest run --maxWorkers=1 --no-file-parallelism --reporter=verbose`): file A imports `zone.js`; file B checks the worker globals. Both files ran sequentially in the same single-worker configuration:

```text
stdout | tests/unit/probe-zone-a.test.ts > zone probe A > loads zone.js and patches the process globals
ZONE_PROBE_A {"pid":3773682,"zone":"function","zoneChain":"undefined","promiseName":"ZoneAwarePromise","timeoutPatched":false}
 ✓ tests/unit/probe-zone-a.test.ts > zone probe A > loads zone.js and patches the process globals 2ms
stdout | tests/unit/probe-zone-b.test.ts > zone probe B > does not inherit the zone.js patches of another test file
ZONE_PROBE_B {"pid":3773711,"zone":"undefined","promiseName":"Promise","timeoutPatched":false}
 ✓ tests/unit/probe-zone-b.test.ts > zone probe B > does not inherit the zone.js patches of another test file 2ms

 Test Files  2 passed (2)
      Tests  2 passed (2)
   Duration  227ms
```

Conclusion: Vitest's default isolation (forks pool, `isolate: true`) runs each test file in its own process (different PIDs even with `--maxWorkers=1 --no-file-parallelism`), so `zone.js` patches (`Zone` global, `ZoneAwarePromise`) do not leak into another test file. Verified, not assumed.

## 4. What each configuration-reading test checks now

| Test | Subject and assertion kept / extended |
|:--|:--|
| `structure/frontend-tooling-config.test.ts` | Unchanged subject: Angular `@angular/build:unit-test` target + build target; `src/frontend/src/vitest.config.ts` resolves the two chart packages from `../../../node_modules/`; frontend ESLint config has no angular-eslint and keeps TypeScript rules; token test reads live `TOKEN-MAP.md` and styles README links it. Imports now come from `vitest`. |
| `structure/integration-setup.test.ts` | Unchanged: `pretest:integration` runs `build:plugins`, `test:integration` contains `jest`, README has `test:integration`/`pretest:integration`/`build:plugins` and `npx jest ... build:plugins`. Integration remains on Jest, so the subject did not move. |
| `structure/ui-specs-run.test.ts` | Unchanged: every UI spec under `src/ui` and `plugins/*/src/ui` matches an `include` glob of the Angular test target and is compiled by `tsconfig.spec.json`. |
| `structure/src-boundaries.structure.test.ts` (C18) | Extended as above: `tsconfig.json`, `jest.config.cjs`, `vitest.config.ts` must not cite `src/client`. |
| `structure/slots-entry.test.ts` | Extended config list with `vitest.config.ts`; still fails if any source/config cites `@harness/slots` or the old `src/ui/slots` path. |
| `frontend/gen-ui/genui-plugin-shape.test.ts` (GU37) | Extended scanned files with `vitest.config.ts`; still fails if any source/config imports the gone `@harness/gen-ui` alias. |
| `test-runner-partition.test.ts` | Now reads include/exclude from `vitest.config.ts` (no duplicated folder list) and still asserts every Node test file runs in exactly one runner and that Vitest-selected files import `vitest` while Jest-selected files do not. |
| `structure/providers-ownership.test.ts`, `plugin-list.test.ts`, `git-plugin-structure.test.ts`, `usage-plugin-structure.test.ts`, `terminal-plugin-structure.test.ts` | Read `package.json` exports/scripts/plugin manifests/capabilities, not the Jest runner config; assertions unchanged and passing. |
| `frontend/harness-ui/b*-standards.test.ts`, `chat-move.test.ts`, `chat-docs.test.ts`, `chat-plugin-structure.test.ts` | Read source/spec file lists for naming, hooks, syntax and moved-spec counts; assertions unchanged and passing. |

## 5. Tracked documents outside `workdocs/ai` changed

- `AGENTS.md:149`: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="structure/(plugin-structure|settings-layouts)"` -> `npx vitest run tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts` (verified: 2 files, 111 tests pass).
- `src/ui/agent/UNUSED.md:253`: the proof command that included `tests/unit/(structure|frontend|ui|plugins/gen-ui)/` now splits: `npx vitest run tests/unit/structure tests/unit/frontend tests/unit/ui` plus `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest --testPathPatterns="tests/unit/plugins/gen-ui/"`.
- No structure-test command exists in `PARITY.md`, `plugins/*/AGENTS.md` or `plugins/voice/README.md` (search confirmed); those files needed no edit.

## 6. `workdocs/ai` lines to change (not edited, per task)

Exact command lines found by search (`npx jest` targeting the structure/frontend unit folders), with proposed new text. Live documents first, then archives (`.history` and old task/spec reports; kept as historical records until the owner updates them).

Live documents:
- `workdocs/ai/artifacts/BUG-23-12-2026-19-usage-plugin-structure-spec-fails-on-cla.md:16` — new text: `npx vitest run tests/unit/structure`
- `workdocs/ai/skills/harness-plugin/references/decorators.md:71` — new text: `npx vitest run tests/unit/structure/plugin-structure.test.ts`
- `workdocs/ai/specs/features/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin/checks.md:4` — new text: `npm --prefix plugins/terminal run build && npx vitest run tests/unit/structure tests/unit/plugins/plugin-ui-exports.test.ts`
- `workdocs/ai/specs/features/chat-regression-tests/REPORT.md:42` — new text: `npx vitest run tests/unit/core/session/compaction.test.ts tests/unit/frontend/agent`; keep `tests/integration/server/session-default-model.test.ts` on Jest (`NODE_OPTIONS=--experimental-vm-modules npx jest tests/integration/server/session-default-model.test.ts`)
- `workdocs/ai/specs/features/chat-regression-tests/REPORT.md:43` — new text: `npx vitest run tests/unit/frontend/harness-ui/tokens-css.test.ts`
- `workdocs/ai/specs/features/chat-regression-tests/checks.md:5` — new text: `npx vitest run tests/unit/frontend/agent tests/unit/core/session/projections-session-model.test.ts tests/unit/core/session/compaction-auto-compact.test.ts`; keep integration paths on Jest (`NODE_OPTIONS=--experimental-vm-modules npx jest tests/integration/server/session-settings-auto-compact.test.ts tests/integration/server/session-send-attachments.test.ts --verbose`)
- `workdocs/ai/specs/features/chat-regression-tests/checks.md:6` — new text: `npx vitest run tests/unit/frontend/harness-ui/tokens-css.test.ts -t "C7" --reporter=verbose`
- `workdocs/ai/specs/features/chat-regression-tests/plan.md:61` (and `:45`) — statement "`npx jest <files>` ... runs the Jest tests under `tests/unit`" is now split: converted unit folders run under `npx vitest run`, Jest keeps the remaining unit/integration suites.
- `workdocs/ai/project/TESTING.md:8-9, :39, :49-50` — framework/isolation notes still say Jest is the primary framework and only name `jest.config.cjs`; update to "Vitest (primary for converted node unit tests, `vitest.config.ts`) + Jest (remaining suites, `jest.config.cjs`)".

All matching archived/report lines (`workdocs/ai/.history`, specs `.history`, old `workdocs/ai/tasks/.history`):
- `workdocs/ai/artifacts/.history/BUG-17-12-2026-03-structure-test-walks-node-modules-under.md:18` — new text: `npx vitest run tests/unit/structure/src-boundaries.structure.test.ts`
- `workdocs/ai/artifacts/BUG-23-12-2026-19-usage-plugin-structure-spec-fails-on-cla.md:16` — new text: `npx vitest run tests/unit/structure`
- `workdocs/ai/skills/harness-plugin/references/decorators.md:71` — new text: `npx vitest run tests/unit/structure/plugin-structure.test.ts`
- `workdocs/ai/specs/.history/claude-cli-provider/REPORT-J.md:28` — new text: `npx vitest run tests/unit/structure/settings-layouts.test.ts`
- `workdocs/ai/specs/.history/claude-cli-provider/REVIEW-G.md:110` — new text: `npx vitest run tests/unit/core/tools/fs-sandbox.test.ts tests/unit/structure/providers-ownership.test.ts`
- `workdocs/ai/specs/.history/claude-cli-provider/REVIEW-I.md:96` — new text: `npx vitest run tests/unit/structure/providers-ownership.test.ts`
- `workdocs/ai/specs/.history/claude-cli-provider/REVIEW-J.md:49` — new text: `npx vitest run tests/unit/structure/settings-layouts.test.ts`
- `workdocs/ai/specs/.history/git-plugin/checks.md:4` — new text: `npx vitest run tests/unit/plugins/git tests/unit/server/boot-config.test.ts tests/unit/structure`
- `workdocs/ai/specs/.history/harness-chat-plugin/checks.md:5` — new text: `npx vitest run tests/unit/structure tests/unit/frontend tests/unit/ui`
- `workdocs/ai/specs/.history/hooks-parity/checks.md:7` — new text: `npx vitest run tests/unit/core/agent tests/unit/structure`, and keep the integration path(s) on `NODE_OPTIONS=--experimental-vm-modules npx jest <integration paths>`
- `workdocs/ai/specs/.history/src-boundaries/checks.md:4` — new text: `npx vitest run tests/unit/structure`
- `workdocs/ai/specs/.history/src-boundaries/checks.md:5` — new text: `npx vitest run tests/unit/structure/import-boundaries.test.ts`
- `workdocs/ai/specs/.history/src-boundaries/verification.md:16` — new text: `npx vitest run tests/unit/structure`
- `workdocs/ai/specs/.history/terminal-parity/checks.md:4` — new text: `npx vitest run tests/unit/plugins/terminal tests/unit/structure/terminal-plugin-structure.test.ts tests/unit/shared/settings/workspace-preferences.test.ts`
- `workdocs/ai/specs/.history/terminal-plugin-owned-ui/checks.md:6` — new text: `npx vitest run tests/unit/structure tests/unit/plugins/terminal tests/unit/plugins/plugin-ui-exports.test.ts tests/unit/plugins/model-decoration-metadata.test.ts tests/unit/plugins/with-ai-dependency-edge.test.ts`
- `workdocs/ai/specs/.history/terminal-plugin-owned-ui/evidence/after-gates.txt:27` — new text: `npx vitest run tests/unit/structure tests/unit/plugins/terminal tests/unit/plugins/plugin-ui-exports.test.ts tests/unit/plugins/model-decoration-metadata.test.ts tests/unit/plugins/with-ai-dependency-edge.test.ts`
- `workdocs/ai/specs/.history/usage-accounts/REPORT-A.md:32` — new text: `npx vitest run tests/unit/structure/usage-plugin-structure.test.ts`
- `workdocs/ai/specs/.history/usage-accounts/checks.md:4` — new text: `npx vitest run tests/unit/structure/usage-plugin-structure.test.ts`
- `workdocs/ai/specs/.history/voice-2-local-engines/evidence/review-head-gates.txt:150` — new text: `npx vitest run tests/unit/structure`
- `workdocs/ai/specs/.history/voice-3-settings-screen/checks.md:6` — new text: `npx vitest run tests/unit/structure`
- `workdocs/ai/specs/.history/voice-4-chat-microphone/checks.md:6` — new text: `npx vitest run tests/unit/structure`
- `workdocs/ai/specs/.history/workspace-files-tab-parity/REPORT.md:414` — new text: `npx vitest run tests/unit/frontend/harness-ui/b1-standards.test.ts tests/unit/structure`
- `workdocs/ai/specs/.history/workspace-files-tab-parity/checks.md:9` — new text: `npx vitest run tests/unit/frontend/harness-ui/b1-standards.test.ts tests/unit/structure`
- `workdocs/ai/specs/features/.history/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/REPORT.md:42` — new text: `npx vitest run tests/unit/frontend/harness-ui tests/unit/structure`
- `workdocs/ai/specs/features/.history/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/REPORT.md:98` — new text: `npx vitest run tests/unit/frontend/harness-ui tests/unit/structure`
- `workdocs/ai/specs/features/.history/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/REPORT.md:145` — new text: `npx vitest run tests/unit/frontend/harness-ui tests/unit/structure`
- `workdocs/ai/specs/features/.history/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/REPORT.md:206` — new text: `npx vitest run tests/unit/frontend/harness-ui tests/unit/structure`
- `workdocs/ai/specs/features/.history/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/REPORT.md:226` — new text: `npx vitest run tests/unit/frontend/harness-ui tests/unit/structure`
- `workdocs/ai/specs/features/.history/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/evidence/BASELINE.md:11` — new text: `npx vitest run tests/unit/frontend/harness-ui tests/unit/structure`
- `workdocs/ai/specs/features/.history/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/evidence/REVIEW-NOTES.md:62` — new text: `npx vitest run tests/unit/frontend/harness-ui tests/unit/structure`
- `workdocs/ai/specs/features/.history/group-5-file-components-and-test-setup/REPORT.md:360` — new text: `npx vitest run tests/unit/frontend/harness-ui/file-preview-markdown.test.ts tests/unit/frontend/harness-ui/at-file-migration.test.ts tests/unit/structure/integration-setup.test.ts`
- `workdocs/ai/specs/features/.history/group-5-file-components-and-test-setup/checks.md:4` — new text: `npx vitest run tests/unit/frontend/harness-ui/file-preview-markdown.test.ts tests/unit/frontend/harness-ui/at-file-migration.test.ts tests/unit/structure/integration-setup.test.ts`
- `workdocs/ai/specs/features/.history/group-6-tooling-and-docs-stability/REPORT.md:205` — new text: `npx vitest run tests/unit/structure/frontend-tooling-config.test.ts tests/unit/structure/agents-module-map.test.ts`
- `workdocs/ai/specs/features/.history/group-6-tooling-and-docs-stability/REPORT.md:237` — new text: `npx vitest run tests/unit/structure/frontend-tooling-config.test.ts tests/unit/structure/agents-module-map.test.ts`
- `workdocs/ai/specs/features/.history/group-6-tooling-and-docs-stability/checks.md:4` — new text: `npx vitest run tests/unit/structure/frontend-tooling-config.test.ts tests/unit/structure/agents-module-map.test.ts`
- `workdocs/ai/specs/features/TICKET-22-12-2026-01-ng-packagr-build-of-the-terminal-plugin/checks.md:4` — new text: `npx vitest run tests/unit/structure tests/unit/plugins/plugin-ui-exports.test.ts`
- `workdocs/ai/tasks/.history/BUG-17-12-2026-01-dev-launcher-ignores-cors-origins-from-t/REPORT.md:45` — new text: `npx vitest run tests/unit/structure/src-boundaries.structure.test.ts`
- `workdocs/ai/tasks/.history/BUG-17-12-2026-01-dev-launcher-ignores-cors-origins-from-t/REVIEWER-PROMPT.md:64` — new text: `npx vitest run tests/unit/structure/src-boundaries.structure.test.ts`
- `workdocs/ai/tasks/.history/BUG-17-12-2026-03-structure-test-walks-node-modules-under/REPORT.md:35` — new text: `npx vitest run tests/unit/structure/src-boundaries.structure.test.ts`
- `workdocs/ai/tasks/.history/BUG-17-12-2026-03-structure-test-walks-node-modules-under/REVIEWER-PROMPT.md:39` — new text: `npx vitest run tests/unit/structure/src-boundaries.structure.test.ts`
- `workdocs/ai/tasks/.history/BUG-17-12-2026-03-structure-test-walks-node-modules-under/REVIEWER-PROMPT.md:51` — new text: `npx vitest run tests/unit/structure/src-boundaries.structure.test.ts`
- `workdocs/ai/tasks/.history/BUG-17-12-2026-03-structure-test-walks-node-modules-under/evidence/REPRO.md:9` — new text: `npx vitest run tests/unit/structure/src-boundaries.structure.test.ts`
- `workdocs/ai/tasks/.history/BUG-22-12-2026-11-src-ui-specs-fail-once-included-in-the-f/REPORT.md:60` — new text: `npx vitest run tests/unit/frontend tests/unit/structure`
- `workdocs/ai/tasks/.history/TICKET-20-12-2026-04-src-ui-specs-not-compiled-by-frontend-te/REPORT.md:57` — new text: `npx vitest run tests/unit/frontend tests/unit/structure`
- `workdocs/ai/tasks/.history/voice-plugin/REVIEW-2.md:22` — new text: `npx vitest run tests/unit/structure/voice-plugin-structure.test.ts tests/unit/structure/plugin-list.test.ts`
- `workdocs/ai/tasks/.history/voice-plugin/REVIEW-3.md:27` — new text: `npx vitest run tests/unit/structure/voice-plugin-structure.test.ts tests/unit/structure/plugin-list.test.ts`
- `workdocs/ai/tasks/.history/voice-plugin/REVIEW.md:29` — new text: `npx vitest run tests/unit/structure/voice-plugin-structure.test.ts tests/unit/structure/plugin-list.test.ts`

## 7. Time before and after

- Structure + frontend baseline (Jest): `Time: 5.03 s` for 81 suites / 691 tests.
- Structure + frontend after (Vitest, final commit): 81 files / 691 tests, wall `real 0m6.143s` (includes Vitest/npx startup); the same 82-file set with the partition test reported Vitest duration 4.95 s.
- Full `test:unit`: T2 baseline 123.8 s sequential (Jest 99.9 s + Vitest 25.3 s). Final: Jest remaining 70.21 s + Vitest 25.79 s ≈ 96.0 s sequential for the same combined suites, with 691 tests moved off Jest.

## 8. Obstacles for the integration step

- Jest still owns `tests/unit/plugins/gen-ui`, `tests/integration`, `tests/parity`, plugin-workspace `tests/*`, and the Angular specs `src/frontend/src/**/*.spec.ts`. The Jest dynamic ignore list in `jest.config.cjs` only scans `tests/unit`; when integration files convert, `convertedToVitest` scope and `package.json` scripts (`test:integration`, `test:all`, `test:cli`, `coverage`) must move with them.
- `tsconfig.vitest.json` now typechecks converted structure/frontend tests: 36 new diagnostics (129 fewer than the 114 raw additions after adding `vitest/globals`), all pre-existing typing looseness in fixtures/frontend aliases (`@harness/ui`, `@decaf-ts/harness-core/ui/slots`, `Model.uiIsHidden/uiElementOf/uiPropertiesOf`) and not assertion changes. Full list in section 10.
- `tests/unit/frontend/support.ts` and `pipeline-support.ts` have no importer in the current tree; they were converted (`vi.fn`, `Mock`) because they sit in the converted folder. Decide whether to delete them with the next step.
- `zone.js` isolation proven for the default forks pool with `isolate: true`. If the integration step switches pools (`threads`), disables isolation, or adds a shared setup importing `zone.js`, re-run the probe: `src/frontend/src/**/*.spec.ts` import `zone.js` through the Angular test setup.
- `@decaf-ts/for-testing`'s Vitest adapter still needs `globals: true` (T2 obstacle); `at-file-utils.test.ts` also depends on the globals for the imported `src/ui/files/utils.spec.ts`.
- The two Jest jsdom environment wrappers were removed; `jsdom` (28.1.0) is installed and `@vitest-environment jsdom` works for `sanitize.test.ts`. If an integration suite needs `eventsource-parser` streaming globals under jsdom, add a small custom Vitest environment (`ReadableStream`/`WritableStream`/`TransformStream`/`TextEncoder`/`TextDecoder`) rather than reviving the Jest `TestEnvironment` class.
- `workdocs/ai` still carries the old Jest commands listed in section 6; tracked docs outside `workdocs/ai` were updated except the doc under `src/ui/agent/UNUSED.md` (flagged decision below).
- Full-suite Jest time is still dominated by remaining Jest suites; coverage (`coverage` script) and `.github/workflows/jest-coverage.yaml` remain Jest-only from T2.

## 9. Decisions flagged for review

- DECISION FLAGGED FOR REVIEW: used Vitest's built-in `@vitest-environment jsdom` and deleted the Jest `jsdom.environment.cjs` / `jsdom-web-streams.environment.cjs` wrappers vs porting them to custom Vitest environments — `sanitize.test.ts` passed under jsdom (`DOMParser`), grep found no other reference, and no install was needed; a future streaming jsdom suite can add a tiny Vitest environment.
- DECISION FLAGGED FOR REVIEW: added `vitest/globals` to `tsconfig.vitest.json` `types` vs leaving 78 `Cannot find name describe/it/expect` diagnostics from `src/ui/files/utils.spec.ts` — matches runtime `globals: true`; reduced new diagnostics from 114 to 36 and changed zero baseline diagnostics.
- DECISION FLAGGED FOR REVIEW: added `vitest.config.ts` to the config-reading guards (`src-boundaries` C18, `slots-entry`, `genui-plugin-shape` GU37) vs checking only `jest.config.cjs` — the resolver config moved/is now used for unit tests, so the same protection applies to the new config; no assertion loosened.
- DECISION FLAGGED FOR REVIEW: `test-runner-partition.test.ts` imports `vitest.config.ts` and uses `node:path.matchesGlob` over its include/exclude vs parsing the config text — removes the duplicated folder list and reads the same object Vitest uses; no test name or assertion removed.
- DECISION FLAGGED FOR REVIEW: `at-file-utils.test.ts` imports `vitest` globals with an `eslint-disable-next-line @typescript-eslint/no-unused-vars` vs editing `src/ui/files/utils.spec.ts` or weakening the partition import rule — `src` must not change and the partition guard requires a `from "vitest"` import in every Vitest-selected file.
- DECISION FLAGGED FOR REVIEW: updated `src/ui/agent/UNUSED.md` (a documentation file under `src`) vs leaving it untouched because item 2 says no `src` changes — item 6 explicitly asks to update every tracked document outside `workdocs/ai`; only a Markdown command changed, no source code.
- DECISION FLAGGED FOR REVIEW: `support.ts`/`pipeline-support.ts` converted in place even though no current test imports them vs deleting them — task says convert the folders with their support files; deletion can follow in the integration/cleanup step if the owner confirms they are dead.

## 10. Gates (final commit, clean tree)

- `npm run test:unit` (both runners; known baseline failures remain): exit 1
```text
Jest:
Test Suites: 1 failed, 87 passed, 88 total
Tests:       1 failed, 6 skipped, 1176 passed, 1183 total
Time:        70.21 s

Vitest:
 Test Files  1 failed | 436 passed | 2 skipped (439)
      Tests  3 failed | 3169 passed | 1 expected fail | 5 skipped (3178)
   Duration  25.79s (transform 104.71s, setup 12.64s, import 365.30s, tests 252.30s, environment 619ms)
```
  Against baselines: Jest remaining failures = 1 known (`chart-presets` GU32); Vitest failures = 3 known (`creator-scaffold`); the 2 skipped files / 5 skipped tests and 1 expected fail match T2; all 81 converted files / 691 tests pass.

- `npx eslint . --ignore-pattern 'angular-lib/**'`: exit 0 (via local binary `./node_modules/.bin/eslint` and `npx --no-install eslint`; no output). Note: bare `npx eslint` in this shell was intercepted by the `rtk` proxy and printed 403 errors from ignored build output (`lib/`, `.storybook`); the ESLint binary on changed files and `npx --no-install eslint .` both report exit 0.

- `npx tsc -p tsconfig.json --noEmit`: exit 0 (`TypeScript: No errors found`).

- `npx tsc -p tsconfig.vitest.json --noEmit`: exit 2, 252 diagnostics = 216 known from T2 + 36 new (files now included by removing the structure/frontend excludes). Every new diagnostic:
```text
src/frontend/src/app/services/harness-api.client.ts(26,8): error TS2307: Cannot find module '@harness/ui' or its corresponding type declarations.
src/frontend/src/app/services/harness-api.client.ts(8,8): error TS2307: Cannot find module '@harness/ui' or its corresponding type declarations.
src/frontend/src/app/services/harness-recovery.contract.ts(15,48): error TS2307: Cannot find module '@harness/ui' or its corresponding type declarations.
tests/unit/frontend/gen-ui/genui-contract.test.ts(118,27): error TS2345: Argument of type 'unknown' is not assignable to parameter of type 'Record<string, unknown>'.
tests/unit/frontend/gen-ui/genui-contract.test.ts(119,27): error TS2345: Argument of type 'unknown' is not assignable to parameter of type 'Record<string, unknown>'.
tests/unit/frontend/gen-ui/schedule-data.test.ts(358,35): error TS2345: Argument of type 'unknown' is not assignable to parameter of type 'Record<string, unknown>'.
tests/unit/frontend/pipeline-support.ts(11,38): error TS2307: Cannot find module '../../../src/frontend/src/app/plugins/contribution-registry' or its corresponding type declarations.
tests/unit/frontend/pipeline-support.ts(12,37): error TS2307: Cannot find module '../../../src/frontend/src/app/plugins/plugin-asset-resolver' or its corresponding type declarations.
tests/unit/frontend/pipeline-support.ts(13,35): error TS2307: Cannot find module '../../../src/frontend/src/app/plugins/plugin-i18n.service' or its corresponding type declarations.
tests/unit/frontend/pipeline-support.ts(14,30): error TS2307: Cannot find module '../../../src/frontend/src/app/plugins/theme.service' or its corresponding type declarations.
tests/unit/frontend/primitives/field-projection.test.ts(104,18): error TS2339: Property 'uiIsHidden' does not exist on type 'typeof Model'.
tests/unit/frontend/primitives/field-projection.test.ts(105,18): error TS2339: Property 'uiIsHidden' does not exist on type 'typeof Model'.
tests/unit/frontend/primitives/field-projection.test.ts(108,16): error TS7006: Parameter 'property' implicitly has an 'any' type.
tests/unit/frontend/primitives/field-projection.test.ts(108,36): error TS2339: Property 'uiIsHidden' does not exist on type 'typeof Model'.
tests/unit/frontend/primitives/field-projection.test.ts(109,13): error TS7006: Parameter 'property' implicitly has an 'any' type.
tests/unit/frontend/primitives/field-projection.test.ts(112,18): error TS2339: Property 'uiElementOf' does not exist on type 'typeof Model'.
tests/unit/frontend/primitives/field-projection.test.ts(116,14): error TS7006: Parameter 'left' implicitly has an 'any' type.
tests/unit/frontend/primitives/field-projection.test.ts(116,20): error TS7006: Parameter 'right' implicitly has an 'any' type.
tests/unit/frontend/primitives/field-projection.test.ts(117,13): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/primitives/field-projection.test.ts(124,32): error TS7006: Parameter 'property' implicitly has an 'any' type.
tests/unit/frontend/primitives/field-projection.test.ts(124,52): error TS2339: Property 'uiIsHidden' does not exist on type 'typeof Model'.
tests/unit/frontend/primitives/field-projection.test.ts(99,28): error TS2339: Property 'uiPropertiesOf' does not exist on type 'typeof Model'.
tests/unit/frontend/slots/slot-registry-parity.test.ts(116,45): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(121,45): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(138,48): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(14,8): error TS2307: Cannot find module '@decaf-ts/harness-core/ui/slots' or its corresponding type declarations.
tests/unit/frontend/slots/slot-registry-parity.test.ts(160,48): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(165,48): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(195,49): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(197,52): error TS7006: Parameter 'node' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(233,14): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(6,8): error TS2307: Cannot find module '@decaf-ts/harness-core/ui/slots' or its corresponding type declarations.
tests/unit/frontend/slots/slot-registry-parity.test.ts(91,42): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/slots/slot-registry-parity.test.ts(98,43): error TS7006: Parameter 'entry' implicitly has an 'any' type.
tests/unit/frontend/support.ts(13,8): error TS2307: Cannot find module '../../../src/frontend/src/app/plugins/plugin-module-loader' or its corresponding type declarations.
tests/unit/frontend/support.ts(14,38): error TS2307: Cannot find module '../../../src/frontend/src/app/plugins/contribution-registry' or its corresponding type declarations.
```

## Tokens

- planner: not available
- implementer: not available

## Documented symbols

No product source or public exported symbol changed; no new public API comment added. Updated test/config comments: `tests/unit/frontend/gen-ui/sanitize.test.ts` environment docblock, `tests/unit/frontend/harness-ui/at-file-utils.test.ts` header, `tests/unit/frontend/agent/skill-row-model.test.ts`, `tests/unit/frontend/agent/reference-tokens.test.ts`, `tests/unit/frontend/primitives/field-projection.test.ts`, `tests/unit/test-runner-partition.test.ts`, `vitest.config.ts`.

STATUS: DONE
