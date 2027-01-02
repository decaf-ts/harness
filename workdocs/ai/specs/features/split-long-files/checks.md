# split-long-files checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `NODE_OPTIONS=--max-old-space-size=16384 npm run lint`
Run unit: `npx vitest run tests/unit/core/session/projections.test.ts tests/unit/core/session/projection-stats.test.ts tests/unit/core/session/projection-turns.test.ts tests/unit/core/session/command-projection.test.ts tests/unit/core/session/session-query.test.ts tests/unit/core/agent/context-window.test.ts tests/unit/core/agent/turn-activity.test.ts tests/unit/core/llm/usage-tokens.test.ts tests/unit/structure/src-boundaries.structure.test.ts --reporter=verbose`
Run integration: `NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" npx vitest run tests/integration/core/session/session-query-integration.test.ts tests/integration/core/agent-stop-round-two.test.ts tests/integration/core/task/task-checks.test.ts tests/integration/core/task/task-checks-file.test.ts tests/integration/core/task/task-checks-flow.test.ts tests/integration/core/task/task-checks-runs.test.ts tests/integration/server/workspace-checks.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/split-long-files/plan.md`

Round A: lot 1 (S1) plus the first file of lot 2 and the first two of lot 3: `plugins/gen-ui/src/ui/helpers/types.ts`, `src/backend/core/workflow/WorkflowTriggerService.ts` and `plugins/gen-ui/src/shared/genui/guard.ts`. `src/backend/core/llm/LlmService.ts` and `plugins/core/src/ui/api/types.ts` are queued for the Prompt Studio branch; `src/backend/core/home/harnessHome.ts` is a later round.

Baseline measured at HEAD `7ddb08a24` before any edit: `src/shared/session/projections.ts` 1529 lines, `src/backend/core/task/checks/TaskChecksService.ts` 1556 lines, `src/backend/core/session/SessionQueryService.ts` 1554 lines; `src/shared/index.ts` exports 390 names including types, with `asUsage`, `toFiniteNumber`, `toPositiveInteger` absent. Root `tsc` exit 0, front-end `tsc` exit 0, `npm run lint` exit 0 with 41 warnings, `npm run test:circular` exit 0 (no cycle), area unit tests 9 files / 61 tests pass, area integration tests 7 files / 73 tests pass.

Round A baseline measured at HEAD `4adee4562` before any edit: `plugins/gen-ui/src/ui/helpers/types.ts` 2037 lines, `src/backend/core/workflow/WorkflowTriggerService.ts` 1642 lines, `plugins/gen-ui/src/shared/genui/guard.ts` 2919 lines; exported names 189 in `plugins/gen-ui/src/ui/public-api.ts`, 280 in `plugins/gen-ui/src/shared/index.ts`, 125 in `src/backend/core/workflow/index.ts`; root `tsc` exit 0, front-end `tsc` exit 0, `npm run lint` exit 0 with 41 warnings, `npm run test:circular` exit 0, `tests/unit/plugins/gen-ui` + `tests/unit/core/workflow` 26 files / 368 tests pass (the four-suite area run then hit one ENOENT in `genui-plugin-shape.test.ts` from a `build:plugins` running beside it; it passes once the build ends), workflow integration 22 passed | 1 skipped files / 172 passed | 1 skipped tests, gen-ui server integration 7 files / 12 tests pass, `npm run build:plugins` exit 0, front-end build exit 0.

Measured against the plan: 61 declarations in `projections.ts` (plan table adds up to 61), 27 in `TaskChecksService.ts`, 52 in `SessionQueryService.ts`. `SessionQueryService.ts` has 17 exported interfaces, not the 16 the plan's prose says; the rule "an interface to `interfaces.ts`" puts all 17 there.

21 checks in 2 slices · 1 one-way door · 0 open, of which 0 block

## Checks

### S1 - lot 1

**C1** - `LONG_FILES` in `eslint.max-lines.js` no longer lists `src/shared/session/projections.ts`, `src/backend/core/task/checks/TaskChecksService.ts` or `src/backend/core/session/SessionQueryService.ts`, and `npm run lint` exits 0 (AC 1)
Proof: `node -e "const s=require('fs').readFileSync('eslint.max-lines.js','utf8');for(const p of ['src/shared/session/projections.ts','src/backend/core/task/checks/TaskChecksService.ts','src/backend/core/session/SessionQueryService.ts'])if(s.includes(JSON.stringify(p)))process.exit(1)" && NODE_OPTIONS=--max-old-space-size=16384 npm run lint`

