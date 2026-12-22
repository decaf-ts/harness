# BUG-22-12-2026-31 full suite red after the parity specs — report

**Base commit:** `980b64eb` (full suite clone run; work started on `dfad7911`).

## Summary table

| Test | Cause | Commit that caused it | Fix | Proof |
| --- | --- | --- | --- | --- |
| `tests/integration/server/creator-plugin-boot.test.ts` STEP 2 | `defaultSkillRoots` scans `~/.agents/skills`; the test did not isolate `HOME`, so 7 machine `ai-memory-*` skills joined the creator catalog (12 instead of 5). | `8ae1097c` (skills A1 filesystem discovery) | Set `process.env.HOME` to the suite's temp home before boot and restore it in `afterAll`. | Suite passes; catalog is exactly the five creator skills. |
| `tests/integration/server/files-plugin-boot.test.ts` STEP 2 | Same home leak loaded machine skills and the initial skill-catalog user message added a third `user` message before/around the turn; the spec read `userMessages[1]` as the last prompt. | `8ae1097c` (plus the initial catalog publish from `b73f3ddd`) | Isolate `HOME` to a temp directory; with no skills the complete catalog is skipped, so the request keeps exactly the two prompt user messages. No assertion was weakened. | Suite passes with `captured.length === 2` and `userMessages.length === 2`. |
| `tests/integration/server/workflow-skills-completeness.test.ts` STEP 1 | Same home leak: 7 machine `ai-memory-*` skills entered the catalog (75 instead of 68). | `8ae1097c` | Isolate `HOME` to a temp directory and remove it in `afterAll`. | Suite passes; catalog is exactly the 68 workflow skills. |
| `tests/unit/plugins/board-bundles.test.ts` (projects and workspaces) | The workspaces plugin no longer contributes `workspaces.files`; the files tab moved to the files plugin's UI and the dead `inspectorTab` contribution was removed. | `de0cdb8d` (files U1–U7) | Assert the workspaces bundle contributes its page and no `inspectorTab`, still disposing everything. | Suite passes; no stale tab expected. |
| `tests/integration/server/p9v-plugin-contributions-live.test.ts` (two cases) | `PLUG-workspaces-132` expected the removed `workspaces.files` inspectorTab. | `de0cdb8d` | Removed the stale row and updated the exact row-count checks (`123` → `122`) in the p9v suite and `tests/unit/plugins/gen-ui/decaf-naming.test.ts`. | Suite passes; row count matches the fixture. |
| `tests/unit/parity/baseline-inventory.test.ts` (bundles) | The `commands` bundle was added to the `web` and `desktop` profiles. | `fb2047e0` (commands S2) | Added `"commands"` in the exact expected bundle arrays for `web` and `desktop`. | Suite passes. |
| `tests/integration/server/plugin-add-remove-symmetry.test.ts` STEP 3 | The web-profile `commands` bundle registers the 7 built-in command contributions (no plugin owns them), so the post-toggle baseline is no longer empty. | `fb2047e0` | Assert the baseline `byKind` contains only `command` with exactly the 7 `harness.command.*` ids; all other buckets stay empty. | Suite passes. |
| `tests/integration/server/p9m-catalogue-live.test.ts` P6 encapsulation matrix | New `@decaf-ts/harness-hooks` and `@decaf-ts/harness-webhook` packages entered the live plugin inventory; the P6 matrix spec did not list them. | `2aa8d720` (hooks and webhook scaffold) | Added the `hooks` and `webhook` rows to `tests/e2e/phase2-plugin-matrix.e2e.ts` with empty UI contributions, following the backend-only rows. | Suite passes; matrix equals the live inventory. |
| `tests/integration/server/p9m-catalogue-live.test.ts` live render | Hooks lifecycle event handlers and the webhook ingress route were recorded without description metadata, so the catalogue projected the placeholder description. | `04c1b3ac` (hooks bridge registrations), `1acf4f7e` (webhook route), plugins introduced by `2aa8d720` | In `src/plugins/contributions/context.ts`, event-handler and route surfaces now derive a real description from event/mode and method/path when the plugin gives none; explicit metadata still wins. Added a unit test. | Suite passes; every catalogue entry has a non-placeholder description. |
| `src/frontend/src/app/plugins/terminal-panel.registration.spec.ts` C1 | `HarnessRightPanelComponent` now injects `HarnessPreferencesService` and reads `activeWorkspaceId()`/`activeWorkspace()`; the spec's mocks only had `activeSessionId`. | `35ee4937` (files U8 host contract) | Added the `HarnessPreferencesService` mock and the two workspace signals to the spec providers, mirroring the right-panel spec. | Spec passes (2/2). |

Known and untouched: `tests/integration/core/workflow/workflow-rest-journey.test.ts` (BUG-22-12-2026-20).

## What changed and why

- Test isolation: `HOME` is isolated to a temp directory in the three server suites where skill discovery had been reading machine skills, and restored afterwards.
- Inventory updates kept strict: exact bundle lists, exact built-in command ids, exact P9-V row count, exact plugin matrix inventory, removal of the deleted inspector-tab row.
- Frontend spec: complete the workspace/preferences provider mocks the right panel now needs.
- Product fix: the plugin contribution catalogue now guarantees a real description for auto-recorded event handlers and routes even when the plugin omits metadata; plugins/hooks and plugins/webhook were not edited.

