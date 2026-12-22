# TICKET-20-12-2026-04-src-ui-specs-not-compiled-by-frontend-te

**Base commit:** 8180231

## Playbook: feature

Stopped before landing the globs, as the task asks when failures remain.

## Measure

Scratch clone, every `src/ui` and `plugins/*/src/ui` spec included, `axe-core` borrowed from another
local install for the measure only.

| Step | Failed tests |
| --- | --- |
| Specs compile (wrong paths, missing catalogs, no Vitest globals) | build broken, then 368 |
| App texts loaded as the application does, router provided, media stub follows the library contract | 136 |
| `provideTranslateService` in 8 specs, last media stubs, command palette focus | 89 |
| Focus fix, stylesheet paths | 88, of which 11 exist only in the clone |

Widening `resolve.dedupe` to 16 packages changed nothing, so it stays as it is.

## Throughput

- blocking first steps: the `axe-core` decision; then the 77 failures.
- independent workstreams: agent palette specs, gen-ui, projects, studio.
- shared mutable state: `angular.json`, `tsconfig.spec.json`.
- smallest safe decomposition: one area at a time, then `evidence/landing.patch` last.

## Decision

- Committed: spec setup repairs (`f2dcff1`) and a product fix (`224853b`).
- Not committed: `evidence/landing.patch` (globs, router test provider, Vitest globals, structure test). It was
  written against a checkout where another task had uncommitted lines in both config files: regenerate
  the include lists if it does not apply.

## Blockers

1. `axe-core` is not installed. `harness-ui-testing.ts` and `harness-agent-hierarchy.page.spec.ts` import it,
   and one unresolved import breaks the whole test build. Installing it is the owner's decision.
2. 77 failing tests: `BUG-22-12-2026-11`, list in `evidence/remaining-failures.txt`.

## Product fix

`viewChild<ElementRef>("ref")` on a library component returns the component, not its element. Opening the
command palette threw, and focus was lost in the project form, the project settings and the message
actions menu. They now read `ElementRef`. Proof: the command palette spec went from 14 failures to 0 and the
settings focus test passes; the project form and the actions menu have no focus test.

## Run time

- Default run at the start: 27.3 s, 36 files, 395 tests.
- Every UI spec, in the clone with 8 workers: 39.3 s, 197 files, 3076 tests.

## Gates

- `npx jest tests/unit/frontend tests/unit/structure`: 401 passed. ESLint on the 85 changed files: clean.
- Default `npm run test:frontend` after the commits: 475 passed, 4 failed. The 4 are the durable message id
  tests another task has uncommitted in this checkout.
- Structure test, in the clone: passes with the globs, fails when the `src/ui` glob is narrowed.

## Complexity

7/10: 85 files, mostly one-line spec repairs, a shared test configuration and many untriaged failures.

## Regression test

required: `tests/unit/structure/ui-specs-run.test.ts`, in the landing patch.

DECISION FLAGGED FOR REVIEW: commit the setup repairs now vs hold them until the globs land; they do not
touch the default run and other tasks edit nearby files.

DECISION FLAGGED FOR REVIEW: `harness-memory-skills` and `chat-composer` specs cast a theme slot to string to
compile vs handling the nested slot maps; the composer test still fails and is in the bug.

## Tokens

- planner: not available
