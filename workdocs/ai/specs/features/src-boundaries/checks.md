# src-boundaries checks

Build: `npx tsc -p tsconfig.json --noEmit`; `npm run lint`
Run structure: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="/tests/unit/structure/" --verbose`
Run boundaries: `NODE_OPTIONS=--experimental-vm-modules npx jest --testPathPatterns="/tests/unit/structure/import-boundaries" --verbose`
Plan: `.specs/features/src-boundaries/plan.md`

30 checks in 7 slices · 4 one-way doors · 0 open, of which 0 block

## Checks

### S1 - `src/shared` exists and is pure

**C1** - `src/shared/index.ts` exports `HarnessError`, `SessionNotFoundError`, `ToolExecutionError`, `LlmServiceError`, `PluginLoadError`, `asHarnessError`, `Session`, `SessionEvent`, `sessionEventTypes`, `deriveMessageFromEvent`, `SessionProjectionFold`, `projectSessionEvents`, `projectSessionStats`, `rebuildSessionProjections`, `llmProvider` (AC 1)
Proof: run structure | ✓ C1

**C2** - `src/core/errors.ts`, `src/core/session/models.ts`, `src/core/session/projections.ts` and `src/core/llm/decorators.ts` do not exist (AC 2)
Proof: run structure | ✓ C2

**C3** - A file in `src/shared/` importing `node:*`, `@nestjs/*`, `@angular/*`, or a relative path that leaves `src/shared/` fails lint, while a decaf import passes (AC 3)
Proof: run boundaries | ✓ C3

**C4** - After `npm run build`, `require("@decaf-ts/harness/shared")` exposes `HarnessError` and exits 0 (AC 4)
Proof: `npm run build && node -e "const m = require('@decaf-ts/harness/shared'); if (typeof m.HarnessError !== 'function') process.exit(1)"`

### S2 - per-folder boundaries enforced by lint

**C5** - A file in `src/core/` importing `src/server`, `src/plugins`, `src/sdk`, `src/acp`, `src/cli`, or an `@decaf-ts/harness-*` package fails lint; `src/shared` and `@decaf-ts/*` pass (AC 5)
Proof: run boundaries | ✓ C5

**C6** - A file in `src/plugins/` importing `src/server`, `src/sdk`, `src/acp` or `src/cli` fails lint; `src/core` and `@decaf-ts/harness-plugin-sdk` pass (AC 6)
Proof: run boundaries | ✓ C6

**C7** - A file in `src/server/` importing `src/sdk`, `src/acp` or `src/cli` fails lint; `src/plugins`, `src/core` and `src/shared` pass (AC 7)
Proof: run boundaries | ✓ C7

**C8** - A file in `src/sdk/` importing `src/acp` or `src/cli` fails lint; `src/server`, `src/core` and `src/shared` pass (AC 8)
Proof: run boundaries | ✓ C8

**C9** - A file in `src/acp/` importing `src/core`, `src/server` or `src/plugins` fails lint; `src/sdk` and `src/shared` pass (AC 9)
Proof: run boundaries | ✓ C9

**C10** - A file in `src/cli/` importing `src/plugins` or `src/core` fails lint; `src/server`, `src/sdk`, `src/acp` and `src/shared` pass (AC 10)
Proof: run boundaries | ✓ C10

**C11** - A file in `frontend/src/` importing `src/core`, `src/plugins`, `src/server`, `src/sdk`, `src/acp`, `src/cli` or an `@decaf-ts/harness-*/backend` entry fails lint; `@decaf-ts/harness/shared` and `@decaf-ts/harness-genui/ui` pass (AC 11)
Proof: run boundaries | ✓ C11

**C12** - `npm run lint` exits 0 at HEAD (AC 12)
Proof: `npm run lint`

**C13** - `src/server/env.ts` does not exist; `src/core/config.ts` exports `env`, `HarnessServerEnvironment`, `resolveToolGuardMode`, `envStringArray`, `expandHomePath`, `resolveHarnessHome`, `resolvePersistenceRoot` and `harnessHomePath` (AC 13)
Proof: run structure | ✓ C13

### S3 - frontend outside the library

**C14** - `src/client/` does not exist; `frontend/angular.json`, `frontend/tsconfig.app.json`, `frontend/src/main.ts` and `frontend/src/app/runtime/` exist; `frontend/src/app/core/` does not (AC 14)
Proof: run structure | ✓ C14

**C15** - `cd frontend && npx tsc -p tsconfig.app.json --noEmit` exits 0 (AC 15)
Proof: `cd frontend && npx tsc -p tsconfig.app.json --noEmit`

**C16** - `cd frontend && npx ng build` writes `dist/client/browser/index.html` (AC 16)
Proof: `cd frontend && (timeout -k 10 180 npx ng build > /tmp/src-boundaries-ng.log 2>&1; grep -q "Application bundle generation complete" /tmp/src-boundaries-ng.log) && test -f ../dist/client/browser/index.html`

**C17** - The `start` script runs the frontend from `frontend/` with `cd frontend && ng serve` (AC 17)
Proof: run structure | ✓ C17

**C18** - The root `tsconfig.json` and `jest.config.cjs` do not cite `src/client` (AC 18)
Proof: run structure | ✓ C18

**C19** - `frontend/package.json` does not exist (AC 19)
Proof: run structure | ✓ C19

### S4 - CLI without the shell app

**C20** - `apps/cli/` and `src/bin/` do not exist; `src/cli/bin.ts` exists (AC 20)
Proof: run structure | ✓ C20

**C21** - After `npm run build`, `node bin/harness.cjs --help` exits 0 (AC 21)
Proof: `npm run build && node bin/harness.cjs --help`

### S5 - test convention

**C22** - `tests/unit/client/` does not exist; Angular unit specs are `*.spec.ts` beside their source under `frontend/src/` (AC 22)
Proof: run structure | ✓ C22

**C23** - Frontend integration tests live in `tests/integration/frontend/` and `tests/integration/client/` does not exist (AC 23)
Proof: run structure | ✓ C23

**C24** - `npm run test:unit` runs the `*.spec.ts` files under `frontend/src/` and the `*.test.ts` files under `tests/unit/` and exits 0 (AC 24)
Proof: `npm run test:unit`

**C25** - No `*.test.ts` or `*.spec.ts` file exists under `src/` (AC 25)
Proof: run structure | ✓ C25

### S6 - reduced public API

**C26** - `src/index.ts` exports only `./shared` (which carries `llmProvider` and its types) and the plugin context types `BundleContext`, `HarnessBundle`, `HarnessPluginManifest`, `PluginStatus`; it does not export `TaskService`, `ProjectService`, `BoardService` or `BoardSourceRegistry` (AC 26)
Proof: run structure | ✓ C26

**C27** - `package.json` `version` is `0.5.0` (AC 27)
Proof: run structure | ✓ C27

**C28** - Every `@example` block under `src/` that imports from `@decaf-ts/harness` names only symbols the root still exports (AC 28)
Proof: run structure | ✓ C28

### S7 - documentation follows

**C29** - `AGENTS.md`, `src/core/AGENTS.md`, `PARITY.md` and `README.md` describe `src/shared` and `frontend/` and cite neither `src/client` nor `src/bin`; `frontend/AGENTS.md` exists (AC 29)
Proof: run structure | ✓ C29

**C30** - No `tests/e2e/*.mjs` file cites `src/client` (AC 30)
Proof: run structure | ✓ C30

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| plan criteria (30) | C1 · C2 · C3 · C4 · C5 · C6 · C7 · C8 · C9 · C10 · C11 · C12 · C13 · C14 · C15 · C16 · C17 · C18 · C19 · C20 · C21 · C22 · C23 · C24 · C25 · C26 · C27 · C28 · C29 · C30 | - |
| landing doors (4) | shared subpath C1, C4 · root API C26, C27, C28 · frontend folder C14, C15, C16, C17, C18, C19 · boundary pattern C3, C5, C6, C7, C8, C9, C10, C11 | - |
| moved modules (4) | errors C1, C2, C4 · session/models C1, C2 · session/projections C1, C2 · llm/decorators C1, C2 | - |
| folder boundary rules (8) | shared C3 · core C5 · plugins C6 · server C7 · sdk C8 · acp C9 · cli C10 · frontend C11 | - |
| startup assemblies (3) | npm start C17 · frontend build C16 · CLI binary C21 | - |
| test layout readers (3) | root tsconfig C18 · jest config C18 · e2e scripts C30 | - |

## Swept

- validation: C3, C5-C11 - every forbidden import is a lint error and every allowed one passes
- failure modes: C15, C16, C21 - the typecheck, Angular build and CLI binary are the failure surfaces of a path move
- idempotency: n/a - only file locations and import specifiers change; re-running the gates is deterministic
- authorization: n/a - no auth surface is touched; the lint rules constrain imports only
- concurrency: n/a - no concurrency or ordering behavior changes
- data lifecycle: n/a - no persisted data changes; models keep table names and fields
- dependency failure: C15, C16, C21 - each build path fails loudly when a moved file or import is missing
- state transitions: n/a - no state machine changes
- observability: n/a - no logging or metrics change

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** C1-C30 implemented and committed at `94b3a5a`; `check_proofs.py`: 32 pass, 0 fail
- **Abandoned:** none
- **Walked:** none - no screen in this feature
