# BUG-21-12-2026-25 agent chat transport integration test - report

**Base commit:** 8122bb618acaf8c773b044981126b30695d362b0

## Playbook: small-fix

Route: bug (`workdocs/ai/artifacts/BUG-21-12-2026-25-agent-chat-transport-integration-test-fa.md`). One file changed so far; no one-way door.

## Decision

Two independent causes.

1. **NG0203 (6/6 steps): fixed.** Neither the test nor the transport is wrong.
   `src/frontend/node_modules` is a symlink to the root `node_modules`. With `--preserve-symlinks`
   (`npm run test:integration`) the test loads `@angular/core` from the root path and the transport
   loads a second copy through the frontend path, so `inject()` does not see the test's injector.
   Without the flag there is no NG0203. The layer is `jest.decaf-resolver.cjs`, which already pins
   other packages for the same reason. One obvious shape, no proposals.
2. **STEP 4 (hidden behind NG0203): open, needs the owner.** The step expects 0 terminals when the
   stream is cut; the transport delivers one `WORKFLOW_FAILED`. `d3282a9b` moved `finish()` after
   `consume()` in `streamClosed`; the conversation-body-parity `REPORT.md` (R3-3) records that change
   and its `REVIEW.md` passed it in the browser. The `onTerminal` contract in `src/ui/agent/types.ts`
   includes `FAILED`, and in `AgentChatLegacyChatTransportAdapter` only `onTerminal`, an abort or a
   rejected send closes the chat stream. By reading (not run), returning to 0 terminals would leave
   the chat running after a cut. The test looks outdated, but the dispatch forbids weakening an
   assertion, so it was not changed.

DECISION FLAGGED FOR REVIEW: pin `@angular/*` in `jest.decaf-resolver.cjs`, outside the files the dispatch named vs a workaround inside the test - the resolver owns the cause; importing Angular in the test through `src/frontend/node_modules` was tried and does not resolve.

DECISION FLAGGED FOR REVIEW: STEP 4 left failing vs replacing "0 terminals" with "exactly 1 terminal, of type `WORKFLOW_FAILED`" (recommended) or reverting `d3282a9b` in the transport - the owner must allow the assertion to change.

## Files to change

- jest.decaf-resolver.cjs
- tests/integration/frontend/harness-agent-chat-transport.test.ts (only if the owner approves the STEP 4 change)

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
- After, with and without the flag (`evidence/after-*.txt`): `Tests: 1 failed, 5 passed, 6 total`; the
  failure is STEP 4, `Expected no terminal is invented for a closed stream to be 0 and received 1`.
- Area suites after: 3 failed, 411 passed, with and without the flag: STEP 4 and the two unrelated failures.
- eslint on the resolver: exit 0. `npx tsc -p tsconfig.json --noEmit`: exit 0. The full suite was not run.

## Tokens

- planner: not available
