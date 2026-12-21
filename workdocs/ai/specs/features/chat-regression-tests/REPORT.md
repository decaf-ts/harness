# chat-regression-tests - report

**Base commit:** 1b41ac1

## Playbook
feature. Route: spec (owner prompt; test configuration plus 19 files, one one-way door in the frontend test build). Source artifact resolved by S1: `workdocs/ai/artifacts/BUG-17-12-2026-05-frontend2-testbed-ng0203-every-component.md`.

## Trace
- Frontend runner: `npm run test:frontend` -> `bin/vite-runner.mjs` -> `ng test harness-client` (`@angular/build:unit-test`, runner config `src/frontend/src/vitest.config.ts`, program `src/frontend/tsconfig.spec.json`, buildTarget defaults to the `@angular-builders/custom-esbuild` build with `esbuild.config.mjs` plugins `keepNames` + `peer-dedup`).
- Jest: `jest.config.cjs` (`testRegex` covers `tests/**` and `src/frontend/src/**/*.spec`; not `src/ui`), reporting helpers `tests/unit/core/tools/support.ts`, RAM pattern `tests/integration/server/session-default-model.test.ts`, WCAG helpers in `tests/unit/frontend/harness-ui/tokens-css.test.ts`.
- Code under test: `src/ui/agent/components/{chat-composer,chat-attachment-preview,chat-attachment-input,chat-model-selector,chat-context-meter,chat-mic-button}`, `src/ui/agent/utils/providerMark.ts`, `src/ui/harness/workspaces/{workspace.service.ts,harness-workspace-approval-selector}`, `src/ui/harness/styles/tokens.css`, `src/shared/session/projections.ts`, `src/core/session/CompactionService.ts`, `src/server/services/SessionsApiService.ts` (`setSettings`, `sendMessage`).

## Data shape
One table: check id (C1-C35) -> test file -> `it` title prefixed with the check id -> the mutation that must turn it red (IMPLEMENTER-PROMPT "Mutation proof"). Proof lines in `checks.md` are those titles.

## Decision
Runner fix, door 1: `build.configurations.test.plugins = ["./esbuild.test.config.mjs"]` (keep-names only) and `test.options.buildTarget = "harness-client:build:test"`. Cause (evidence/infra-07): the unit-test bundle contains `@angular/core` (`core.mjs`, `_debug_node-chunk.mjs`, ...) while `@angular/core/testing` and `@angular/platform-browser/testing` are external, so TestBed and the library components use two copies; `peer-dedup` resolves peer imports from importers outside `src/` to absolute files, which forces them into the bundle. Rejected: a second build target with no plugins (loses `keepNames`); detecting a test build inside `peer-dedup` (no reliable flag). Not proven before dispatch: the scratch-mirror probe was refused; S1's first run is the proof, and a persisting NG0203 returns to the planner.
DECISION FLAGGED FOR REVIEW: door 1 vs a separate target with no plugins - keeps keepNames, smallest change; unproven because the probe was refused.
DECISION FLAGGED FOR REVIEW: no fix-proposals subagent vs dispatching one - the bundle evidence and the bug's own options leave two shapes; cost not justified.
DECISION FLAGGED FOR REVIEW: new `*.regression.spec.ts` files vs repairing the stale specs beside them - repair is out of scope (TICKET-20-12-2026-04); the runner includes exactly this round.
DECISION FLAGGED FOR REVIEW: root-shell spec excluded from discovery and from the test program vs repaired - stale since the sidebar refactor; TICKET-17-12-2026-11 owns it.
DECISION FLAGGED FOR REVIEW: Bypass hover/active contrast composited as alpha p/100 over bg-elevated in sRGB vs extending resolveColor - the tokens are `color-mix(in oklch, c p%, transparent)`; the resolver does not handle `transparent`.
DECISION FLAGGED FOR REVIEW: scoped lint budget of 18 (`evidence/eslint-budget.mjs`) vs `npm run lint` - lint crashes at base (BUG-20-12-2026-02).

## Throughput
- blocking first steps: S1 (runner, NG0203) before any Angular spec; the Jest slices do not depend on it but stay in sequence.
- independent workstreams: n/a - one implementer; S4 and S6 share `workspace.service.regression.spec.ts`, so sequential.
- shared mutable state: `localStorage` key `dcf-harness.chat.model-favorites` and RAM adapter aliases - each test owns and clears its own.
- smallest safe decomposition: 7 slices, one commit each; one implementer because S1 gates every Angular spec and the files overlap.

## Live scenario
The three `Run` lines of `checks.md` (`Run fe`, `Run jest`, `Run tokens`) green at the head, plus `check_proofs.py chat-regression-tests`. Pass predicate: every proof line found; every mutation in `evidence/mutation-C<n>.txt` red.

