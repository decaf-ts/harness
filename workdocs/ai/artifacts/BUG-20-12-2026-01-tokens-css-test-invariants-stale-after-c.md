---
author: claude/opus-5.5
session: 30c6a1f2-0d59-4aa5-9161-999e444fcb82
date: 2026-12-20
---

# BUG: tokens-css test invariants fail after the chat pixel-parity tokens

## Found while

Planning the chat regression-test round (spec `workdocs/ai/specs/features/chat-regression-tests`),
2026-12-20, at base `e8e0544`. Command:
`NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/frontend/harness-ui/tokens-css.test.ts`.

## Symptom

1. The suite does not load at all:
   `ENOENT: no such file or directory, open '.../workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/TOKEN-MAP.md'`.
   The flow folder was archived (`e2a0d82`); the file now lives at
   `workdocs/ai/specs/features/.history/harness-ui-tokens-and-elements/evidence/TOKEN-MAP.md`
   (`tests/unit/frontend/harness-ui/tokens-css.test.ts:10-11`).
2. With only that path corrected (scratch copy of the test, not committed), 35 tests pass and 4
   fail:
   - `[C14]` "renames tokens.css to 548 distinct --dcf-harness-* names" - `Expected: 548`, `Received: 550`.
   - `[C26]` "declares only names referenced by variables.css or listed in Table B" - unlisted
     `--dcf-harness-color-text-danger`, `--dcf-harness-shadow-chat-composer` (and two more).
   - `[C27]` "matches the Table A + Table B union" - same new names.
   - `[C2]` "variables.css starts with the three imports in order" - one extra statement before
     the first non-import.

The pixel-parity delivery (`7abdab3..ce61666`) and `244bf30` added tokens to
`src/ui/harness/styles/tokens.css` with rows in `DESIGN.md`/`TOKENS.md`, but not in the archived
TOKEN-MAP Table B that these invariants read.

## Scope note

The regression round fixes only the TOKEN-MAP path (its contrast check C7 lives in this file) and
runs the file filtered to C7. The four failures above stay out of that round.

## Suggested fix

Decide where the token inventory lives now that the tokens flow is archived: either add the new
names to Table B of the archived map (or a live copy under `src/ui/harness/styles/`) and update
the 548 count, or make C14/C26/C27 read `TOKENS.md`. Re-check C2 against the current
`variables.css` head.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
