# BUG-21-12-2026-19-frontend-specs-already-failing

**Base commit:** 80fa333404a958c04b6bbd019a790f40e2fdada5

## Playbook: small-fix

## State of each named suite at the head

| Item of the bug | Today | What changed it |
| --- | --- | --- |
| `ng test`, `src/app/components/**` (11 failed on c89962f) | passes | `2b7dd92` added the router and translate providers and compares class sets |
| `right.component.spec.ts`, NG0201 `ActivatedRoute` | passes | `2b7dd92`, same change |
| Jest `menu-overrides`, C1 and C10 of `tokens-css` | pass | `78a5844` changed `menu-overrides` and `tokens-css`; C1 and C10 only failed in a temporary worktree |
| Jest B12 | passes | not traced to a commit |
| Jest `b2-standards`, `data-testid` count | failed, fixed here | see below |

The old failures were not rerun on c89962f: the bug records them, and the commits above are read from their diffs.

## Decision

Fix in `tests/unit/frontend/harness-ui/b2-standards.test.ts`. One obvious shape, no proposals.

Root cause: `97e8125` moved the new-workspace dialog out of `harness-workspaces-page` into
`harness-new-workspace-dialog`. The guard counts hooks per folder, so it read the move as a loss (56 to 41).
No hook was lost: all 54 distinct base hooks exist in the two folders, plus one new hook.

DECISION FLAGGED FOR REVIEW: count the extracted folder with its origin vs put 15 hooks back in the page;
the product markup is right and the hooks still exist. The page and the dialog now hold 57 hooks against
a base of 56, so the guard tolerates the loss of one, as any folder above its base count already did.

## Files to change

- tests/unit/frontend/harness-ui/b2-standards.test.ts

## Baseline gates

- `NODE_OPTIONS=--experimental-vm-modules npx jest tests/unit/frontend`: 1 failed, 354 passed (before).
- `cd src/frontend && npx ng test harness-client --watch=false`: 22 files, 146 tests passed.

## Complexity

2/10: one test file, no product code.

## Regression test

not needed: the existing test failed for the reason fixed here, and it is the proof.

## Resolution

- Commit `243cd3a`: the dialog folder counts for the page it came from and joins `B2_FOLDERS`, so the
  other B2 rules now cover it too. The assertion names the folder that lost hooks.
- Before: `Expected: >= 56, Received: 41`. After: 34 suites, 355 tests passed (`evidence/suites.txt`).
- The guard still fails: a temporary copy that hid two hooks of the page reported `lost: 1` for that folder.
- ESLint on the changed file: clean. Typecheck: not run on this file.
- Documented symbols: `EXTRACTED_FOLDERS`.
- `BUG-22-12-2026-03-projects-and-workspaces-ui-lost-data-tes.md` reports this same failure and is resolved by the same commit.

## Tokens

- planner: not available