**C2** - The 17 new files and the 2 class files left by lot 1 each have at most 1500 lines (AC 2)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs lines`

**C3** - The 390 names exported by `src/shared/index.ts` at `7ddb08a24`, types included, are the same set, and `asUsage`, `toFiniteNumber` and `toPositiveInteger` are absent (AC 3)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs exports`

**C4** - Every one of the 140 moved declarations has the same body and name as at `7ddb08a24`, but for `export` and formatting (AC 4)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs moved 7ddb08a24`

**C5** - Root `tsc`, front-end `tsc` and the area's unit and integration tests pass at HEAD (AC 5; criterion 4 of the plan)
Proof: run unit | Test Files 9 passed (9)
Proof: run unit | Tests 61 passed (61)
Proof: run integration | Test Files 7 passed (7)
Proof: run integration | Tests 73 passed (73)

**C6** - The 12 test files lot 1 touches differ from `7ddb08a24` only in import paths, with the same cases and assertions (AC 6)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs tests 7ddb08a24 41564b557`

**C7** - The old `src/shared/session/projections.ts` is gone; the 17 new files exist only at the plan's paths with its declarations; none of the three folders has an `index.ts` or a re-export-only file; `src/shared/index.ts` names the 7 public files of `projections/` and not `helpers.ts` (Landing door 1; plan shape rule 3)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs layout`

**C8** - The split adds no import cycle at run time: `npm run test:circular` exits 0 with no circular dependency (plan split rules)
Proof: `npm run test:circular`

**C9** - The lot 1 diff touches only the three split targets, their importers, `eslint.max-lines.js`, `eslint.config.js` (`src/shared` boundary rules by depth), `PARITY.md`, the documents naming the removed file (`workdocs/architecture.md`, `workdocs/ai/specs/STATE.md`), the boundary test `tests/unit/structure/import-boundaries.test.ts` (added cases) and the feature artifacts; every changed line outside the split files is an import line, an export line of `src/shared/index.ts` or a removed `LONG_FILES` entry (plan shape; "moving only")
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs shape 7ddb08a24 41564b557`

### Round A - first files of lot 2 and lot 3

**C10** - `LONG_FILES` in `eslint.max-lines.js` no longer lists `plugins/gen-ui/src/ui/helpers/types.ts`, `src/backend/core/workflow/WorkflowTriggerService.ts` or `plugins/gen-ui/src/shared/genui/guard.ts`, the 25 files of round A have at most 1500 lines, and `npm run lint` exits 0 (AC 1, 2, 10, 15)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs lines && NODE_OPTIONS=--max-old-space-size=16384 npm run lint`

**C11** - The exported names of `plugins/gen-ui/src/ui/public-api.ts` (189), `plugins/gen-ui/src/shared/index.ts` (280) and `src/backend/core/workflow/index.ts` (125) at `4adee4562`, types included, are the same sets, and no new helper is exported (AC 7, 11)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs exports`

**C12** - Every moved declaration of the three files (113 of `helpers/types.ts`, 26 of `WorkflowTriggerService.ts`, 83 of `guard.ts`) has the same body, comments, name and export status as at `4adee4562`, but for `export` and formatting (AC 4, 10, 15)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs moved`

**C13** - The old `helpers/types.ts` and `shared/genui/guard.ts` are gone; the three new folders hold no `index.ts` or re-export-only file; `ui/public-api.ts` names the 10 `helpers/types/` files, gen-ui `shared/index.ts` names the public guard files and no helper, `workflow/index.ts` exports the interfaces and neither constants nor helpers (Landing door 1; plan shape rule 3)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs layout`

**C14** - The 9 test files round A touches differ from `4adee4562` only in import paths and file-path lists, with the same cases and assertions (AC 6, 10, 15)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs tests 4adee4562 27af1c326`

**C15** - `decaf-naming.test.ts` lists every one of the 11 files of `shared/genui/guard/` and no longer the old `guard.ts` (AC 14)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs naming`

**C16** - The round A diff touches only the split targets, their importers, `eslint.max-lines.js`, `PARITY.md`, the 9 test files and the feature artifacts; every changed line outside split files is an import, export, `LONG_FILES` or `PARITY` line (plan shape; "moving only")
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs shape 4adee4562 27af1c326`

