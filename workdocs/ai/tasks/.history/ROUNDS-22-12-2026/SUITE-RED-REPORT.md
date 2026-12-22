# Suite red report — 980b64eb full-suite clone

| Test | Cause | Commit that caused it | Fix | Proof |
| --- | --- | --- | --- | --- |
| `tests/integration/server/creator-plugin-boot.test.ts` STEP 2 | Test did not isolate `HOME`; `~/.agents/skills` leaked 7 machine skills into the creator catalog (12 vs 5). | `8ae1097c` | Isolate `HOME` to the suite temp home; restore in `afterAll`. | Pass (clone `cecd14ee`). |
| `tests/integration/server/files-plugin-boot.test.ts` STEP 2 | Same `HOME` leak loaded machine skills and added an initial skill-catalog `user` message (3 user messages; asserted index shifted). | `8ae1097c` + `b73f3ddd` catalog publish | Isolate `HOME`; empty complete catalog skips the message, keeping 2 user messages and all assertions. | Pass (clone `cecd14ee`). |
| `tests/integration/server/workflow-skills-completeness.test.ts` STEP 1 | Same `HOME` leak included the 7 machine skills in the catalog (75 vs 68). | `8ae1097c` | Isolate `HOME` to a temp directory; remove in `afterAll`. | Pass (clone `cecd14ee`). |
| `tests/unit/plugins/board-bundles.test.ts` (projects/workspaces) | Workspaces bundle no longer contributes `workspaces.files` inspectorTab. | `de0cdb8d` | Assert page contribution and empty `inspectorTab`. | Pass. |
| `tests/integration/server/p9v-plugin-contributions-live.test.ts` (two cases) | `PLUG-workspaces-132` expected the removed `workspaces.files` inspectorTab. | `de0cdb8d` | Remove row; update exact counts 123→122 in p9v and `decaf-naming.test.ts`. | Pass (clone `cecd14ee`). |
| `tests/unit/parity/baseline-inventory.test.ts` (bundles) | `commands` bundle added to `web` and `desktop` profiles. | `fb2047e0` | Add `"commands"` to exact expected arrays. | Pass. |
| `tests/integration/server/plugin-add-remove-symmetry.test.ts` STEP 3 | Built-in commands bundle registers 7 command contributions in web profile; baseline no longer empty. | `fb2047e0` | Expect exact 7 `harness.command.*` ids in `byKind.command`, no other buckets. | Pass (clone `cecd14ee`). |
| `tests/integration/server/p9m-catalogue-live.test.ts` P6 | `harness-hooks` and `harness-webhook` added to live plugin inventory; P6 matrix file lacked rows. | `2aa8d720` | Add `hooks` and `webhook` rows to `tests/e2e/phase2-plugin-matrix.e2e.ts`. | Pass (clone `cecd14ee`). |
| `tests/integration/server/p9m-catalogue-live.test.ts` live render | Hooks event handlers and webhook route lacked description metadata, producing placeholder catalogue descriptions. | `04c1b3ac`, `1acf4f7e` (scaffold `2aa8d720`) | `src/plugins/contributions/context.ts` derives real descriptions for unannotated event-handler/route surfaces; unit test added. | Pass (clone `cecd14ee`). |
| `src/frontend/src/app/plugins/terminal-panel.registration.spec.ts` C1 | Right panel now injects `HarnessPreferencesService` and reads `activeWorkspaceId()`/`activeWorkspace()`; spec lacked those mocks. | `35ee4937` | Provide preferences mock and workspace signals. | Pass (2/2). |

Untouched known failure: `tests/integration/core/workflow/workflow-rest-journey.test.ts` (`BUG-22-12-2026-20`).

## Commits

- `af1ac998` DECAF-895 test(isolation): isolate HOME for skill discovery boot suites
- `9d646cfa` DECAF-895 test(ui): provide workspace preferences and context in terminal panel spec
- `0a49dae8` DECAF-895 test(parity): record the built-in commands bundle in profile and catalog baselines
- `c1282099` DECAF-895 test(plugins): drop the removed workspaces.files inspector tab from inventories
- `5e1cb443` DECAF-895 test(e2e): add hooks and webhook plugins to the P6 matrix
- `cecd14ee` DECAF-895 fix(plugins): derive catalogue descriptions for event handlers and routes

## Verification

- Integration clone at `cecd14ee`: 6 suites passed, 17 tests passed.
- Unit: baseline-inventory 23 passed; board-bundles + decaf-naming 15 passed; contribution-surfaces + plugin-detail-catalogue 21 passed.
- Frontend terminal-panel spec: 2 passed.
- `tsc -p tsconfig.json --noEmit`: exit 0; frontend `tsc -p tsconfig.app.json --noEmit`: exit 0; ESLint on changed files: exit 0 (frontend specs ignored by configs).
- Flagged decision: catalogue description fallback in shared `context.ts` vs explicit metadata in off-limits `plugins/hooks` and `plugins/webhook`.

STATUS: DONE
