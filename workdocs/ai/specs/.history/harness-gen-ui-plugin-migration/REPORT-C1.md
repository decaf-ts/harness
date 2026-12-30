# Run C1 report: checks.md and slice S9

## Commits

- `4aed822f` `DECAF-895 refactor(core): move the slots into the core plugin` (66 files, branch `tmp/genui-slots-core`, not pushed)

## What changed and why

- `checks.md` written beside `plan.md`: criteria 6 to 51, 46 checks. Gate: `validate_checks: 0 error(s), 1 warning(s)` (C38 lone `grep` proof names no selector).
- S9: `git mv src/ui/slots` to `plugins/core/src/ui/slots/`, outlet to `plugins/core/src/ui/components/slot-outlet/`, entry `@decaf-ts/harness-core/ui/slots`, alias `@harness/slots` removed from 3 `tsconfig` files and `jest.config.cjs`, outlet renamed by door 8.
- Imports updated in the application, the layouts of the plugins and the specs. In `plugins/voice` only the two import lines.
- `tests/unit/structure/plugin-rules.ts`: the screen regex names the new entry instead of `@harness/slots`; its fixtures follow.
- `tests/unit/structure/settings-layouts.test.ts`: path of the contract file.
- New `tests/unit/structure/slots-entry.test.ts` (proofs of C44 to C47, C50, C51).
- Documents of criterion 51, plus `PARITY.md`, root `README.md`, `workdocs/4-Description.md`, `5-HowToUse.md`, `user-guide.md`, `INVENTORY.md`, the two slot READMEs.
- Removed `src/ui/slots/ng-package.json` (ng-packagr entry of the library, unused here).

## Documented symbols

`HarnessPageModel` (summary of its new `@uilayout`); module tags of the moved files (`harness-core/ui/slots/*`, `harness-core/ui/components/slot-outlet/*`); `DcfHarnessSlotOutletComponent`, `harnessSlotOutletTheme`, `IHarnessSlotOutletTheme` (renamed in their comments); `slots-entry.test.ts` header.

## Decisions flagged

- DECISION FLAGGED FOR REVIEW: `HarnessPageModel` gains `@uilayout('ngx-decaf-section', 1)` and `@model()` vs exempting the slot base classes in the structure rule - the move puts the class under the rules, which asked for both; loosening a rule is forbidden. The four page models declare their own `@uilayout`, which wins. A page model without one would now draw with one column instead of failing.
- DECISION FLAGGED FOR REVIEW: `DcfHarnessSlotOutletComponent` is also exported by `@decaf-ts/harness-core/ui` vs only by `/ui/slots` - rule `public-api` demands the export of every component of a plugin. The application still reads `/ui/slots`.
- DECISION FLAGGED FOR REVIEW: theme renamed `harnessSlotOutletTheme` / `IHarnessSlotOutletTheme` vs keeping the names - criterion 45 says the theme is renamed; names follow the other core themes. The hook class `dcf-slot-outlet` and the `uid` prefix stay: the existing spec asserts them.
- DECISION FLAGGED FOR REVIEW: `check_commit.py` of spec-lean refuses the header (`DECAF-895` before `type(scope)`) - kept the commit format of the repository.
- DECISION FLAGGED FOR REVIEW: `Build:` and lint use `npx eslint . --ignore-pattern 'angular-lib/**'` vs `npm run lint` - the latter is red before any change (`BUG-23-12-2026-18`).
- DECISION FLAGGED FOR REVIEW: tests of S2 to S8 are named `GU<criterion>:` in `checks.md`; their files do not exist yet.

## Commands and results

- `npm run lint` (before): `✖ 7876 problems (7865 errors, 11 warnings)`, all but one warning in `angular-lib/`.
- `npx eslint . --ignore-pattern 'angular-lib/**'` (before and after): `✖ 1 problem (0 errors, 1 warning)`, exit 0.
- `npx tsc -p tsconfig.json --noEmit`, `tsconfig.app.json`, `tsconfig.browser-app.json` (before and after): exit 0.
- `npm --prefix plugins/core run build`, `npm --prefix plugins/gen-ui run build`: exit 0.
- `npx jest --testPathPatterns="structure/|unit/frontend/slots"`: before `Tests: 1 failed, 299 passed, 300 total`; after `Tests: 1 failed, 316 passed, 317 total`.
- `npx jest --findRelatedTests <changed ts>`: `Tests: 143 passed, 143 total`.
- `test:frontend` of the slot, core, page and voice specs: `Test Files 26 passed (26)`, `Tests 169 passed (169)`, `Errors 3 errors` (section spec).
- `npm run test:frontend` whole, at `e43b9275`: `3 failed | 336 passed`, `5 failed | 4255 passed`, 3 errors. At `4aed822f`, first run: `2 failed | 337 passed`, `4 failed | 4256 passed`, 7 errors. Second run: `2 failed | 337 passed`, `4 failed | 4256 passed`, 3 errors.
- `ng build` (development config of `angular.json` default): exit 0, `Initial total | 14.46 MB`.
- Every `run slots` and `run slotsfe` proof line of C44 to C51 found in the output (17 of 17).
- `check_proofs.py`: not run, it covers the whole feature and C6 to C43 are not built.

## Baseline failures

- `usage-plugin-structure.test.ts` C48: `BUG-23-12-2026-19`.
- 3 tests of `harness-path-input` and 1 of `chat-message-editor`: `BUG-23-12-2026-02`.
- Unhandled errors of `section.component.spec.ts`: `BUG-23-12-2026-17`.
- Intermittent, new: `BUG-24-12-2026-03` in `workdocs/ai/artifacts/` of the worktree (not committed).

## Deviations and difficulties

- The baseline of the whole suite was taken after the commit, by a detached checkout of `HEAD~1` in the worktree, then back to the branch.
- `git rm -f` used once, on `ng-package.json` (staged by the `git mv`, content kept in `HEAD`).

## Regression test

Not needed: no bug fixed. `slots-entry.test.ts` is the proof of the new criteria.

## Missing

- S2 to S8 (C6 to C43) not built.
- Independent Verifier of `spec-lean` not dispatched.
- Nothing looked at in a browser (the plan forbids it).

## Tokens

- implementer: not available

STATUS: DONE