**C17** - The queued files `src/backend/core/llm/LlmService.ts` and `plugins/core/src/ui/api/types.ts` are unchanged since `4adee4562` and still in `LONG_FILES` (owner queue)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs queued`

**C18** - The new folders add no runtime import cycle, `helpers/types/` has no runtime import, and `npm run test:circular` exits 0 (AC 16)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-round-a.cjs cycles`
Proof: `npm run test:circular`

**C19** - Root `tsc`, front-end `tsc` and the area unit and integration tests pass at HEAD (AC 5, 10, 15)
Proof: run round-a-unit | Test Files 38 passed (38)
Proof: run round-a-unit | Tests 572 passed (572)
Proof: run round-a-integration | Test Files 29 passed | 1 skipped (30)
Proof: run round-a-integration | Tests 184 passed | 1 skipped (185)

**C20** - `npm run build:plugins` exits 0 (AC 8, 10)
Proof: `npm run build:plugins`

**C21** - The front-end build exits 0 (AC 8, 10)
Proof: `(cd src/frontend && npx ng build)`

### Lot 3 - harnessHome

**C22** - `LONG_FILES` in `eslint.max-lines.js` no longer lists `src/backend/core/home/harnessHome.ts`, the 14 files of `home/` have at most 1500 lines, and `npm run lint` exits 0 (AC 15)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-home.cjs lines && NODE_OPTIONS=--max-old-space-size=16384 npm run lint`

**C23** - The 32 names exported by `src/backend/core/home/index.ts` at `27af1c326`, types included, are the same set, and no private helper or interface is exported (AC 11)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-home.cjs exports`

**C24** - Every one of the 69 moved declarations has the same body, comments, name and export status as at `27af1c326`, but for `export` and formatting; the old `harnessHome.ts` is gone and `home/` holds the plan's files plus `errors.ts` and `locations.ts`, with `index.ts` the only file holding re-exports (AC 15; criterion 4)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-home.cjs moved`
Proof: `node workdocs/ai/specs/features/split-long-files/verify-home.cjs layout`

**C25** - The 5 harness home tests and `child-environment.test.ts` pass with none skipped and change only in import paths and home file lists (AC 12; AC 14)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-home.cjs tests`
Proof: run home | Test Files 6 passed (6)
Proof: run home | Tests 123 passed (123)

**C26** - With a stored choice, a pending copy and a missing folder the start acts as before the split (AC 13)
Proof: run home | Test Files 6 passed (6)
Proof: run home | Tests 123 passed (123)

**C27** - The split adds no runtime import cycle: `npm run test:circular` exits 0 and the value imports of `home/` are acyclic, with type-only modules imported through `import type` (AC 16)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-home.cjs cycles`
Proof: `npm run test:circular`

**C28** - The lot 3 diff touches only the split target, its importers (import lines and the child-process path text in `folders.test.ts`), `eslint.max-lines.js`, `PARITY.md`, the test files above and the feature artifacts; every changed line outside the split files is an import line, an export line, a home path or a removed `LONG_FILES` entry (plan shape; "moving only")
Proof: `node workdocs/ai/specs/features/split-long-files/verify-home.cjs shape 27af1c326 586f0f229`

Run home: `NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" npx vitest run tests/unit/core/home/harness-home.test.ts tests/unit/core/home/harness-home-fix2.test.ts tests/unit/cli/config-home.test.ts tests/integration/server/folders.test.ts tests/integration/server/sandbox-protected-home.test.ts tests/unit/structure/child-environment.test.ts --reporter=dot`