## Baseline gates (planner, at base)
| Gate | Command | Result |
| --- | --- | --- |
| server typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (2.8 s) |
| frontend typecheck | `cd src/frontend && npx tsc -p tsconfig.app.json --noEmit` | 262 errors, all TS6059; non-TS6059 0 |
| scoped lint | `node workdocs/ai/specs/features/chat-regression-tests/evidence/eslint-budget.mjs` | 18 errors (budget 18) |
| full lint | `npm run lint` | crash: `Cannot find package 'angular-eslint'` (BUG-20-12-2026-02) |
| frontend tests | `npm run test:frontend` | build fails: 13 TS2339 in root-shell spec (3.4 s) |
| touched Jest area | `npx jest tests/unit/core/session/compaction.test.ts tests/integration/server/session-default-model.test.ts tests/unit/frontend/agent` | 4 suites, 42 passed (2.3 s) |
| tokens test | `npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts` | fails to load (ENOENT TOKEN-MAP); with the path fixed 35 pass, 4 fail (C2, C14, C26, C27; BUG-20-12-2026-01) |
Full suite: not run (no shared production code changes in this round).

## Existing specs out of scope (fail for unrelated reasons)
- `src/frontend/src/app/components/shell/root-shell.component.spec.ts` (TS2339; TICKET-17-12-2026-11)
- `src/ui/agent/components/chat-model-selector/chat-model-selector.component.spec.ts`, `chat-composer.component.spec.ts` and the other `src/ui/**/*.spec.ts` (stale or blocked by `axe-core`/`genui-node`; TICKET-20-12-2026-04)
- `tokens-css.test.ts` C2/C14/C26/C27 (BUG-20-12-2026-01)
- `src/frontend/src/app/components/shell/*/*.spec.ts`: result unknown at base (NG0203 in `top.component.spec.ts`); the implementer records them after S1

## Out-of-scope findings filed
- workdocs/ai/artifacts/BUG-20-12-2026-01-tokens-css-test-invariants-stale-after-c.md
- workdocs/ai/artifacts/BUG-20-12-2026-02-npm-run-lint-crashes-missing-angular-esl.md
- workdocs/ai/artifacts/TICKET-20-12-2026-04-src-ui-specs-not-compiled-by-frontend-te.md

## Complexity
6 - 19 new or changed test files across two runners plus one test-build door whose NG0203 fix is reasoned from the bundle dump but not proven before dispatch; no production code; 35 checks, each with a mutation run.

## Regression test
not needed: the deliverable is the regression tests themselves. Instead, every check C5-C35 must be shown to fail against the regression it guards: a named temporary mutation in the working tree (table in IMPLEMENTER-PROMPT "Mutation proof"; most mutations restore the pre-fix shape: F2 radius, F3 token value, F5 send rule, F6 missing model option, F9 signature, F10 label default, `8151303` row guard), output saved to `evidence/mutation-C<n>.txt`, reverted before commit, then green at the head. C1-C4 (runner) are proven by the before runs in `evidence/infra-01..07` and the after runs.

## Open questions for the owner
- Installing `angular-eslint` and `axe-core` (dependency installs are forbidden to the team): owner decision; tracked in BUG-20-12-2026-02 and TICKET-20-12-2026-04.

## Tokens
- planner: not available

## Implementer completion (S1 stopped - BLOCKED)
- BLOCKED: NG0203 persists with door 1. Full output in `evidence/s1-ng0203-after.txt`: both C5/C6 fail with `NG0203: The \`EnvironmentInjector\` token injection failed` at `TestBed.createComponent(DcfChatMicButtonComponent)`.
- Files created/changed (uncommitted, left in the working tree):
  - `src/frontend/esbuild.config.mjs` - `keepNames` exported by name; default export unchanged.
  - `src/frontend/esbuild.test.config.mjs` (new) - default export `[keepNames]`.
  - `src/frontend/angular.json` - `build.configurations.test.plugins = ["./esbuild.test.config.mjs"]`; `test.options.buildTarget = "harness-client:build:test"`, `include`, `exclude`.
  - `src/frontend/tsconfig.spec.json` - vitest globals type, `src/ui` regression spec globs, root-shell exclude.
  - `src/frontend/src/vitest.config.ts` - `test.globals: true`.
  - `src/ui/agent/components/chat-mic-button/chat-mic-button.regression.spec.ts` (new) - C2/C5/C6, globals only, no `vitest` import.
  - `workdocs/ai/specs/features/chat-regression-tests/evidence/s1-ng0203-after.txt` (new) - the failing run.
- Environment note: the worktree's `npm ci` installed `@decaf-ts/for-angular@1.7.2` from the registry (missing `DcfTranslatePipe` and `assets/*`), unlike the main checkout where `node_modules/@decaf-ts/for-angular` is a symlink to the vendored `angular-lib`. Linked `angular-lib` and `node_modules/@decaf-ts/for-angular` in the worktree to the main checkout's read-only `angular-lib` (no dependency install, gitignored paths).
- Gates: none run beyond the mic spec; S2-S7 not started; no commits made.
- Documented symbols: `keepNames` (JSDoc added in `src/frontend/esbuild.config.mjs`); `esbuild.test.config.mjs` module JSDoc.
