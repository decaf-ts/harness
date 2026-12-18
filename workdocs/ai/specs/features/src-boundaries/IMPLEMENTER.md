# Implementer prompt: src-boundaries

You implement the approved spec `workdocs/ai/specs/features/src-boundaries/plan.md`
in the `@decaf-ts/harness` repository (`/home/demerson/development/pdm/decaf/harness`),
on branch `refactoring`. `.specs` is a symlink to `workdocs/ai/specs`.

## Before you start

1. Read, in order: the repository `AGENTS.md`, `src/core/AGENTS.md`,
   `src/server/AGENTS.md`, `src/plugins/AGENTS.md`, `src/client/AGENTS.md`, then
   `plan.md` in full. The plan is approved; do not change its criteria, Landing
   doors or Out of scope. A criterion you believe is wrong is a stop-and-ask, not
   an edit.
2. Load the `spec-lean` skill. The plan phase is done. Run the **Checks** phase
   (`references/checks.md`): write `checks.md` beside `plan.md` with one claim and
   one proof per criterion (30 criteria), then
   `python3 ~/.claude/skills/spec-lean/scripts/validate_checks.py src-boundaries --execute`
   must exit 0 before any code change.
3. Background for the decisions (read, do not edit): `___planning/estrutura-proposta.md`,
   `___planning/estrutura-src.md`, `___planning/plugin-structure-contract.md`.
4. Use CodeGraph (`codegraph_explore`) and graphify (`graphify query`) to find
   importers before moving any file; re-run `codegraph index` / `graphify update .`
   after large moves.

## What to build (summary; the plan is authoritative)

1. `src/shared/`: move `src/core/errors.ts`, `src/core/session/models.ts`,
   `src/core/session/projections.ts`, `src/core/llm/decorators.ts` (and the pure
   types they need) into it, with `src/shared/index.ts`. No shims at the old
   paths; update every importer in `src/`, `plugins/*/src`, `tests/`.
   `src/shared` imports no `node:*`, `@nestjs/*`, `@angular/*`.
2. `src/server/env.ts` -> `src/core/config.ts` (same exports). Update importers.
3. `package.json` `exports` gains `./shared` (literal shape in Landing door 1).
4. `src/index.ts` reduced to `./shared` + plugin context types + `llmProvider`;
   version `0.5.0`; fix `@example` doc comments that import removed symbols.
5. Fix boundary violations: `plugins -> server/env` (via step 2), `acp -> core`
   (acp uses only `src/sdk` + `src/shared`; expose what it needs through the sdk),
   `cli -> plugins` (type import in `src/cli/runtime.ts`), `client -> core`
   (frontend imports `@decaf-ts/harness/shared`).
6. `eslint.config.js`: one `no-restricted-imports` block per folder (Landing
   door 4), severity `error`, rules exactly as plan criteria 3 and 5-11. No new
   ESLint dependency. Add a unit test that lints synthetic files per folder with
   the ESLint API and asserts each forbidden import fails and each allowed one
   passes (criteria 3, 5-11).
7. `src/client/` -> `frontend/` at the repo root; `app/core/` -> `app/runtime/`;
   `outputPath` stays `dist/client`; no `frontend/package.json` (root deps);
   update `start` script, root `tsconfig.json` exclude, `jest.config.cjs`,
   `tests/e2e/*.mjs`, `src/client/AGENTS.md` -> `frontend/AGENTS.md`.
8. Remove `apps/cli/`; `src/bin/cli.ts` -> `src/cli/bin.ts`; `bin/harness.cjs`
   keeps working.
9. Tests: unit tests of Angular code in `tests/unit/client/` become `*.spec.ts`
   beside the tested file in `frontend/src/`; `tests/integration/client/` ->
   `tests/integration/frontend/`; everything else stays in `tests/` with
   `.test.ts`. `npm run test:unit` must run both.
10. Docs: `AGENTS.md`, `src/core/AGENTS.md`, `PARITY.md`, `README.md` describe
    `src/shared`, `frontend/`, `src/core/config.ts` and the boundaries; no mention
    of `src/client` or `src/bin` remains. `AGENTS.md` records current architecture
    only (no changelog).

Out of scope (do not do): moving product domains out of `core`, renaming
`src/server/host`, a `frontend/package.json`, reorganizing `frontend/src/app`,
splitting `HarnessApiClient`, migrating plugins to the three-face contract, pnpm.

## Repository rules that bind you

- Never touch `upstream/`. All failures are `BaseError` subclasses; no `console.*`.
- Every harness service keeps `@service(...)` and `logCtx(...)` (AGENTS.md rule 8).
- Generated files, code and comments in English.
- Tests assert the checks, not the implementation; a test changes only with the
  claim it proves (spec-lean rules 2-3).
- Commit locally in small steps, each through
  `python3 ~/.claude/skills/spec-lean/scripts/check_commit.py --message "<msg>"`.
  No AI co-author, signature or tool byline in commit messages.
  Do not push.

## Gates before you hand back

```bash
npx tsc -p tsconfig.json --noEmit
(cd frontend && npx tsc -p tsconfig.app.json --noEmit)
npm run lint
npm run build
npm run test:unit
npm run test:integration
node bin/harness.cjs --help
python3 ~/.claude/skills/spec-lean/scripts/check_proofs.py src-boundaries
```

Then the Verify phase per spec-lean (a fresh Verifier sub-agent, never you), and
`validate_verification.py src-boundaries` must exit 0. Report its last line first;
list every gate that is red, with its output.

## Report back

- Gate results (green/red, with output for red).
- Files moved (old -> new) and any importer you could not update.
- Any criterion you could not meet, and why. Do not mark the work done with a red
  gate.