Run round-a-unit: `npx vitest run tests/unit/plugins/gen-ui tests/unit/frontend/gen-ui tests/unit/core/workflow tests/unit/server/workflow-triggers.test.ts tests/unit/structure/plugin-structure.test.ts tests/unit/structure/settings-layouts.test.ts --reporter=dot`
Run round-a-integration: `NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" npx vitest run tests/integration/core/workflow tests/integration/server/workflow-triggers.test.ts tests/integration/server/genui-actions-assets.test.ts tests/integration/server/genui-engines-first-use.test.ts tests/integration/server/genui-fence-feedback.test.ts tests/integration/server/genui-plugin-boot.test.ts tests/integration/server/genui-plugin-default.test.ts tests/integration/server/genui-plugin-inactive.test.ts tests/integration/server/genui-plugin-v2.test.ts --reporter=dot`

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| `src/shared/index.ts` export names (390) | table-driven over all 390 names C3 | - |
| declarations moved out of `projections.ts` (61) | table-driven over all 61, C4 and C7 | - |
| declarations moved out of `TaskChecksService.ts` (27) | table-driven over all 27, C4 and C7 | - |
| declarations moved out of `SessionQueryService.ts` (52) | table-driven over all 52, C4 and C7 | - |
| files of lot 1 bounded to 1500 lines (19) | table-driven over all 19, C2 | - |
| package entry names (3) | `@decaf-ts/harness/shared` C3 · `TaskChecksService` module C4 · `SessionQueryService` module C4 | - |
| public files of `projections/` exported by the shared index (7) | `constants` C7 · `types` C7 · `interfaces` C7 · `tokens` C7 · `stats` C7 · `turns` C7 · `commands` C7 | - |
| private helpers of `projections/helpers.ts` kept out (3) | `asUsage` C3 · `toFiniteNumber` C3 · `toPositiveInteger` C3 | - |
| `LONG_FILES` lines removed (3) | `src/shared/session/projections.ts` C1 · `src/backend/core/task/checks/TaskChecksService.ts` C1 · `src/backend/core/session/SessionQueryService.ts` C1 | - |
| Landing door 1: no `index.ts`, no re-export file (3 folders) | `projections/` C7 · `checks/` C7 · `query/` C7 | - |
| test files changed in import paths only (12) | `command-projection.test.ts` C6 · `projection-stats.test.ts` C6 · `projection-turns.test.ts` C6 · `projections.test.ts` C6 · `session-query.test.ts` C6 · `context-window.test.ts` C6 · `turn-activity.test.ts` C6 · `usage-tokens.test.ts` C6 · `session-query-integration.test.ts` C6 · `agent-stop-round-two.test.ts` C6 · `pull-request-support.ts` C6 · `task-checks-flow.test.ts` C6 | - |
| documents naming the removed file (3) | `PARITY.md` C9 · `workdocs/architecture.md` C9 · `workdocs/ai/specs/STATE.md` C9 | - |
| area test runs (2) | `unit` C5 · `integration` C5 | - |
| criteria AC 1-6 (6) | AC 1 C1 · AC 2 C2 · AC 3 C3 · AC 4 C4 · AC 5 C5 · AC 6 C6 | - |
| round A files bounded to 1500 lines (25) | table-driven over all 25, C10 | - |
| LONG_FILES lines removed in round A (3) | `plugins/gen-ui/src/ui/helpers/types.ts` C10 · `src/backend/core/workflow/WorkflowTriggerService.ts` C10 · `plugins/gen-ui/src/shared/genui/guard.ts` C10 | - |
| round A public entry names (3) | gen-ui ui `public-api.ts` C11 · gen-ui `shared/index.ts` C11 · `workflow/index.ts` C11 | - |
| round A moved declarations (222) | table-driven over all 222 (113 `helpers/types.ts`, 26 `WorkflowTriggerService.ts`, 83 `guard.ts`), C12 | - |
| round A new folders (3) | `helpers/types/` C13 · `trigger-service/` C13 · `guard/` C13 | - |
| round A test files changed in import paths or path lists (9) | `genui-contract.test.ts` C14 · `schedule-data.test.ts` C14 · `additive-kinds.test.ts` C14 · `chart-presets.test.ts` C14 · `decaf-naming.test.ts` C14 · `guard.test.ts` C14 · `security-invariants.test.ts` C14 · `story-sessions.test.ts` C14 · `visual-kind.test.ts` C14 | - |
| guard files listed by decaf-naming (11) | table-driven over all 11 files of `guard/` C15 | - |
| queued files left untouched (2) | `LlmService.ts` C17 · `plugins/core/src/ui/api/types.ts` C17 | - |
| runtime cycle check of the new folders (3) | `helpers/types/` C18 · `trigger-service/` C18 · `guard/` C18 | - |
| round A area test runs (2) | unit C19 · integration C19 | - |
| round A builds (2) | `build:plugins` C20 · front-end build C21 | - |
| round A criteria (11) | AC 2 C10 · AC 4 C12 · AC 5 C19 · AC 6 C14 · AC 7 C11 · AC 8 C20 · AC 10 C10 · AC 11 C11 · AC 14 C15 · AC 15 C19 · AC 16 C18 | - |
| files of lot 3 bounded to 1500 lines (14) | table-driven over all 14, C22 | - |
| LONG_FILES lines removed in lot 3 (1) | `src/backend/core/home/harnessHome.ts` C22 | - |
| home entry names (1) | `home/index.ts` C23 | - |
| private declarations kept out of `home/index.ts` (49) | table-driven over all 49, C23 | - |
| lot 3 moved declarations (69) | table-driven over all 69, C24 | - |
| lot 3 new folder files (12) | `constants.ts` C24 · `types.ts` C24 · `interfaces.ts` C24 · `context.ts` C24 · `record.ts` C24 · `lease.ts` C24 · `validate.ts` C24 · `copy.ts` C24 · `state.ts` C24 · `start.ts` C24 · `choose.ts` C24 · `index.ts` C24 | - |
| harness home tests changed in import paths (5) | `harness-home.test.ts` C25 · `harness-home-fix2.test.ts` C25 · `config-home.test.ts` C25 · `folders.test.ts` C25 · `sandbox-protected-home.test.ts` C25 | - |
| lockOwner functions named by `child-environment.test.ts` (3) | `endedBeforeReboot` C25 · `newLockOwner` C25 · `ownerState` C25 | - |
| runtime cycle check of `home/` (1) | `home/` C27 | - |
| harness home tests (5) | `harness-home.test.ts` C25 · `harness-home-fix2.test.ts` C25 · `config-home.test.ts` C25 · `folders.test.ts` C25 · `sandbox-protected-home.test.ts` C25 | - |
| lot 3 criteria (6) | AC 11 C23 · AC 12 C25 · AC 13 C26 · AC 14 C25 · AC 15 C22 · AC 16 C27 | - |

