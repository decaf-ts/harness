# BUG-21-12-2026-25 agent chat transport integration test - report

**Base commit:** 8122bb618acaf8c773b044981126b30695d362b0

## Playbook: small-fix

Route: bug (`workdocs/ai/artifacts/BUG-21-12-2026-25-agent-chat-transport-integration-test-fa.md`). Three files changed, counting BUG-22-12-2026-02; no one-way door.

## Decision

Two independent causes.

1. **NG0203 (6/6 steps): fixed.** Neither the test nor the transport is wrong.
   `src/frontend/node_modules` is a symlink to the root `node_modules`. With `--preserve-symlinks`
   (`npm run test:integration`) the test loads `@angular/core` from the root path and the transport
   loads a second copy through the frontend path, so `inject()` does not see the test's injector.
   Without the flag there is no NG0203. The layer is `jest.decaf-resolver.cjs`, which already pins
   other packages for the same reason. One obvious shape, no proposals.
2. **STEP 4 (hidden behind NG0203): the test was outdated, updated.** It expected 0 terminals when
   the stream is cut; the transport delivers one `WORKFLOW_FAILED` since `d3282a9b`, which the
   conversation-body-parity review (R3-3) passed. Proven by running the real chat service against
   a cut stream (`evidence/cut-stream-probe.txt`): with the single terminal, `running()` is false
   after 62 ms; with 0 terminals it is still true after 8 s, both with the order used before
   `d3282a9b` and with the failure sent only through `onEvent`.

DECISION FLAGGED FOR REVIEW: pin `@angular/*` in `jest.decaf-resolver.cjs`, outside the files the dispatch named vs a workaround inside the test - the resolver owns the cause; importing Angular in the test through `src/frontend/node_modules` was tried and does not resolve.

DECISION FLAGGED FOR REVIEW (taken by the orchestrator, for the owner to confirm): STEP 4 now expects exactly 1 terminal, of type `WORKFLOW_FAILED` vs returning the transport to 0 terminals - with 0 terminals the chat stays running after a cut.

DECISION FLAGGED FOR REVIEW: BUG-22-12-2026-02 fixed in the test vs setting 3080 in `environment.ts` - 3080 is the documented default (README, `bootstrap.ts`, `DEFAULT_API_BASE`); `environment.ts` is generated per machine by `prebuild`, so a manual edit there would be overwritten.

## Files to change

- jest.decaf-resolver.cjs
- tests/integration/frontend/harness-agent-chat-transport.test.ts
- tests/integration/frontend/harness-api-base.interceptor.test.ts (BUG-22-12-2026-02)

## Baseline gates

`tests/unit/frontend tests/integration/frontend tests/unit/structure tests/unit/plugins/browser/structure`
with `--preserve-symlinks`: 8 failed, 406 passed. Two of the 8 are unrelated and are filed as
`BUG-22-12-2026-02` and `BUG-22-12-2026-03`.

## Complexity

3 - one line of test infrastructure; the resolver is shared by every jest suite.

## Regression test

required: the existing `tests/integration/frontend/harness-agent-chat-transport.test.ts` run with `--preserve-symlinks`; it guards the single Angular copy and the transport contract.

## Resolution

- `49b244e5f580ac3c3500c3fce06775e42c643f6f`: `@angular/*` resolves from the harness root in every jest run; header comment updated.
- Before (`evidence/before.txt`): `Tests: 6 failed, 6 total`, all NG0203.
- After the resolver fix alone (`evidence/after-*symlinks.txt`, `after-plain.txt`): 5 of 6 pass; STEP 4 failed with
  `Expected no terminal is invented for a closed stream to be 0 and received 1`.
- `34771834`: STEP 4 expects exactly 1 terminal, of type `WORKFLOW_FAILED`; its other assertions are unchanged.
- `be0e6a8e` (BUG-22-12-2026-02): the interceptor suite mocks the generated environment, so it reaches the
  3080 default it names. No assertion changed.
- Final (`evidence/after-round-2.txt`): `tests/integration/frontend`, 17 passed, 17 total, with and
  without `--preserve-symlinks`. eslint on the changed files and `npx tsc -p tsconfig.json --noEmit`: exit 0.
- Unit and structure suites ran after the resolver fix, not again after the two test edits. Their one failure
  is `BUG-22-12-2026-03`, left alone because TICKET-13 is editing that area. The full suite was not run.

## Tokens

- planner: not available
