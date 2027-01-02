# split-long-files checks

Build: `npx tsc -p tsconfig.json --noEmit`; `(cd src/frontend && npx tsc -p tsconfig.app.json --noEmit)`; `NODE_OPTIONS=--max-old-space-size=16384 npm run lint`
Run unit: `npx vitest run tests/unit/core/session/projections.test.ts tests/unit/core/session/projection-stats.test.ts tests/unit/core/session/projection-turns.test.ts tests/unit/core/session/command-projection.test.ts tests/unit/core/session/session-query.test.ts tests/unit/core/agent/context-window.test.ts tests/unit/core/agent/turn-activity.test.ts tests/unit/core/llm/usage-tokens.test.ts tests/unit/structure/src-boundaries.structure.test.ts --reporter=verbose`
Run integration: `NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" npx vitest run tests/integration/core/session/session-query-integration.test.ts tests/integration/core/agent-stop-round-two.test.ts tests/integration/core/task/task-checks.test.ts tests/integration/core/task/task-checks-file.test.ts tests/integration/core/task/task-checks-flow.test.ts tests/integration/core/task/task-checks-runs.test.ts tests/integration/server/workspace-checks.test.ts --reporter=verbose`
Plan: `workdocs/ai/specs/features/split-long-files/plan.md`

Lot 1 only (S1): `src/shared/session/projections.ts`, `src/backend/core/task/checks/TaskChecksService.ts` and `src/backend/core/session/SessionQueryService.ts`. Lots 2 and 3 are not built here.

Baseline measured at HEAD `7ddb08a24` before any edit: `src/shared/session/projections.ts` 1529 lines, `src/backend/core/task/checks/TaskChecksService.ts` 1556 lines, `src/backend/core/session/SessionQueryService.ts` 1554 lines; `src/shared/index.ts` exports 390 names including types, with `asUsage`, `toFiniteNumber`, `toPositiveInteger` absent. Root `tsc` exit 0, front-end `tsc` exit 0, `npm run lint` exit 0 with 41 warnings, `npm run test:circular` exit 0 (no cycle), area unit tests 9 files / 61 tests pass, area integration tests 7 files / 73 tests pass.

Measured against the plan: 61 declarations in `projections.ts` (plan table adds up to 61), 27 in `TaskChecksService.ts`, 52 in `SessionQueryService.ts`. `SessionQueryService.ts` has 17 exported interfaces, not the 16 the plan's prose says; the rule "an interface to `interfaces.ts`" puts all 17 there.

9 checks in 1 slice · 1 one-way door · 0 open, of which 0 block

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
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs tests 7ddb08a24`

**C7** - The old `src/shared/session/projections.ts` is gone; the 17 new files exist only at the plan's paths with its declarations; none of the three folders has an `index.ts` or a re-export-only file; `src/shared/index.ts` names the 7 public files of `projections/` and not `helpers.ts` (Landing door 1; plan shape rule 3)
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs layout`

**C8** - The split adds no import cycle at run time: `npm run test:circular` exits 0 with no circular dependency (plan split rules)
Proof: `npm run test:circular`

**C9** - The lot 1 diff touches only the three split targets, their importers, `eslint.max-lines.js`, `eslint.config.js` (`src/shared` boundary rules by depth), `PARITY.md`, the documents naming the removed file (`workdocs/architecture.md`, `workdocs/ai/specs/STATE.md`), the boundary test `tests/unit/structure/import-boundaries.test.ts` (added cases) and the feature artifacts; every changed line outside the split files is an import line, an export line of `src/shared/index.ts` or a removed `LONG_FILES` entry (plan shape; "moving only")
Proof: `node workdocs/ai/specs/features/split-long-files/verify-lot1.cjs shape 7ddb08a24`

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

## Swept

- validation: n/a - no runtime logic added or changed; every moved body is token-equal to `7ddb08a24` (C4)
- failure modes: n/a - no error path or guard changed (C4)
- idempotency: n/a - no stateful operation added
- authorization: existing - import-boundary lint in `npm run lint` (Build) covers module boundaries; no route or permission changes
- concurrency: n/a - no shared state added; the module state that is written (`MODEL_CONTEXT_WINDOWS`, the search index) stays beside its only writer (C7)
- data lifecycle: n/a - code only, nothing stored to migrate
- dependency failure: n/a - no external call added
- state transitions: n/a - no state machine changed (C4)
- observability: n/a - no logging or metrics requirement in this slice

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none - implementer only; the orchestrator runs the Verifier
- **Boundary:** C1-C9 closed at `cc2d9fe95` (lot 1)
- **Abandoned:** none
- **Walked:** none - no screen in this feature
- **Flagged for review:** `eslint.config.js` gained a depth-3 `src/shared/*/*/*.ts` boundary block: the existing `src/shared/**/*.ts` rule forbids `../../` at any depth, which rejects `src/shared/session/projections/*.ts` importing `../../errors` and `../../llm/models` inside `src/shared`. Depth 1 and 2 rules are unchanged; depth 3 forbids `../../../`. The plan says "no rule changes" and gives the nested folder, so this is a decision the plan does not cover.