## Swept

- validation: n/a - no runtime logic added or changed; every moved body is token-equal to its base (lot 1: `7ddb08a24` C4; round A: `4adee4562` C12)
- failure modes: n/a - no error path or guard changed (C4)
- idempotency: n/a - no stateful operation added
- authorization: existing - import-boundary lint in `npm run lint` (Build) covers module boundaries; no route or permission changes
- concurrency: n/a - no shared state added; the module state that is written (`MODEL_CONTEXT_WINDOWS`, the search index) stays beside its only writer (C7); round A adds no module state (C13)
- data lifecycle: n/a - code only, nothing stored to migrate
- dependency failure: n/a - no external call added
- state transitions: n/a - no state machine changed (C4)
- observability: n/a - no logging or metrics requirement in this slice

## Handoff

- **Settled mid-build:** C6 and C9 proofs pin the lot 1 range tip to `41564b557` (the head lot 1 proofs were recorded at) so they keep proving the lot 1 commits after later `master` commits (access-tokens, round A) touch tests and add files; the claim is unchanged. C28 pins the lot 3 range tip to `586f0f229` (the head the lot 3 checks and proofs were recorded at, as lot 1 and round A did): the later documentation commit `f9a5034e0` points `AGENTS.md`, `README.md` and `.gitignore` at the split home files and is outside the lot 3 shape; the claim is unchanged. `WorkflowTriggerService.ts` has 9 top-level helper functions (the plan's prose said 8) and 25 moved declarations, all moved to `trigger-service/helpers.ts`. `helpers/types.ts` declarations the plan's buckets did not name (popover, stat, json, diff, breadcrumb) went to `content.ts`/`layout.ts`/`data.ts` by domain; every file is under 1500 lines.
- **Dispatched:** none - implementer only; the orchestrator runs the Verifier
- **Boundary:** C1-C9 closed at `cc2d9fe95` (lot 1)
- **Abandoned:** none
- **Walked:** none - no screen in this feature
- **Flagged for review:** `eslint.config.js` gained a depth-3 `src/shared/*/*/*.ts` boundary block: the existing `src/shared/**/*.ts` rule forbids `../../` at any depth, which rejects `src/shared/session/projections/*.ts` importing `../../errors` and `../../llm/models` inside `src/shared`. Depth 1 and 2 rules are unchanged; depth 3 forbids `../../../`. The plan says "no rule changes" and gives the nested folder, so this is a decision the plan does not cover. Also in round A: the plan's rule "a constant to `constants.ts`" meets its table giving `guard/constants.ts` only `GENUI_NODE_TYPES` and `PROGRESS_VALUE_ERROR`; `DECLARED_NODE_PATH_RE` is private to `process.ts` beside its only user and stays there.