## Deviations from the plan

None. The task page's instruction to do the hooks/webhook inventory rows last and not edit `plugins/hooks` or `plugins/webhook` was followed.

## Difficulties

- The main checkout has no `node_modules` links/builds for `harness-hooks`, `harness-webhook` and `harness-open-with`; the integration suites were verified in the provided built clone at commit `cecd14ee` after rebuilding `lib`.
- Root and frontend ESLint configs ignore frontend spec files (reported as warnings); the frontend spec was verified by Vitest and frontend `tsc`.

## Flagged decisions

- `DECISION FLAGGED FOR REVIEW: generic catalogue description fallback in src/plugins/contributions/context.ts vs explicit description metadata in plugins/hooks and plugins/webhook — those two plugins are owned by another in-flight session and are off-limits; the catalogue layer owns the non-placeholder invariant. The fallback writes real event/mode and method/path text, and explicit metadata still takes precedence.`

## Changed files

- `tests/integration/server/creator-plugin-boot.test.ts`
- `tests/integration/server/files-plugin-boot.test.ts`
- `tests/integration/server/workflow-skills-completeness.test.ts`
- `src/frontend/src/app/plugins/terminal-panel.registration.spec.ts`
- `tests/unit/parity/baseline-inventory.test.ts`
- `tests/integration/server/plugin-add-remove-symmetry.test.ts`
- `tests/unit/plugins/board-bundles.test.ts`
- `tests/integration/server/fixtures/p9v-plug-rows.ts`
- `tests/integration/server/p9v-plugin-contributions-live.test.ts`
- `tests/unit/plugins/gen-ui/decaf-naming.test.ts`
- `tests/e2e/phase2-plugin-matrix.e2e.ts`
- `src/plugins/contributions/context.ts`
- `tests/unit/plugins/contribution-surfaces.test.ts`

## Documented symbols

- `createPluginContext` (`src/plugins/contributions/context.ts`): updated the JSDoc summary to state that unannotated event-handler and route surfaces get a derived catalogue description. No new public symbol.

## Proofs (verbatim)

### Before (clone of `980b64eb`, `/tmp/claude-1000/s/495706334736/scratchpad/dry2-logs`)

```
jest.log:84478:    Expected creator catalog count to be 5 and received 12
jest.log:94860:    Expected both user messages are present to be 2 and received 3
jest.log:94862:    Expected file reference injected to be true and received false
jest.log:94864:    Expected duplicate tokens deduplicate to one reference each to be 2 and received 0
jest.log:148148:    @decaf-ts/harness-hooks event-handler:agent/created:emit still has the placeholder description
jest.log:157441:    Expected no pluggable byKind buckets remain to equal {} and received {
jest.log:216169:    Expected workflow catalog count to be 68 and received 75
jest.log:226190:    +     "reason": "catalogue inspectorTab:workspaces.files absent while enabled",
frontend.log:4994:ɵNotFound: NG0201: No provider found for `InjectionToken HARNESS_PREFERENCES_API`. Source: Standalone[HarnessRightPanelComponent2]. Path: _HarnessPreferencesService -> InjectionToken HARNESS_PREFERENCES_API. Find more at https://v21.angular.dev/errors/NG0201
```

`baseline-inventory` diff before the fix carried `+   "commands",` in the `resolveProfile("web").bundles` expectation; `board-bundles` differed on `workspaces.files`; the P6 matrix diff listed `-   "@decaf-ts/harness-hooks"` and `-   "@decaf-ts/harness-webhook"`.

### After

Integration suites in the clone at `cecd14ee` (`NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=12288" ./node_modules/.bin/jest <six suites> --runInBand`):

```
Test Suites: 6 passed, 6 total
Tests:       17 passed, 17 total
Snapshots:   0 total
Time:        49.083 s
```

Unit suites in the main checkout:

```
Test Suites: 1 passed, 1 total
Tests:       23 passed, 23 total
```
```
Test Suites: 2 passed, 2 total
Tests:       15 passed, 15 total
```
```
Test Suites: 2 passed, 2 total
Tests:       21 passed, 21 total
```

Frontend spec (`npm run test:frontend -- src/app/plugins/terminal-panel.registration.spec.ts`):

```
Test Files  1 passed (1)
     Tests  2 passed (2)
```

Gates in the clone at `cecd14ee`:

```
TSC_EXIT=0
FRONTEND_TSC_EXIT=0
ESLINT_EXIT=0
```

## Commits

- `af1ac998` `DECAF-895 test(isolation): isolate HOME for skill discovery boot suites`
- `9d646cfa` `DECAF-895 test(ui): provide workspace preferences and context in terminal panel spec`
- `0a49dae8` `DECAF-895 test(parity): record the built-in commands bundle in profile and catalog baselines`
- `c1282099` `DECAF-895 test(plugins): drop the removed workspaces.files inspector tab from inventories`
- `5e1cb443` `DECAF-895 test(e2e): add hooks and webhook plugins to the P6 matrix`
- `cecd14ee` `DECAF-895 fix(plugins): derive catalogue descriptions for event handlers and routes`

## Tokens

- planner: not available
- implementer: not available
